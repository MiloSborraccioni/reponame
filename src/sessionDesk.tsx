import { useEffect, useRef, useState } from 'react'
import { dateLabel, fmt, pct, signed, tone, type Analysis, type Book } from './book'
import { feedIdentity, freshFx, intradayLimit, validCode } from './market'
import { regularTime } from './marketHours'
import { recoverSession } from './sessionRecovery'
import type { Quotes } from './quotes'
import { sessionReport, withSession, type SessionData } from './session'

export function useSession(book: Book, stats: Analysis, feed: Quotes, eod: boolean, euler: boolean) {
  const enabled = eod || euler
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
    eod,
    euler,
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
  const data = { ...snapshot, ticks: [...snapshot.ticks, ...feed.quotes] }
  const checked = Object.fromEntries(Object.entries(mapping).filter(([, code]) => unique.includes(code)))
  const result = sessionReport(book, stats, checked, data, now, feed.fx)
  useEffect(() => {
    if (!Object.keys(snapshot.bars).length && !snapshot.ticks.length && !snapshot.fx) return
    const refresh = () => tick((n) => n + 1)
    const deadlines = snapshot.ticks.map((q) => q.timestamp + intradayLimit + 1 - now).filter((ms) => ms > 0)
    if (snapshot.fx && freshFx(snapshot.fx, now))
      deadlines.push(snapshot.fx.timestamp + intradayLimit + 1 - now)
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
  const incomplete = batch.filter(
    (code) =>
      !snapshot.conflicts?.includes(code) &&
      stats.rows.some((s) => checked[s.id] === code && result.gaps.has(s.id)),
  )
  const hasUsd = stats.rows.some((s) => s.currency === 'USD')
  const needFx = eod && hasUsd && !feed.fx
  async function load(onlyMissing = false) {
    if (!canLoad || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setBusy(true)
    report('')
    const wanted = onlyMissing ? incomplete : batch
    const positions = new Map(
      stats.rows.filter((s) => wanted.includes(checked[s.id])).map((s) => [checked[s.id], s]),
    )
    try {
      const latest = await recoverSession({
        positions,
        eod,
        euler,
        ticks: feed.quotes,
        needFx: needFx && (!onlyMissing || !result.conversion),
        signal,
      })
      if (signal.aborted) return
      const merged: SessionData = {
        conflicts: [...new Set([...(snapshot.conflicts ?? []), ...latest.conflicts])],
        bars: { ...snapshot.bars, ...latest.bars },
        ticks: [
          ...snapshot.ticks.filter((q) => !latest.ticks.some((t) => t.code === q.code)),
          ...latest.ticks,
        ],
        fx: latest.fx ?? snapshot.fx,
        issues: {
          ...snapshot.issues,
          ...Object.fromEntries(wanted.map((code) => [code, latest.issues[code] ?? ''])),
        },
      }
      // A transient failure must not discard still valid, dated observations.
      const at = Date.now()
      const updated = sessionReport(
        book,
        stats,
        checked,
        { ...merged, ticks: [...merged.ticks, ...feed.quotes] },
        at,
        feed.fx,
      )
      for (const [code, row] of positions) {
        if (updated.gaps.has(row.id) && result.moves.has(row.id) && snapshot.bars[code])
          merged.bars[code] = snapshot.bars[code]
      }
      setSnapshot(merged)
      report(latest.issue)
    } catch {
      if (!signal.aborted) report('Recupero interrotto. Riprova dalla seduta.')
    } finally {
      if (!signal.aborted) {
        pending.current = null
        setBusy(false)
      }
    }
  }
  return {
    ...result,
    stats: withSession(stats, result),
    sources: [euler && 'Eulerpool', eod && 'EODHD'].filter(Boolean).join(' + '),
    needFx,
    hasUsd,
    maxRequests: batch.reduce(
      (n, code) =>
        n + Number(eod) + Number(euler) + (regularTime(code, now) ? Number(eod) * 2 + Number(euler) : 0),
      Number(needFx),
    ),
    attempted: !!snapshot.issues,
    incomplete,
    issues: new Map(stats.rows.map((s) => [s.id, snapshot.issues?.[checked[s.id]]])),
    hasFeed: !!feed.fx && result.conversion === feed.fx,
    codes: checked,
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
            Rispetto alla chiusura precedente. Scambi entro 15 minuti a mercato aperto, chiusure confermate a
            mercato chiuso. Il controvalore non viene modificato.
          </p>
          {s.partial && (
            <strong>
              Parziale · {s.partial.count}/{s.positions.length} titoli
              {!hidden && ` · ${signed(s.partial.amount)} €`}
            </strong>
          )}
          {!!s.reasons.length && <small>Totale sospeso · {s.reasons.join(' · ')}</small>}
          {s.hasUsd && s.conversion && (
            <small>
              EUR/USD {fmt(s.conversion.rate, 5)} · EODHD {s.hasFeed ? 'flusso' : 'puntuale'} ·{' '}
              {new Date(s.conversion.timestamp).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })} Roma
            </small>
          )}
          {s.canLoad && (
            <details open={s.amount === null || undefined}>
              <summary>Recupera seduta · {s.sources}</summary>
              <p>{s.batch.join(' · ')}</p>
              <small>
                Solo questi codici{s.needFx ? ' e il cambio EUR/USD' : ''}. Fino a {s.maxRequests} richieste
                alle fonti. Nessun rinnovo automatico.
              </small>
              <button className="primary" disabled={s.busy} onClick={() => s.load()}>
                {s.busy ? 'Recupero…' : 'Aggiorna seduta'}
              </button>
              {s.attempted && (!!s.incomplete.length || (s.needFx && !s.conversion)) && (
                <button className="secondary" disabled={s.busy} onClick={() => s.load(true)}>
                  {s.incomplete.length
                    ? `Riprova solo i mancanti (${s.incomplete.length})`
                    : 'Riprova solo EUR/USD'}
                </button>
              )}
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
        const provisional = s.provisional.get(row.id)
        return (
          <button className="day-line" key={row.id} onClick={() => chart(row.id)}>
            <span>
              {row.symbol} · {row.exchange}
              <small>
                {m
                  ? `${m.source} · ${dateLabel(m.date)}${m.at ? ' · ' + new Date(m.at).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' }) + ' Roma' : ''}`
                  : s.gaps.get(row.id)}
              </small>
              {!m && provisional && (
                <small>
                  Eulerpool · provvisorio {fmt(provisional.price, 3)} {row.currency}
                  {provisional.change != null && ` · ${pct(provisional.change)}`} · escluso dal totale
                </small>
              )}
              {!m && s.issues.get(row.id) && (
                <small>
                  {s.codes[row.id]} · {s.issues.get(row.id)}
                </small>
              )}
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
        Impatto a cambi costanti, non rendimento del conto. Verifica dividendi, frazionamenti e festività
        locali. Tocca un titolo per il grafico.
      </small>
    </div>
  )
}
