import { useEffect, useRef, useState } from 'react'
import { dateLabel, fmt, pct, signed, tone, type Analysis, type Book } from './book'
import { feedIdentity, intradayLimit, validCode } from './market'
import { marketData, MarketError, minutes } from './marketData'
import { regularTime } from './marketHours'
import type { Quotes } from './quotes'
import { sessionReport, type Reference, type SessionData } from './session'

export function useSession(book: Book, stats: Analysis, feed: Quotes, enabled: boolean) {
  const [snapshot, setSnapshot] = useState<SessionData>({ bars: {}, ticks: [] })
  const [busy, setBusy] = useState(false)
  const [issue, report] = useState('')
  const [, tick] = useState(0)
  const pending = useRef<AbortController | null>(null)
  // This is a one-off, explicitly confirmed list, not the automatic feed.
  const mapping = { ...feed.mapping, ...feed.active?.mapping }
  const codes = Object.values(mapping).filter((c) => validCode(c) && !feed.blocked.includes(c))
  const unique = codes.filter((c) => codes.indexOf(c) === codes.lastIndexOf(c))
  const identity = JSON.stringify([
    book.demo,
    feedIdentity(book.stocks),
    enabled,
    mapping,
    feed.blocked,
    feed.changed,
  ])
  useEffect(() => {
    setSnapshot({ bars: {}, ticks: [] })
    report('')
    setBusy(false)
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [identity])
  const now = Date.now()
  const data = { bars: snapshot.bars, ticks: [...snapshot.ticks, ...feed.quotes] }
  const checked = Object.fromEntries(Object.entries(mapping).filter(([, code]) => unique.includes(code)))
  const result = sessionReport(book, stats, checked, data, now, feed.fx)
  useEffect(() => {
    if (!Object.keys(snapshot.bars).length && !snapshot.ticks.length) return
    const refresh = () => tick((n) => n + 1)
    const deadlines = snapshot.ticks.map((q) => q.timestamp + intradayLimit + 1 - now).filter((ms) => ms > 0)
    const timer = setTimeout(refresh, Math.min(60000 - (now % 60000), ...deadlines))
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [now, snapshot])
  const canLoad = enabled && !book.demo && !feed.changed && unique.length > 0
  const [offset, rotate] = useState(0)
  const start = offset < unique.length ? offset : 0
  const batch = unique.slice(start, start + 15)
  async function load() {
    if (!canLoad || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setBusy(true)
    report('')
    let queue = batch.slice()
    let problem = ''
    const hardStop = (error: unknown) =>
      error instanceof MarketError && [401, 402, 403, 429].includes(error.status)
    async function collect() {
      while (queue.length && !signal.aborted) {
        const code = queue.shift()!
        try {
          const bars = await marketData<Reference[]>({ action: 'session', code }, signal)
          if (!signal.aborted && Array.isArray(bars) && bars.length)
            setSnapshot((prev) => ({ ...prev, bars: { ...prev.bars, [code]: bars } }))
        } catch (error) {
          problem = (error as Error).message
          if (hardStop(error)) queue.length = 0
        }
      }
    }
    try {
      const wanted = batch.filter((code) => regularTime(code, Date.now()) && !feed.coverage?.prices.has(code))
      if (wanted.length) {
        try {
          const latest = await minutes(wanted, signal)
          if (signal.aborted) return
          setSnapshot((prev) => ({
            ...prev,
            ticks: [
              ...prev.ticks.filter((q) => !latest.quotes.some((n) => n.code === q.code)),
              ...latest.quotes,
            ],
          }))
          problem = latest.issue
          if (latest.paused) return
          queue = queue.filter((code) => !latest.blocked?.includes(code))
        } catch (error) {
          problem = (error as Error).message
          if (hardStop(error) || signal.aborted) return
          // A minute service outage must not hide other venues' dated closes.
          queue = queue.filter((code) => !wanted.includes(code))
        }
      }
      await Promise.all([collect(), collect(), collect()])
    } finally {
      if (!signal.aborted) {
        pending.current = null
        setBusy(false)
        report(problem)
      }
    }
  }
  return {
    ...result,
    canLoad,
    batch,
    next: unique.length > 15 ? () => rotate(start + 15 >= unique.length ? 0 : start + 15) : undefined,
    busy,
    issue,
    load,
    positions: stats.rows,
    active: !!feed.active,
    demo: book.demo,
    enabled,
  }
}
export type Session = ReturnType<typeof useSession>

export function SessionSummary({ session: s, hidden }: { session: Session; hidden: boolean }) {
  return (
    <span className="day-score">
      <b className={tone(s.amount ?? 0)}>
        {s.amount == null
          ? `${s.moves.size}/${s.positions.length} variazioni`
          : `${hidden ? '•••' : signed(s.amount) + ' €'}${s.change != null ? ' · ' + pct(s.change) : ''}`}
      </b>
      {s.kind}
      {s.date && !s.demo ? ` · ${dateLabel(s.date)}` : ''}
    </span>
  )
}

export function SessionPanel({
  session: s,
  hidden,
  configure,
  chart,
}: {
  session: Session
  hidden: boolean
  configure: () => void
  chart: (id: string) => void
}) {
  const sorted = [...s.positions].sort(
    (a, b) => (s.moves.get(b.id)?.change ?? -Infinity) - (s.moves.get(a.id)?.change ?? -Infinity),
  )
  return (
    <div className="day-panel">
      <SessionSummary session={s} hidden={hidden} />
      {!s.demo && (
        <>
          <p>
            Variazione rispetto alla chiusura precedente. A mercato aperto servono scambi entro 15 minuti. A
            mercato chiuso mostriamo solo la seduta conclusa, senza aggiornare il controvalore.
          </p>
          {s.canLoad && (
            <details open={!!s.gaps.size || undefined}>
              <summary>Recupera seduta · EODHD</summary>
              <p>{s.batch.join(' · ')}</p>
              <small>
                Solo questi codici. Fino a {s.batch.length * 2} richieste al fornitore per chiusure e minuti
                mancanti. Nessun rinnovo automatico.
              </small>
              <button className="primary" disabled={s.busy} onClick={s.load}>
                {s.busy ? 'Recupero…' : 'Aggiorna seduta'}
              </button>
              {s.next && (
                <button className="secondary" disabled={s.busy} onClick={s.next}>
                  Gruppo successivo
                </button>
              )}
            </details>
          )}
          {s.issue && (
            <p role="alert" className="amber">
              {s.issue}
            </p>
          )}
          {s.amount === null && (
            <small>
              Totale in euro sospeso se mancano dati o cambio EUR/USD recente, le date differiscono o ci sono
              operazioni nella seduta. Le percentuali dei singoli titoli restano consultabili.
            </small>
          )}
          <button className="text-button" onClick={configure}>
            {!s.enabled
              ? 'Verifica accesso e fonti'
              : s.active
                ? 'Controlla flusso e cambio'
                : 'Attiva il flusso intraday'}
          </button>
        </>
      )}
      {sorted.map((row) => {
        const m = s.moves.get(row.id)
        return (
          <button className="day-line" key={row.id} onClick={() => chart(row.id)}>
            <span>
              {row.symbol} · {row.exchange}
              <small>
                {m
                  ? `${m.source} · ${dateLabel(m.date)}${m.at ? ' · ' + new Date(m.at).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' }) + ' Roma' : ''}`
                  : s.gaps.get(row.id)}
              </small>
              {m && (
                <small>
                  {fmt(m.previous, 3)} → {fmt(m.price, 3)} {row.currency}
                </small>
              )}
            </span>
            <b className={tone(m?.change ?? 0)}>
              {m ? pct(m.change) : 'Grafico ↗'}
              {m?.amount != null && !hidden && <small>{signed(m.amount)} €</small>}
            </b>
          </button>
        )
      })}
      <small>
        Impatto a cambi costanti, non rendimento del conto. Prezzi non rettificati: verifica dividendi,
        frazionamenti e festività locali. Tocca un titolo per il grafico.
      </small>
    </div>
  )
}
