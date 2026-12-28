import { useEffect, useMemo, useState } from 'react'
import { Radio, RefreshCw } from 'lucide-react'
import { analyze, dateLabel, fmt, stockKey, type Book } from './book'
import {
  feedIdentity,
  feedMapping,
  listing,
  listingVenue,
  markedBook,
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
import { marketData } from './marketData'
import { useLive } from './useLive'
import { regionOf } from './liveData'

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
  const [batch, setBatch] = useState<{ quotes: Quote[]; at: number }>()
  const [message, setMessage] = useState('')
  const [nonce, retry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [timestamp, setTime] = useState(Date.now)
  const [blocked, setBlocked] = useState<string[]>([])
  const feed = useMemo(() => reconcileFeed(session.book, book, session.feed), [session, book])
  const changed = !book.demo && !!feed?.suspended
  const active = enabled && !book.demo && !changed ? feed : null
  const live = useLive(active, savedFeed)
  const [recovered, recover] = useState<{ feed: Feed; quote: Quote; at: number }[]>([])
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
  useEffect(() => {
    function reset(e: StorageEvent) {
      if (e.key === sessionKey || e.key === null) {
        setSession((current) => ({ ...current, feed: null }))
        setBatch(undefined)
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
  function configure(mapping?: QuoteMap, allowLocal = false) {
    if (
      mapping &&
      (!enabled ||
        book.demo ||
        !validMapping(book, mapping, allowLocal) ||
        Object.values(mapping).some((code) => blocked.includes(code)))
    )
      return
    const config = mapping
      ? { id: feedIdentity(book.stocks), mapping, allowLocal, selectedOnly: allowLocal }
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
    setBatch(undefined)
    setMessage('')
    setSession({ book, feed: config })
  }
  useEffect(() => {
    if (!active) {
      setBusy(false)
      return
    }
    const controller = new AbortController()
    let loading = false,
      checked = 0
    const update = async () => {
      if (document.hidden || loading) return
      setTime(Date.now())
      if (Date.now() - checked < 900000) return
      if (JSON.stringify(savedFeed()) !== JSON.stringify(active)) {
        setSession((current) => ({ ...current, feed: null }))
        return
      }
      checked = Date.now()
      loading = true
      setBusy(true)
      try {
        const quotes = await marketData<Quote[]>(
          { action: 'quotes', codes: Object.values(active.mapping) },
          controller.signal,
        )
        if (!controller.signal.aborted) {
          setBatch({ at: Date.now(), quotes })
          setTime(Date.now())
          setMessage('')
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
    const timer = setInterval(update, 60000)
    document.addEventListener('visibilitychange', update)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [active, nonce])
  // Keep fresh survivor prices during the post-sale refresh, never those of removed listings.
  const codes = new Set(Object.values(active?.mapping ?? {}))
  const now = live.running ? Date.now() : timestamp
  const delayed =
    active && batch && now - batch.at < 1800000 ? batch.quotes.filter((q) => codes.has(q.code)) : []
  const observations = new Map(delayed.map((q) => [q.code, q]))
  for (const entry of recovered) {
    if (entry.feed !== active || now - entry.at >= 1800000) continue
    const old = observations.get(entry.quote.code)
    if (!old || quoteDate(old, now) < quoteDate(entry.quote, now))
      observations.set(entry.quote.code, entry.quote)
  }
  for (const tick of live.ticks) {
    const old = observations.get(tick.code)
    if (tick.session !== 'open' || !quoteDate(tick, now) || (old && old.timestamp > tick.timestamp)) continue
    if (old?.isin) {
      const position = book.stocks.find((s) => active?.mapping[stockKey(s)] === tick.code)
      if (!position || !matchesPosition(old, position)) continue
    }
    observations.set(tick.code, tick)
  }
  const quotes = [...observations.values()]
  const missing = [...codes].filter((code) => !observations.has(code))
  const marked = active ? markedBook(book, active.mapping, quotes, now, active.allowLocal) : null
  const used = quotes.filter((q) => !marked?.local.includes(q.code))
  const closing = used.filter((q) => q.closeDate)
  const prints = used.filter((q) => q.source === 'Cboe')
  const oldest = Math.min(...used.filter((q) => !q.closeDate && q.source !== 'Cboe').map((q) => q.timestamp))
  const sources = [...new Set(used.map((q) => q.source ?? 'EODHD'))].join(' + ')
  const label = marked
    ? [
        marked.local.length &&
          `Totale misto · locali: ${marked.local.length > 15 ? marked.local.length : marked.local.join(', ')}`,
        sources,
        prints.length > 0 &&
          `Diretta ${prints.length}/${book.stocks.length} · da ${clock(Math.min(...prints.map((q) => q.timestamp)))} (Roma)`,
        Number.isFinite(oldest) && `differiti da ${clock(oldest)} (Roma)`,
        closing.length > 0 &&
          `${closing.length} chiusure da ${dateLabel(closing.map((q) => q.closeDate!).sort()[0])}`,
        marked.traded && 'Operazioni recenti: P/L di seduta non ricostruibile',
      ]
        .filter(Boolean)
        .join(' · ')
    : busy
      ? 'Verifica delle quotazioni…'
      : 'Prezzi locali · ' + dateLabel(book.quoteDate ?? book.asOf)
  return {
    marked,
    active,
    live,
    recover: (quote: Quote) => {
      if (active)
        recover((prev) => [
          ...prev.filter((entry) => entry.feed === active && entry.quote.code !== quote.code),
          { feed: active, quote, at: Date.now() },
        ])
    },
    mapping,
    changed,
    label,
    quotes,
    missing,
    message,
    busy,
    configure,
    blocked,
    onConflict,
    refresh: () => retry((n) => n + 1),
  }
}
export type Quotes = ReturnType<typeof useQuotes>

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
      const q = await marketData<Quote>({ action: 'probeEuler', code })
      if (q.code !== code || !matchesPosition(q, s))
        throw Error('Identità non verificata. Controlla il codice e l’ISIN.')
      if (!quoteDate(q, Date.now()) || quoteDate(q, Date.now()) < priceFloor(book, s))
        throw Error('Chiusura datata: non applicata.')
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
  const [allowLocal, mix] = useState(feed.active?.allowLocal ?? false)
  const [included, select] = useState(() => {
    if (feed.active) return new Set(Object.keys(feed.active.mapping))
    const supported = Object.keys(draft).filter((id) => draft[id])
    return new Set(supported.length <= 15 ? supported : [])
  })
  const selection = allowLocal
    ? Object.fromEntries(Object.entries(draft).filter(([id]) => included.has(id)))
    : draft
  const conflicts = Object.values(selection).filter((code) => feed.blocked.includes(code))
  const ready = validMapping(book, selection, allowLocal)
  const items = book.stocks
    .filter((s) => Object.hasOwn(selection, stockKey(s)))
    .map((s) => ({
      code: selection[stockKey(s)],
      name: s.name,
      currency: s.currency,
      isin: s.isin,
    }))
  return (
    <section className="panel pad market-feed">
      <div className="panel-title">
        <h2>
          <Radio size={18} />
          Flusso quotazioni
        </h2>
        <small>{feed.active ? 'Attivo' : feed.changed ? 'Sospeso' : 'Non attivo'}</small>
      </div>
      {enabled && !book.demo && (
        <div className="live-deck">
          <div className="statusrow">
            <b>Tempo reale · EODHD</b>
            <button
              className={live.running ? 'secondary' : 'primary'}
              type="button"
              disabled={!feed.active}
              onClick={live.toggle}
            >
              <Radio size={16} />
              {live.running ? 'Ferma diretta' : 'Avvia tempo reale'}
            </button>
          </div>
          <p>
            {!feed.active && 'Prima conferma e attiva le quotazioni qui sotto. '}Solo i ticker autorizzati, in
            questa scheda visibile. Richiede il piano WebSocket. Scambi Cboe Europe e EDGX USA, non il listino
            ufficiale né un prezzo eseguibile. Dopo 60 secondi senza scambi recenti torna il dato di riserva.
            Fuori seduta: sola lettura.
          </p>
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
                      <div key={code} data-print={!!tick}>
                        <b>{code}</b>
                        {tick ? (
                          <>
                            <strong>
                              {fmt(tick.price, 3)} {regionOf(code) === 'eu' ? 'EUR' : 'USD'}
                            </strong>
                            <small>
                              {tick.session === 'open' ? 'Diretta' : 'Fuori seduta'} · {clock(tick.timestamp)}{' '}
                              Roma
                            </small>
                          </>
                        ) : (
                          <small>Nessuno scambio recente</small>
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
        Conferma codice, mercato e valuta prima di attivare. Ogni 15 minuti con l’app visibile inviamo a EODHD
        solo i ticker selezionati, fino a 15. Se il prezzo differito manca o è scaduto, cerchiamo la chiusura
        non rettificata sullo stesso listino. Cambio invariato.
      </p>
      {items.some(({ code }) => code?.endsWith('.MI')) && (
        <p>
          Milano · prima cerchiamo l’ultimo scambio in euro nel file pubblico differito di Euronext (ritardo
          di almeno 15 minuti), poi su EODHD. Non è una chiusura ufficiale. Nessun dato del portafoglio viene
          inviato a Euronext.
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
          Consenti un totale misto: scegli da 1 a 15 titoli. Gli altri e quelli senza prezzo valido restano
          locali. Senza questa scelta basta una quotazione mancante per usare solo prezzi locali.
        </label>
      )}
      {allowLocal && (
        <p role="status">
          Selezionati: {items.length} / 15 · Solo locali: {book.stocks.length - items.length}. Verifica e
          aggiornamento inviano solo i codici selezionati.
        </p>
      )}
      {!book.demo && enabled && !feed.active && allowLocal && book.stocks.length > 15 && (
        <button
          type="button"
          className="secondary"
          onClick={() => {
            select(
              new Set(
                analyze(book)
                  .rows.filter((row) => draft[row.id] && listingVenue(row))
                  .slice(0, 15)
                  .map((row) => row.id),
              ),
            )
            check(false)
          }}
        >
          Preseleziona fino a 15 titoli per peso
        </button>
      )}
      {!book.demo && enabled && (
        <CoveragePanel
          key={JSON.stringify(items)}
          items={items}
          disabled={!ready || feed.busy}
          onConflict={feed.onConflict}
        />
      )}
      {book.demo && (
        <p>
          Importa le tue posizioni da Dati per attivare il flusso. La demo non usa il tuo abbonamento per
          aggiornare le posizioni.
        </p>
      )}
      {feed.active && eulerpool && (
        <p>
          Prezzo mancante? «Recupera con Eulerpool» invia il singolo codice (fino a una richiesta a consumo) e
          usa la chiusura rettificata per frazionamenti per 30 minuti, senza salvarla.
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
              const date = quote && quoteDate(quote, Date.now())
              const mismatch = quote && !matchesPosition(quote, s)
              const usable = !mismatch && date && date >= priceFloor(book, s)
              return (
                <tr key={id}>
                  <td>
                    {allowLocal ? (
                      <label className="check feed-choice">
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={!supported || !!feed.active || (!selected && included.size >= 15)}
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
                              : quote?.source === 'Cboe'
                                ? 'Cboe · diretta'
                                : quote?.source === 'Eulerpool'
                                  ? 'Eulerpool · chiusura'
                                  : quote?.source === 'Euronext'
                                    ? `Euronext · differito · ${quote.segment}`
                                    : quote?.closeDate
                                      ? 'EODHD · chiusura'
                                      : 'EODHD · differito'}
                    </small>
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
          Seleziona da 1 a 15 codici distinti, coerenti con listino e valuta. Per escludere posizioni o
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
            {feed.label}. Le posizioni originali e lo storico restano invariati. Se mancano prezzi validi
            {feed.active.allowLocal
              ? ' si mantengono quelli locali per i soli titoli scoperti.'
              : ' si usano i prezzi locali per tutto il portafoglio.'}{' '}
            Con chiusure, prezzi misti o sedute diverse non sommiamo le variazioni giornaliere.
          </p>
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
                disabled={!ready || !!conflicts.length}
                checked={confirm}
                onChange={(e) => check(e.target.checked)}
              />
              Ho verificato le corrispondenze, incluse le valute di negoziazione e gli eventuali ADR.
              Autorizzo l’invio dei ticker.
            </label>
            <button
              className="primary"
              disabled={!ready || !confirm || conflicts.length > 0}
              onClick={() => {
                check(false)
                feed.configure(selection, allowLocal)
              }}
            >
              Attiva aggiornamento automatico
            </button>
          </>
        )
      )}
    </section>
  )
}
