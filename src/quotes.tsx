import { useEffect, useMemo, useState } from 'react'
import { Radio, RefreshCw } from 'lucide-react'
import { dateLabel, fmt, stockKey, type Book } from './book'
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

const sessionKey = 'meridian.feed.v1'
function savedFeed() {
  try {
    return JSON.parse(localStorage.getItem(sessionKey) ?? 'null') as Feed | null
  } catch {
    return null
  }
}
const clock = (value: number) =>
  new Date(value).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' })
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
          setBatch(undefined)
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
  const quotes =
    active && batch && timestamp - batch.at < 1800000 ? batch.quotes.filter((q) => codes.has(q.code)) : []
  const marked = active ? markedBook(book, active.mapping, quotes, timestamp, active.allowLocal) : null
  const used = quotes.filter((q) => !marked?.local.includes(q.code))
  const closing = used.filter((q) => q.closeDate)
  const oldest = Math.min(...used.filter((q) => !q.closeDate).map((q) => q.timestamp))
  const sources = [...new Set(used.map((q) => q.source ?? 'EODHD'))].join(' + ')
  const label = marked
    ? [
        marked.local.length &&
          `Totale misto · locali: ${marked.local.length > 15 ? marked.local.length : marked.local.join(', ')}`,
        sources,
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
    mapping,
    changed,
    label,
    quotes,
    message,
    busy,
    configure,
    blocked,
    onConflict,
    refresh: () => retry((n) => n + 1),
  }
}
export type Quotes = ReturnType<typeof useQuotes>

type FeedProps = { book: Book; feed: Quotes; enabled: boolean }

export function FeedPanel(props: FeedProps) {
  return <FeedEditor key={feedIdentity(props.book.stocks)} {...props} />
}

function FeedEditor({ book, feed, enabled }: FeedProps) {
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
      <div className="table-wrap">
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
                  <td>{fmt(s.price)}</td>
                  <td>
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
                              : quote?.source === 'Euronext'
                                ? `Euronext · ${quote.segment}`
                                : quote?.closeDate
                                  ? 'Chiusura'
                                  : 'Differito'}
                    </small>
                  </td>
                  <td>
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
