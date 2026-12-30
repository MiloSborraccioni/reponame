import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { dateLabel, fmt, pct, signed, tone, type Analysis, type Book } from './book'
import { feedIdentity, freshFx, intradayLimit, validCode, validMapping, venues } from './market'
import { regularTime } from './marketHours'
import { recoverSession } from './sessionRecovery'
import { paceAnalysis } from './marketData'
import type { Quotes } from './quotes'
import { conflictingIsins, sessionDates, sessionReport, withSession, type SessionData } from './session'
import { dueClosures, portfolioPrices } from './portfolioPrices'
import { officialSource, type OfficialPrice } from './official'

export function useSession(
  book: Book,
  stats: Analysis,
  feed: Quotes,
  eod: boolean,
  euler: boolean,
  privateAccess: boolean,
  six: boolean,
  ecbFx?: SessionData['ecbFx'],
) {
  const enabled = eod || euler || privateAccess || six
  const [stored, setSnapshot] = useState<SessionData & { identity: string }>()
  const [preview, setPreview] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [issue, report] = useState('')
  const [, tick] = useState(0)
  const pending = useRef<AbortController | null>(null)
  const automatic = feed.active?.afterHours === true && feed.active.intraday === true && eod
  const attempts = useRef(new Map<string, number>())
  const paused = useRef(false)
  const automaticRequest = useRef<AbortController | null>(null)
  // One-off checks may include more listings than the authorised feed.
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
    feed.active?.mapping,
    automatic,
  ])
  const snapshot: SessionData = stored?.identity === identity ? stored : { bars: {}, ticks: [] }
  useEffect(() => {
    setSnapshot(undefined)
    attempts.current.clear()
    paused.current = false
    report('')
    setBusy(false)
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [identity])
  useEffect(() => {
    setPreview(undefined)
  }, [identity, feed.active?.allowLocal, feed.active?.estimateFromTrades])
  const now = Date.now()
  const data = { ...snapshot, ecbFx, ticks: [...snapshot.ticks, ...feed.quotes] }
  const checked = Object.fromEntries(Object.entries(mapping).filter(([, code]) => unique.includes(code)))
  const result = sessionReport(book, stats, checked, data, now, feed.fx)
  // A strict feed can show how many prices are ready without applying a mixed
  // total. A one-off preview never changes the saved consent or requests data.
  const candidate =
    stored?.identity === identity ? portfolioPrices(book, result, feed.active, checked, true) : null
  const estimates = candidate?.stats.rows.filter((s) => s.marketMark?.lastTradeDate) ?? []
  const missingPrices = candidate?.stats.rows.filter((s) => s.archived) ?? []
  const automaticEstimates =
    feed.active?.allowLocal && feed.active.afterHours && feed.active.estimateFromTrades === true
  const offerMixed =
    (missingPrices.length > 0 && !feed.active?.allowLocal) || (estimates.length > 0 && !automaticEstimates)
  const previewing = offerMixed && preview === identity
  const valuation =
    offerMixed && !previewing ? portfolioPrices(book, result, feed.active, checked) : candidate
  const positions = valuation?.stats ?? stats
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
    mode: 'all' | 'missing' | 'official' | 'auto' = 'all',
    assist?: {
      ids: string[]
      signal: AbortSignal
      progress: (message: string) => void
      receive: (value: ReturnType<typeof sessionReport>) => void
    },
  ) {
    if (!canLoad || pending.current) return
    const auto = mode === 'auto'
    const allowed = feed.active?.mapping
    if (auto && (!automatic || !allowed || !feed.authorized() || paused.current)) return
    const due = auto && allowed ? dueClosures(allowed, result, attempts.current, Date.now()) : []
    const missingFx =
      needFx &&
      !result.conversion &&
      (!result.closingFx ||
        (auto && result.closingFx.source === 'riferimento BCE' && due.some((c) => c.endsWith('.US'))))
    const requestFx = auto
      ? missingFx &&
        allowed &&
        !regularTime('USD.US', Date.now()) &&
        Object.values(allowed).some((c) => c.endsWith('.US')) &&
        Date.now() - (attempts.current.get('fx') ?? 0) >= 30 * 60000
      : mode !== 'official' && (mode === 'all' ? needFx : missingFx)
    if (auto && !due.length && !requestFx) return
    if (!auto && !assist) paused.current = false
    const controller = new AbortController()
    pending.current = controller
    if (auto) automaticRequest.current = controller
    const signal = assist ? AbortSignal.any([controller.signal, assist.signal]) : controller.signal
    if (assist) paceAnalysis(signal, assist.progress)
    if (auto) paceAnalysis(signal, report)
    setBusy(true)
    report('')
    const onlyOfficial = mode === 'official'
    const wanted = auto
      ? due
      : assist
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
      if ((!wanted.length && !requestFx) || signal.aborted) return
      if (auto) {
        const at = Date.now()
        for (const code of wanted) attempts.current.set(`${code}:${sessionDates(code, at).date}`, at)
        if (requestFx) attempts.current.set('fx', at)
      }
      const latest = await recoverSession({
        positions,
        eod: eod && !onlyOfficial,
        euler: euler && !onlyOfficial,
        six: six && !onlyOfficial && !auto,
        automatic: auto,
        ticks: feed.quotes,
        needFx: !!requestFx,
        allowClosingFx: true,
        signal,
      })
      if (signal.aborted) return
      if (latest.fx) attempts.current.delete('fx')
      if (latest.stopped) paused.current = true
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
        // A new file for the session supersedes a withdrawn print. An
        // unavailable file during nightly rotation supplies no such evidence.
        if (next?.noTradeDate) {
          delete official[code]
          continue
        }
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
        closingFx: latest.closingFx ?? snapshot.closingFx,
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
        { ...merged, ecbFx, ticks: [...merged.ticks, ...feed.quotes] },
        at,
        feed.fx,
      )
      for (const [code, row] of positions) {
        // A free-only refresh supplements a verified subscription series.
        // Do not replace it with a different closing convention.
        const move = result.moves.get(row.id)
        const standalone = result.standalone.get(row.id)
        if (
          standalone?.closeDate &&
          !updated.moves.has(row.id) &&
          !updated.standalone.has(row.id) &&
          snapshot.bars[code]
        )
          merged.bars[code] = snapshot.bars[code]
        if (
          move &&
          snapshot.bars[code] &&
          (updated.gaps.has(row.id) || (onlyOfficial && updated.moves.get(row.id)?.date === move.date))
        )
          merged.bars[code] = snapshot.bars[code]
      }
      setSnapshot({ ...merged, identity })
      report(latest.issue)
      assist?.receive(
        sessionReport(
          book,
          stats,
          checked,
          { ...merged, ecbFx, ticks: [...merged.ticks, ...feed.quotes] },
          at,
          feed.fx,
        ),
      )
    } catch {
      if (!signal.aborted) report('Recupero interrotto. Riprova dalla seduta.')
    } finally {
      if (automaticRequest.current === controller) automaticRequest.current = null
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }
  const refreshClosed = useEffectEvent(() => {
    if (document.hidden || !navigator.onLine) {
      if (automaticRequest.current) {
        automaticRequest.current.abort()
        attempts.current.clear()
      }
      return
    }
    void load('auto')
  })
  useEffect(() => {
    if (!automatic || !canLoad) return
    const run = () => refreshClosed()
    const initial = setTimeout(run, 0)
    const timer = setInterval(run, 30000)
    window.addEventListener('online', run)
    window.addEventListener('offline', run)
    window.addEventListener('focus', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
      window.removeEventListener('online', run)
      window.removeEventListener('offline', run)
      window.removeEventListener('focus', run)
      document.removeEventListener('visibilitychange', run)
      automaticRequest.current?.abort()
    }
  }, [identity, automatic, canLoad])
  const selection = feed.active?.mapping ?? checked
  const canActivate = eod && canLoad && !feed.blocked.length && validMapping(book, selection, true)
  function activate() {
    if (!canActivate) return
    const names = Object.values(selection).join(', ')
    const mixed = feed.active?.allowLocal ?? !feed.active
    if (
      window.confirm(
        `Attivare i prezzi automatici su questo dispositivo per ${names}? Verifica listini e valute.\n\nIn primo piano: diretta EODHD e dati al minuto ogni 2 minuti se necessario. A mercati chiusi: Eulerpool, EODHD e listini ufficiali, con EUR/USD se necessario. Possibile consumo di crediti. Riprovo le chiusure mancanti ogni 30 minuti.\n\n${mixed ? 'Se manca la chiusura uso come stima l’ultimo scambio Euronext della seduta, altrimenti il prezzo di archivio. Segnalo il totale misto.' : 'Se manca un prezzo mantengo tutto il portafoglio in archivio.'} Disattiva da Mercati → Quotazioni.`,
      )
    )
      feed.configure(selection, mixed, true, mixed)
  }
  return {
    ...result,
    valuation,
    missingPrices,
    estimates,
    previewing,
    toggleMixed: offerMixed ? () => setPreview(preview === identity ? undefined : identity) : undefined,
    automatic,
    canActivate,
    activate,
    paused: paused.current,
    stats: withSession(positions, result),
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
      Number(needFx) * 2,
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
    positions: positions.rows,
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
            mercato chiuso. Le quotazioni verificate aggiornano il controvalore, senza scrivere nel registro.
            Le aste senza scambi non valorizzano i titoli.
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
          {s.hasUsd && s.closingFx && (
            <small>
              EUR/USD {fmt(s.closingFx.rate, 5)} · {s.closingFx.source} del {dateLabel(s.closingFx.date)}
            </small>
          )}
          {s.canLoad && (
            <details open={s.amount === null || undefined}>
              <summary>Recupera seduta · {s.sources}</summary>
              <p>{s.batch.join(' · ')}</p>
              <small>
                Solo questi codici{s.needFx ? ' e il cambio EUR/USD' : ''}.{' '}
                {s.maxRequests > 0 && `Fino a ${s.maxRequests} richieste agli abbonamenti. `}
                {s.automatic
                  ? 'Chiusure automatiche attive sui codici autorizzati.'
                  : 'Nessun rinnovo automatico.'}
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
              {s.attempted && (!!s.incomplete.length || (s.needFx && !s.conversion && !s.closingFx)) && (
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
                  {row.marketMark?.lastTradeDate && (
                    <small className="amber">
                      Usato solo per stimare il controvalore, non per la variazione di seduta.
                    </small>
                  )}
                  {price && (
                    <small>
                      {price.source} · {fmt(price.price, 3)} {row.currency} · {dateLabel(price.date)}
                      {price.at &&
                        ` · ${new Date(price.at).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })} Roma`}{' '}
                      · variazione non disponibile
                    </small>
                  )}
                  {!m && provisional && (
                    <small>
                      Eulerpool · provvisorio del {dateLabel(provisional.date)} · {fmt(provisional.price, 3)}{' '}
                      {row.currency}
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
