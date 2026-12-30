import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { ChevronDown, Radio, RefreshCw } from 'lucide-react'
import { analyze, dateLabel, eur, fmt, stockKey, type Book } from './book'
import {
  feedIdentity,
  feedMapping,
  directLimit,
  intradayLimit,
  intradayQuote,
  maxTickers,
  priceSource,
  listing,
  listingVenue,
  matchesPosition,
  priceFloor,
  quoteDate,
  reconcileFeed,
  validMapping,
  type Feed,
  type Quote,
  type QuoteMap,
} from './market'
import { CoveragePanel } from './coveragePanel'
import { AuditPanel } from './auditPanel'
import { marketData, minutes } from './marketData'
import { useLive } from './useLive'
import { quoteCoverage } from './quoteCoverage'
import { regionOf } from './liveData'
import { regularTime } from './marketHours'
import './quoteStatus.css'

const sessionKey = 'meridian.feed.v1'
function savedFeed() {
  try {
    return JSON.parse(localStorage.getItem(sessionKey) ?? 'null') as Feed | null
  } catch {
    return null
  }
}
const clock = (value: number) =>
  new Date(value).toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
    dateStyle: 'short',
    timeStyle: 'medium',
  })
export function useQuotes(book: Book, enabled: boolean) {
  const [session, setSession] = useState(() => ({ book, feed: savedFeed() }))
  const [batch, setBatch] = useState<Quote[]>([])
  const [message, setMessage] = useState('')
  const [nonce, retry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [timestamp, setTime] = useState(Date.now)
  const [blocked, setBlocked] = useState<string[]>([])
  const feed = useMemo(() => reconcileFeed(session.book, book, session.feed), [session, book])
  const changed = !book.demo && !!feed?.suspended
  const active = enabled && !book.demo && !changed ? feed : null
  const hasUsd = book.stocks.some((s) => s.currency === 'USD')
  const [recovered, recover] = useState<{ feed: Feed; quote: Quote }[]>([])
  // Radar still needs suggestions for every holding. Only active.mapping may be sent automatically.
  const mapping = feedMapping(book, active?.mapping)
  useEffect(() => {
    if (!feed || (session.book === book && session.feed === feed)) return
    if (session.feed !== feed) {
      try {
        // Never restore consent revoked in another tab.
        if (JSON.stringify(savedFeed()) !== JSON.stringify(session.feed)) {
          setSession({ book, feed: null })
          return
        }
        localStorage.setItem(sessionKey, JSON.stringify(feed))
      } catch {
        setMessage('Modifica del flusso non salvata: memoria locale non disponibile.')
        setSession({ book, feed: { ...feed, suspended: true } })
        return
      }
    }
    setSession({ book, feed })
  }, [book, session, feed])
  // A full sale narrows the persisted consent above. Verify it only after
  // the write, otherwise the surviving symbols never reconnect.
  const live = useLive(active, savedFeed)
  useEffect(() => {
    function reset(e: StorageEvent) {
      if (e.key === sessionKey || e.key === null) {
        setSession((current) => ({ ...current, feed: null }))
        setBatch([])
      }
    }
    window.addEventListener('storage', reset)
    return () => window.removeEventListener('storage', reset)
  }, [])
  function onConflict(codes: string[]) {
    setBlocked((prev) => [...new Set([...prev, ...codes])])
    // The user may have activated the feed while the checks were still running.
    configure()
  }
  function configure(mapping?: QuoteMap, allowLocal = false, afterHours = false, estimateFromTrades = false) {
    if (
      mapping &&
      (!enabled ||
        book.demo ||
        !validMapping(book, mapping, allowLocal) ||
        Object.values(mapping).some((code) => blocked.includes(code)))
    )
      return
    const config = mapping
      ? {
          id: feedIdentity(book.stocks),
          mapping,
          allowLocal,
          selectedOnly: allowLocal,
          intraday: true,
          afterHours,
          estimateFromTrades: estimateFromTrades && afterHours && allowLocal,
          forex: hasUsd && Object.keys(mapping).length < maxTickers,
        }
      : null
    try {
      if (config) localStorage.setItem(sessionKey, JSON.stringify(config))
      else localStorage.removeItem(sessionKey)
    } catch {
      if (config) {
        setMessage('Attivazione non salvata: memoria locale non disponibile.')
        return
      }
    }
    setBatch([])
    setMessage('')
    setSession({ book, feed: config })
  }
  const needsMinute = useEffectEvent((codes: string[]) =>
    codes.filter(
      (code) =>
        !live.ticks.some(
          (q) => q.code === code && intradayQuote(q, Date.now()) && Date.now() - q.timestamp < 120_000,
        ),
    ),
  )
  useEffect(() => {
    if (!active) {
      setBusy(false)
      return
    }
    const controller = new AbortController()
    const refused = new Set<string>()
    let refusal = ''
    let loading = false,
      checked = 0
    const update = async () => {
      if (document.hidden || loading || !navigator.onLine) return
      if (Date.now() - checked < (active.intraday ? 120000 : 900000)) return
      if (JSON.stringify(savedFeed()) !== JSON.stringify(active)) {
        setSession((current) => ({ ...current, feed: null }))
        return
      }
      checked = Date.now()
      const codes = Object.values(active.mapping)
      const wanted = active.intraday
        ? needsMinute(codes).filter((code) => regularTime(code, checked) && !refused.has(code))
        : codes
      if (!wanted.length) {
        setMessage(refusal)
        setBusy(false)
        return
      }
      loading = true
      setBusy(true)
      try {
        const { quotes, issue, blocked } = active.intraday
          ? await minutes(wanted, controller.signal)
          : {
              quotes: await marketData<Quote[]>({ action: 'quotes', codes }, controller.signal),
              issue: '',
              blocked: undefined,
            }
        if (!controller.signal.aborted) {
          const at = Date.now()
          setBatch((prev) => {
            const fresh = new Map(
              prev.filter((q) => codes.includes(q.code) && intradayQuote(q, at)).map((q) => [q.code, q]),
            )
            for (const q of quotes)
              if (
                codes.includes(q.code) &&
                intradayQuote(q, at) &&
                (fresh.get(q.code)?.timestamp ?? 0) <= q.timestamp
              )
                fresh.set(q.code, q)
            return [...fresh.values()]
          })
          setTime(at)
          if (blocked?.length) {
            for (const code of blocked) refused.add(code)
            refusal = `${issue} Recupero sospeso per questi codici. Usa «Aggiorna prezzi» per riprovare.`
          }
          setMessage(refusal || issue)
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setMessage((e as Error).message)
          // Keep the last successful batch until its normal expiry.
        }
      } finally {
        loading = false
        if (!controller.signal.aborted) setBusy(false)
      }
    }
    void update()
    const timer = setInterval(update, 10000)
    window.addEventListener('online', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('online', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [active, nonce])
  // Keep fresh survivor prices during the post-sale refresh, never those of removed listings.
  const codes = new Set(Object.values(active?.mapping ?? {}))
  const now = Math.max(timestamp, Date.now())
  const delayed = batch.filter((q) => codes.has(q.code) && intradayQuote(q, now))
  const observations = new Map(delayed.map((q) => [q.code, q]))
  for (const entry of recovered) {
    if (entry.feed !== active || !intradayQuote(entry.quote, now)) continue
    const old = observations.get(entry.quote.code)
    if (!old || old.timestamp < entry.quote.timestamp) observations.set(entry.quote.code, entry.quote)
  }
  for (const tick of live.ticks) {
    const old = observations.get(tick.code)
    if (!codes.has(tick.code) || !intradayQuote(tick, now) || (old && old.timestamp > tick.timestamp))
      continue
    if (old?.isin) {
      const position = book.stocks.find((s) => active?.mapping[stockKey(s)] === tick.code)
      if (!position || !matchesPosition(old, position)) continue
    }
    observations.set(tick.code, tick)
  }
  const quotes = [...observations.values()]
  const coverage = active ? quoteCoverage(book, active, quotes, now, live.fxExpired ? null : live.fx) : null
  const fx = coverage?.fx
  const marked = coverage?.marked ?? null
  // Expire or relabel each price at its own source timestamp, even with no
  // incoming messages. Re-evaluate immediately when a throttled tab returns.
  useEffect(() => {
    if (!active) return
    const deadlines = quotes.flatMap((q) => [
      q.timestamp + intradayLimit + 1,
      ...(q.source === 'Cboe' ? [q.timestamp + directLimit + 1] : []),
    ])
    // Recheck venue closes and the displayed age at minute boundaries.
    deadlines.push(now - (now % 60000) + 60000)
    if (fx) deadlines.push(fx.timestamp + intradayLimit + 1)
    const next = Math.min(...deadlines.filter((t) => t > now))
    const refresh = () => setTime(Date.now())
    const timer = Number.isFinite(next) ? setTimeout(refresh, Math.max(1, next - Date.now())) : undefined
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [active, quotes, now, fx])
  const label = coverage
    ? [
        modeLabels[coverage.mode],
        `Copertura entro 15 min: ${coverage.freshCount}/${book.stocks.length}`,
        coverage.directCount && !live.error && `Diretta ${coverage.directCount}/${book.stocks.length}`,
        coverage.sources.join(' + '),
        coverage.oldest && `da ${clock(coverage.oldest)} (Roma)`,
        coverage.fxIssue,
        fx && `EUR/USD medio ${fmt(fx.rate, 5)} · EODHD ${clock(fx.timestamp)} Roma`,
        marked?.traded && 'Operazioni recenti: P/L di seduta non ricostruibile',
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Prezzi locali · ' + dateLabel(book.quoteDate ?? book.asOf)
  return {
    marked,
    coverage,
    subtotal: coverage?.subtotal ?? null,
    freshCount: coverage?.freshCount ?? 0,
    requested: !book.demo && !!feed,
    fx,
    active,
    authorized: () => !!active && JSON.stringify(savedFeed()) === JSON.stringify(active),
    live,
    recover: (quote: Quote) => {
      if (active)
        recover((prev) => [
          ...prev.filter((entry) => entry.feed === active && entry.quote.code !== quote.code),
          { feed: active, quote },
        ])
    },
    mapping,
    changed,
    label,
    quotes,
    missing: coverage?.missing ?? [],
    message,
    busy,
    configure,
    blocked,
    onConflict,
    refresh: () => {
      live.retry()
      retry((n) => n + 1)
    },
  }
}
export type Quotes = ReturnType<typeof useQuotes>

const modeLabels = { archive: 'Totale di archivio', mixed: 'Stima mista', current: 'Totale intraday' }

function QuoteStatus({ book, feed }: { book: Book; feed: Quotes }) {
  const c = feed.coverage
  if (!c) return null
  const closed = Object.values(feed.active!.mapping).filter((code) => !regularTime(code, Date.now()))
  const weight = c.freshCount < book.stocks.length && c.weight > 99.9 ? '>99,9' : fmt(c.weight, 1)
  return (
    <details className="quote-status">
      <summary>
        <span
          aria-hidden="true"
          className="quote-dial"
          style={{ background: `conic-gradient(var(--mint) ${c.weight}%, #344859 0)` }}
        />
        <span>
          <b>Intraday · {modeLabels[c.mode]}</b>
          <small>
            {c.freshCount}/{book.stocks.length} coperte · {weight}% del peso
          </small>
          {c.fxIssue && <small className="amber">{c.fxIssue}</small>}
          <small>{closed.length > 0 && `Fuori seduta: ${closed.length} · `}Dettagli copertura</small>
        </span>
        <ChevronDown size={18} />
      </summary>
      <div>
        <b>
          Prezzi validi: {c.priceCount} · Valorizzabili in euro: {c.freshCount}
        </b>
        <small>Controvalore coperto: {c.subtotal === null ? '—' : eur(c.subtotal)}</small>
        <small>
          Peso sul controvalore di archivio. Servono prezzo di seduta e, per i dollari, EUR/USD entro 15
          minuti.
        </small>
        {c.oldest && (
          <small>
            {c.sources.join(' + ')} · dato più vecchio, cambio incluso se necessario: {clock(c.oldest)} Roma (
            {Math.floor(c.delayMs! / 60000)} min fa)
          </small>
        )}
        {closed.length > 0 && (
          <small>
            Fuori orario ordinario stimato: {closed.join(', ')}. Calendario indicativo, escluse sospensioni
            straordinarie.
          </small>
        )}
        {c.mode === 'mixed' && <small>Prezzi di archivio: {c.marked!.local.join(', ')}</small>}
      </div>
    </details>
  )
}

type FeedProps = { book: Book; feed: Quotes; enabled: boolean; eulerpool?: boolean }

export function FeedPanel(props: FeedProps) {
  return <FeedEditor key={feedIdentity(props.book.stocks)} {...props} />
}

function FeedEditor({ book, feed, enabled, eulerpool }: FeedProps) {
  const { live } = feed
  const [pending, wait] = useState('')
  const [notices, note] = useState<Record<string, string>>({})
  async function fill(code: string, s: Book['stocks'][number]) {
    wait(code)
    try {
      const q = await marketData<Quote>({ action: 'eulerTrade', code })
      if (q.code !== code || !matchesPosition(q, s))
        throw Error('Identità non verificata. Controlla il codice e l’ISIN.')
      if (q.session === 'extended-hours') throw Error('Scambio fuori seduta: non applicato.')
      if (!intradayQuote(q, Date.now()) || quoteDate(q, Date.now()) < priceFloor(book, s))
        throw Error('Prezzo fuori validità: non applicato.')
      feed.recover(q)
      note((prev) => ({ ...prev, [code]: '' }))
    } catch (e) {
      note((prev) => ({ ...prev, [code]: (e as Error).message }))
    } finally {
      wait('')
    }
  }
  const [draft, setDraft] = useState(() => feed.mapping)
  const [confirm, check] = useState(false)
  const [allowLocal, mix] = useState(feed.active?.allowLocal ?? true)
  const [afterHours, includeClosings] = useState(feed.active?.afterHours ?? false)
  const [estimateTrades, allowTradeEstimate] = useState(feed.active?.estimateFromTrades ?? false)
  const [included, select] = useState(() => {
    if (feed.active) return new Set(Object.keys(feed.active.mapping))
    const supported = Object.keys(draft).filter((id) => draft[id])
    return new Set(supported.length <= maxTickers ? supported : [])
  })
  const selection = allowLocal
    ? Object.fromEntries(Object.entries(draft).filter(([id]) => included.has(id)))
    : draft
  const conflicts = Object.values(selection).filter((code) => feed.blocked.includes(code))
  const ready = validMapping(book, selection, allowLocal)
  const items = book.stocks
    .filter((s) => Object.hasOwn(selection, stockKey(s)))
    .map((s) => ({ code: selection[stockKey(s)], name: s.name, currency: s.currency, isin: s.isin }))
  return (
    <section className="panel pad market-feed">
      <div className="panel-title">
        <h2>
          <Radio size={18} />
          Flusso quotazioni
        </h2>
        <small>{feed.active ? 'Attivo' : feed.changed ? 'Sospeso' : 'Non attivo'}</small>
      </div>
      <QuoteStatus book={book} feed={feed} />
      {enabled && !book.demo && (
        <div className="live-deck">
          <div className="statusrow">
            <b>Intraday · EODHD All‑In‑One</b>
            {feed.active && (
              <button
                className={live.running ? 'secondary' : 'primary'}
                type="button"
                onClick={() =>
                  live.running
                    ? feed.configure()
                    : feed.configure(
                        feed.active!.mapping,
                        feed.active!.allowLocal,
                        feed.active!.afterHours,
                        feed.active!.estimateFromTrades,
                      )
                }
              >
                <Radio size={16} />
                {live.running
                  ? feed.active.afterHours
                    ? 'Ferma prezzi automatici'
                    : 'Ferma intraday'
                  : 'Attiva intraday automatico'}
              </button>
            )}
          </div>
          <p>
            {!feed.active && 'Verifica i ticker e conferma qui sotto. '}
            {feed.active &&
              !live.running &&
              'Hai ancora il vecchio differito. Passa alla diretta per ricevere gli scambi senza attendere la chiusura. '}
            Scambi Cboe Europe e EDGX USA. Diretta entro 60 secondi; fino a 15 minuti mostriamo l’ultimo
            scambio con orario. Fuori seduta: sola lettura. Non è il book del broker.
          </p>
          {feed.active?.forex && (
            <small>
              EUR/USD · {live.status.forex ?? 'In attesa'}
              {feed.fx && ` · ${fmt(feed.fx.rate, 5)} · ${clock(feed.fx.timestamp)} Roma`}
            </small>
          )}
          {live.running &&
            (live.error ? (
              <p className="amber" role="status">
                {live.error}
              </p>
            ) : (
              <>
                {[...new Set(Object.values(feed.active!.mapping).map(regionOf))].map((region) => (
                  <small key={region}>
                    {region === 'eu' ? 'Europa' : 'USA'} · {live.status[region] ?? 'Connessione…'}
                  </small>
                ))}
                <div className="print-grid">
                  {Object.values(feed.active!.mapping).map((code) => {
                    const tick = live.ticks.find((q) => q.code === code)
                    return (
                      <div key={code} data-print={!!tick && intradayQuote(tick, Date.now())}>
                        <b>{code}</b>
                        {tick ? (
                          <>
                            <strong>
                              {fmt(tick.price, 3)} {regionOf(code) === 'eu' ? 'EUR' : 'USD'}
                            </strong>
                            <small>
                              {intradayQuote(tick, Date.now())
                                ? priceSource(tick, Date.now())
                                : 'Fuori seduta'}{' '}
                              · {clock(tick.timestamp)} Roma
                            </small>
                          </>
                        ) : (
                          <small>
                            {feed.quotes.some((q) => q.code === code)
                              ? 'Prezzo intraday in tabella'
                              : 'Nessuno scambio recente'}
                          </small>
                        )}
                      </div>
                    )
                  })}
                </div>
                <small>
                  La connessione non conferma la copertura. Se non arrivano scambi verifica orari, codice e
                  piano in Fonti.
                </small>
              </>
            ))}
        </div>
      )}
      <p>
        Con l’intraday attivo, a ogni apertura e solo in primo piano, inviamo a EODHD i ticker confermati
        (fino a 50, limite condiviso con le altre sessioni). Per quelli senza scambi recenti interroghiamo
        anche i prezzi al minuto: fino a una richiesta per titolo ogni 2 minuti in orario di seduta.
        {book.stocks.some((s) => s.currency === 'USD') &&
          (items.length < maxTickers
            ? ' Con posizioni in dollari includiamo anche EUR/USD (1 simbolo). Senza punto medio denaro/lettera entro 15 minuti le posizioni USD restano in archivio.'
            : ' A 50 titoli le posizioni USD restano in archivio. Selezionane al massimo 49 per includere EUR/USD.')}
      </p>
      {items.some(({ code }) => code?.endsWith('.MI')) && (
        <p>
          Milano · la diretta usa Cboe Europe via EODHD. Il file differito Euronext del listino è separato:
          non alimenta la diretta.
        </p>
      )}
      {!book.demo && !feed.active && (
        <p className="amber" role="status">
          {feed.changed
            ? 'Automazione sospesa: posizioni o codici cambiati. Verifica e riconferma la selezione.'
            : 'Aggiornamento automatico non attivo.'}{' '}
          Prezzi locali in uso.{!enabled && ' EODHD non disponibile.'}
        </p>
      )}
      {!book.demo && enabled && !feed.active && (
        <label className="check">
          <input
            type="checkbox"
            checked={allowLocal}
            onChange={(e) => {
              mix(e.target.checked)
              check(false)
            }}
          />
          Consenti un totale misto: scegli da 1 a 50 titoli. Gli altri e quelli senza prezzo valido restano
          locali. Senza questa scelta basta una quotazione mancante per usare solo prezzi locali.
        </label>
      )}
      {allowLocal && (
        <p role="status">
          Selezionati: {items.length} / 50 · Solo locali: {book.stocks.length - items.length}. Verifica e
          aggiornamento inviano solo i codici selezionati.
        </p>
      )}
      {!book.demo && enabled && !feed.active && allowLocal && book.stocks.length > maxTickers && (
        <button
          type="button"
          className="secondary"
          onClick={() => {
            select(
              new Set(
                analyze(book)
                  .rows.filter((row) => draft[row.id] && listingVenue(row))
                  .slice(0, maxTickers)
                  .map((row) => row.id),
              ),
            )
            check(false)
          }}
        >
          Preseleziona fino a 50 titoli per peso
        </button>
      )}
      {!book.demo && enabled && eulerpool && ready && (
        <AuditPanel key={JSON.stringify(items)} items={items} feed={feed} disabled={!!conflicts.length} />
      )}
      {!book.demo &&
        enabled &&
        Array.from({ length: Math.max(1, Math.ceil(items.length / 15)) }, (_, i) => {
          const group = items.slice(i * 15, i * 15 + 15)
          return (
            <div key={JSON.stringify(group)}>
              {items.length > 15 && (
                <small>
                  Verifica facoltativa · gruppo {i + 1} · da {group[0].code} a {group.at(-1)?.code}
                </small>
              )}
              <CoveragePanel items={group} disabled={!ready || feed.busy} onConflict={feed.onConflict} />
            </div>
          )
        })}
      {book.demo && (
        <p>
          Importa le tue posizioni da Dati per attivare il flusso. La demo non usa il tuo abbonamento per
          aggiornare le posizioni.
        </p>
      )}
      {feed.active && eulerpool && (
        <p>
          Prezzo mancante? «Recupera con Eulerpool» invia il singolo codice (fino a una richiesta a consumo) e
          usa solo uno scambio di seduta entro 15 minuti, mai una chiusura giornaliera.
        </p>
      )}
      {feed.active && !feed.busy && feed.missing.length > 0 && (
        <p className="amber" role="status">
          Nessun prezzo utilizzabile per {feed.missing.join(', ')}. In Fonti prova il singolo codice per
          distinguere copertura, piano e quota.
        </p>
      )}
      <div className="table-wrap feed-list">
        <table>
          <thead>
            <tr>
              <th>Posizione</th>
              <th>Codice listino</th>
              <th>Locale</th>
              <th>Feed</th>
              <th>Data · Roma</th>
            </tr>
          </thead>
          <tbody>
            {book.stocks.map((s) => {
              const id = stockKey(s),
                code = draft[id]
              const supported = !!listingVenue(s)
              const selected = Object.hasOwn(selection, id)
              const quote = selected ? feed.quotes.find((q) => q.code === code) : undefined
              const mismatch = quote && !matchesPosition(quote, s)
              const usable = feed.coverage?.prices.has(code)
              return (
                <tr key={id}>
                  <td>
                    {allowLocal ? (
                      <label className="check feed-choice">
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={!supported || !!feed.active || (!selected && included.size >= maxTickers)}
                          onChange={(e) => {
                            const next = new Set(included)
                            if (e.target.checked) next.add(id)
                            else next.delete(id)
                            select(next)
                            check(false)
                          }}
                        />
                        {id}
                      </label>
                    ) : (
                      id
                    )}
                    <small>
                      {s.name} · {s.currency}
                    </small>
                  </td>
                  <td>
                    <input
                      aria-label={'Codice ' + id}
                      value={code ?? ''}
                      maxLength={22}
                      disabled={!supported || !!feed.active || !selected}
                      onChange={(e) => {
                        setDraft({ ...draft, [id]: e.target.value.trim().toUpperCase() })
                        check(false)
                      }}
                    />
                    {!supported && <small>Listino o valuta non supportati</small>}
                    {listing(s) !== listing(s, s.symbol) && <small>Codice listino: {listing(s)}</small>}
                  </td>
                  <td data-title="Locale">{fmt(s.price)}</td>
                  <td data-title="Feed">
                    {quote && usable ? fmt(quote.price) : '—'}
                    <small>
                      {!selected
                        ? 'Solo locale'
                        : !feed.active
                          ? ''
                          : mismatch
                            ? 'ISIN diverso'
                            : !usable
                              ? 'Locale'
                              : priceSource(quote!, Date.now())}
                    </small>
                    {usable && s.currency === 'USD' && !feed.fx && (
                      <small className="amber">Solo prezzo · manca EUR/USD</small>
                    )}
                    {feed.active && eulerpool && selected && !usable && !mismatch && !feed.busy && (
                      <>
                        <button className="text-button" disabled={!!pending} onClick={() => fill(code, s)}>
                          {pending === code ? 'Ricerca…' : 'Recupera con Eulerpool'}
                        </button>
                        {notices[code] && <small className="amber">{notices[code]}</small>}
                      </>
                    )}
                  </td>
                  <td data-title="Data · Roma">
                    {quote ? (quote.closeDate ? dateLabel(quote.closeDate) : clock(quote.timestamp)) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!ready && (
        <p className="amber">
          Seleziona da 1 a 50 codici distinti, coerenti con listino e valuta. Per escludere posizioni o
          listini non supportati, usa il totale misto.
        </p>
      )}
      {feed.message && <p role="alert">{feed.message}</p>}
      {conflicts.length > 0 && (
        <p className="error" role="alert">
          Aggiornamento bloccato: ISIN o valuta non corrispondono per {conflicts.join(', ')}. Correggi il
          codice e ripeti la verifica.
        </p>
      )}
      {feed.active ? (
        <>
          <p>
            Copertura del solo intraday: {feed.label}. Le posizioni originali e lo storico restano invariati.
            {feed.active.afterHours &&
              ' Per i listini chiusi il portafoglio usa le chiusure verificate in Seduta.'}{' '}
            {feed.active.allowLocal && feed.active.afterHours && feed.active.estimateFromTrades
              ? 'Se mancano sia la quotazione sia la stima Euronext'
              : 'Se mancano prezzi validi'}
            {feed.active.allowLocal
              ? ' si mantengono quelli locali per i soli titoli scoperti.'
              : ' si usano i prezzi locali per tutto il portafoglio.'}{' '}
            Il risultato di seduta richiede tutti i contributi sulla stessa data.
          </p>
          {feed.active.allowLocal && feed.active.afterHours && (
            <label className="check">
              <input
                type="checkbox"
                checked={feed.active.estimateFromTrades === true}
                onChange={(e) => feed.configure(feed.active!.mapping, true, true, e.target.checked)}
              />
              Se manca la chiusura, stima il valore con l’ultimo scambio Euronext della seduta. Non entra nel
              risultato giornaliero.
            </label>
          )}
          <div className="statusrow">
            <button className="secondary" onClick={() => feed.configure()}>
              Disattiva
            </button>
            <button className="primary" disabled={feed.busy} onClick={feed.refresh}>
              <RefreshCw />
              Aggiorna prezzi
            </button>
          </div>
        </>
      ) : (
        !book.demo &&
        enabled && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={afterHours}
                onChange={(e) => {
                  includeClosings(e.target.checked)
                  check(false)
                }}
              />
              Aggiorna anche le chiusure con Eulerpool, EODHD, listini ufficiali ed eventuale EUR/USD. Riprova
              i dati mancanti ogni 30 minuti in primo piano. Possibile consumo di crediti.
            </label>
            {allowLocal && afterHours && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={estimateTrades}
                  onChange={(e) => {
                    allowTradeEstimate(e.target.checked)
                    check(false)
                  }}
                />
                Se manca la chiusura, stima il valore con l’ultimo scambio Euronext della seduta. Non entra
                nel risultato giornaliero.
              </label>
            )}
            <label className="check">
              <input
                type="checkbox"
                disabled={!ready || !!conflicts.length}
                checked={confirm}
                onChange={(e) => check(e.target.checked)}
              />
              Ho verificato le corrispondenze, incluse le valute di negoziazione e gli eventuali ADR.
              Autorizzo l’invio automatico dei ticker e il recupero al minuto su questo dispositivo.
            </label>
            <button
              className="primary"
              disabled={!ready || !confirm || conflicts.length > 0}
              onClick={() => {
                check(false)
                feed.configure(selection, allowLocal, afterHours, estimateTrades)
              }}
            >
              {afterHours ? 'Attiva prezzi automatici' : 'Attiva intraday automatico'}
            </button>
          </>
        )
      )}
    </section>
  )
}
