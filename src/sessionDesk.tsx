import { useEffect, useRef, useState } from 'react'
import { dateLabel, fmt, pct, signed, tone, type Analysis, type Book } from './book'
import { feedIdentity, freshFx, intradayLimit, validCode, venues } from './market'
import { regularTime } from './marketHours'
import { recoverSession } from './sessionRecovery'
import { paceAnalysis } from './marketData'
import type { Quotes } from './quotes'
import { conflictingIsins, sessionReport, withSession, type SessionData } from './session'
import { officialSource, type OfficialPrice } from './official'

export function useSession(
  book: Book,
  stats: Analysis,
  feed: Quotes,
  eod: boolean,
  euler: boolean,
  privateAccess: boolean,
  six: boolean,
) {
  const enabled = eod || euler || privateAccess || six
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
    six,
    privateAccess,
    mapping,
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
    if (!Object.keys(snapshot.bars).length && !snapshot.ticks.length && !snapshot.fx && !snapshot.official)
      return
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
  const eligible =
    eod || euler ? unique : unique.filter((code) => officialSource(code) || (six && !code.endsWith('.US')))
  const canLoad = enabled && !book.demo && !feed.changed && eligible.length > 0
  const [offset, rotate] = useState(0)
  const start = offset < eligible.length ? offset : 0
  const batch = eligible.slice(start, start + 15)
  const exchanges = [...new Set(batch.map(officialSource).filter(Boolean))]
  const incomplete = batch.filter(
    (code) =>
      !snapshot.conflicts?.includes(code) &&
      stats.rows.some((s) => checked[s.id] === code && result.gaps.has(s.id)),
  )
  const hasUsd = stats.rows.some((s) => s.currency === 'USD')
  const needFx = eod && hasUsd && !feed.fx
  async function load(
    mode: 'all' | 'missing' | 'official' = 'all',
    assist?: {
      ids: string[]
      signal: AbortSignal
      progress: (message: string) => void
      receive: (value: ReturnType<typeof sessionReport>) => void
    },
  ) {
    if (!canLoad || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const signal = assist ? AbortSignal.any([controller.signal, assist.signal]) : controller.signal
    if (assist) paceAnalysis(signal, assist.progress)
    setBusy(true)
    report('')
    const onlyOfficial = mode === 'official'
    const wanted = assist
      ? assist.ids
          .map((id) => checked[id])
          .filter((code) => eligible.includes(code))
          .slice(0, 15)
      : onlyOfficial
        ? batch.filter(officialSource)
        : mode === 'missing'
          ? incomplete
          : batch
    const positions = new Map(
      stats.rows.filter((s) => wanted.includes(checked[s.id])).map((s) => [checked[s.id], s]),
    )
    try {
      if (!wanted.length || signal.aborted) return
      const latest = await recoverSession({
        positions,
        eod: eod && !onlyOfficial,
        euler: euler && !onlyOfficial,
        six: six && !onlyOfficial,
        ticks: feed.quotes,
        needFx: !onlyOfficial && needFx && (mode === 'all' || !result.conversion),
        signal,
      })
      if (signal.aborted) return
      // Compare before replacing anything: a sparse update could otherwise
      // overwrite the only observation carrying the previous ISIN.
      const conflicts = new Set(latest.conflicts)
      for (const [code, row] of positions) {
        const prior =
          snapshot.official?.[code]?.isin ??
          snapshot.bars[code]?.find((r) => r.isin)?.isin ??
          snapshot.ticks.find((q) => q.code === code && q.isin)?.isin
        if (conflictingIsins(code, latest, prior ?? row.isin)) conflicts.add(code)
      }
      // Invalidate the feed that powers NAV and alerts in the same render.
      if (conflicts.size) feed.onConflict([...conflicts])
      const official = { ...snapshot.official }
      for (const code of wanted) {
        // Keep a dated trade through a sparse update, but never revive a
        // withdrawn bid or ask from a previous snapshot.
        const next = latest.official[code]
        const old = official[code]
        if (next || old?.trade) {
          official[code] = {
            ...(next ?? old),
            trade: next?.trade ?? (!next || next.isin === old?.isin ? old?.trade : undefined),
            priorTrade: next?.trade ? next.priorTrade : old?.priorTrade,
            book: next?.book,
          }
        } else delete official[code]
      }
      const merged: SessionData = {
        conflicts: [...new Set([...(snapshot.conflicts ?? []), ...conflicts])],
        bars: { ...snapshot.bars, ...latest.bars },
        official,
        ticks: [
          ...snapshot.ticks.filter(
            (q) => !latest.ticks.some((t) => t.code === q.code && t.timestamp >= q.timestamp),
          ),
          ...latest.ticks.filter(
            (t) => !snapshot.ticks.some((q) => q.code === t.code && q.timestamp > t.timestamp),
          ),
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
        // A free-only refresh supplements a verified subscription series.
        // Do not replace it with a different closing convention.
        const move = result.moves.get(row.id)
        if (
          move &&
          snapshot.bars[code] &&
          (updated.gaps.has(row.id) || (onlyOfficial && updated.moves.get(row.id)?.date === move.date))
        )
          merged.bars[code] = snapshot.bars[code]
      }
      setSnapshot(merged)
      report(latest.issue)
      assist?.receive(
        sessionReport(
          book,
          stats,
          checked,
          { ...merged, ticks: [...merged.ticks, ...feed.quotes] },
          at,
          feed.fx,
        ),
      )
    } catch {
      if (!signal.aborted) report('Recupero interrotto. Riprova dalla seduta.')
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }
  return {
    ...result,
    stats: withSession(stats, result),
    sources: [...exchanges, euler && 'Eulerpool', eod && 'EODHD', six && 'SIX'].filter(Boolean).join(' + '),
    six,
    exchanges,
    needFx,
    hasUsd,
    maxRequests: batch.reduce(
      (n, code) =>
        n +
        Number(eod) +
        Number(euler) +
        (regularTime(code, now) ? Number(eod) * 2 + Number(euler) : 0) +
        (six && !code.endsWith('.US') ? (regularTime(code, now) ? 2 : 1) : 0),
      Number(needFx),
    ),
    attempted: !!snapshot.issues,
    incomplete,
    issues: new Map(stats.rows.map((s) => [s.id, snapshot.issues?.[checked[s.id]]])),
    hasFeed: !!feed.fx && result.conversion === feed.fx,
    codes: checked,
    canLoad,
    batch,
    next: eligible.length > 15 ? () => rotate(start + 15 >= eligible.length ? 0 : start + 15) : undefined,
    busy,
    issue: [
      issue,
      feed.blocked.length &&
        `Flusso sospeso · verifica ISIN e valuta in Quotazioni: ${feed.blocked.join(', ')}.`,
    ]
      .filter(Boolean)
      .join(' '),
    load,
    positions: stats.rows,
    active: !!feed.active,
    demo: book.demo,
    enabled,
  }
}
export type Session = ReturnType<typeof useSession>

function ExchangeDetails({ observation }: { observation: OfficialPrice }) {
  const { source, trade, priorTrade, book } = observation
  const stamp = (timestamp: number) =>
    new Date(timestamp).toLocaleString('it-IT', {
      timeZone: 'Europe/Rome',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  return (
    <span className="exchange-details">
      <small>{source} · differito · ora di Roma</small>
      {trade && (
        <small>
          Scambio {fmt(trade.price, 3)} € · {stamp(trade.timestamp)}
        </small>
      )}
      {trade && priorTrade && (
        <small>
          Scambio precedente: {fmt(priorTrade.price, 3)} € · {stamp(priorTrade.timestamp)}. Tra ultimi scambi:{' '}
          {pct((trade.price / priorTrade.price - 1) * 100)}. Non è una variazione tra chiusure.
        </small>
      )}
      {book && (
        <small>
          Denaro {fmt(book.bid, 3)} € · Lettera {fmt(book.ask, 3)} € · {stamp(book.timestamp)}
        </small>
      )}
    </span>
  )
}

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
  research,
  europe,
}: {
  session: Session
  hidden: boolean
  configure: () => void
  chart: (id: string) => void
  research: (code: string) => void
  europe: () => void
}) {
  const [missingOnly, filter] = useState(false)
  const markets = new Map<string, typeof s.positions>()
  for (const row of s.positions) {
    const venue = s.codes[row.id]?.split('.')[1] ?? ''
    markets.set(venue, [...(markets.get(venue) ?? []), row])
  }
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
          <div className="day-coverage" aria-label="Copertura per mercato">
            {[...markets].map(([venue, rows]) => {
              const count = rows.filter((row) => s.moves.has(row.id)).length
              return (
                <span key={venue} data-complete={count === rows.length}>
                  {venues[venue as keyof typeof venues] ?? 'Da verificare'}{' '}
                  <b>
                    {count}/{rows.length}
                  </b>
                </span>
              )
            })}
          </div>
          <button className="text-button" onClick={europe}>
            Listini europei ↗
          </button>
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
                Solo questi codici{s.needFx ? ' e il cambio EUR/USD' : ''}.{' '}
                {s.maxRequests > 0 && `Fino a ${s.maxRequests} richieste agli abbonamenti. `}
                Nessun rinnovo automatico.
              </small>
              {s.six && (
                <p>
                  SIX solo per i dati europei mancanti: ISIN del catalogo, sede e valuta. Possibile consumo
                  della quota SIX.
                </p>
              )}
              {!!s.exchanges.length && (
                <p>
                  File di borsa differiti di almeno 15 minuti. Uno scambio non sostituisce la chiusura. Denaro
                  e lettera non entrano nei totali.
                </p>
              )}
              <button className="primary" disabled={s.busy} onClick={() => s.load()}>
                {s.busy ? 'Recupero…' : 'Aggiorna seduta'}
              </button>
              {!!s.exchanges.length && s.maxRequests > 0 && (
                <button className="secondary" disabled={s.busy} onClick={() => s.load('official')}>
                  Aggiorna solo listini gratuiti
                </button>
              )}
              {s.attempted && (!!s.incomplete.length || (s.needFx && !s.conversion)) && (
                <button className="secondary" disabled={s.busy} onClick={() => s.load('missing')}>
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
          {!!s.gaps.size && (
            <button className="secondary" aria-pressed={missingOnly} onClick={() => filter(!missingOnly)}>
              {missingOnly ? 'Mostra tutti i titoli' : `Solo da completare (${s.gaps.size})`}
            </button>
          )}
        </>
      )}
      {sorted
        .filter((row) => !missingOnly || !s.gaps.size || s.gaps.has(row.id))
        .map((row) => {
          const m = s.moves.get(row.id)
          const price = s.standalone.get(row.id)
          const provisional = s.provisional.get(row.id)
          const observation = s.observations.get(row.id)
          return (
            <div key={row.id}>
              <button className="day-line" onClick={() => chart(row.id)}>
                <span>
                  {row.symbol} · {row.exchange}
                  <small>
                    {m
                      ? `${m.source} · ${dateLabel(m.date)}${m.at ? ' · ' + new Date(m.at).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' }) + ' Roma' : ''}`
                      : s.gaps.get(row.id)}
                  </small>
                  {observation && <ExchangeDetails observation={observation} />}
                  {price && (
                    <small>
                      {price.source} · {fmt(price.price, 3)} {row.currency} · {dateLabel(price.date)}
                      {price.at &&
                        ` · ${new Date(price.at).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })} Roma`}{' '}
                      · escluso dal totale
                    </small>
                  )}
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
              {!s.demo && s.codes[row.id] && (
                <button
                  className="text-button"
                  aria-label={`Storico e bilanci di ${row.symbol}`}
                  onClick={() => research(s.codes[row.id])}
                >
                  Storico e bilanci ↗
                </button>
              )}
            </div>
          )
        })}
      <small>
        Impatto a cambi costanti, non rendimento del conto. Verifica dividendi, frazionamenti e festività
        locali. Tocca un titolo per il grafico.
        {!s.demo && s.attempted && ' Dati differiti: © Euronext N.V. e Deutsche Börse AG.'}
      </small>
    </div>
  )
}
