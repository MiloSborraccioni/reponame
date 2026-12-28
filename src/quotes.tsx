import { useEffect, useState } from 'react'
import { Radio, RefreshCw } from 'lucide-react'
import { dateLabel, fmt, stockKey, type Book } from './book'
import {
  feedMapping,
  listing,
  markedBook,
  matchesPosition,
  priceFloor,
  quoteDate,
  validMapping,
  type Quote,
  type QuoteMap,
} from './market'
import { CoveragePanel } from './coveragePanel'
import { marketData } from './marketData'

const identity = (b: Book, legacy = false) =>
  JSON.stringify(
    b.stocks.map((s) => [stockKey(s), s.currency, s.name, ...(!legacy && s.isin ? [s.isin] : [])]).sort(),
  )
const sessionKey = 'meridian.feed.v1'
type Feed = { id: string; mapping: QuoteMap; allowLocal?: boolean }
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
  const [feed, setFeed] = useState(savedFeed)
  const [batch, setBatch] = useState<{ feed: Feed; quotes: Quote[]; at: number }>()
  const [message, setMessage] = useState('')
  const [nonce, retry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [timestamp, setTime] = useState(Date.now)
  const [blocked, setBlocked] = useState<string[]>([])
  const saved =
    !book.demo &&
    feed &&
    (feed.id === identity(book) || feed.id === identity(book, true)) &&
    feed.mapping &&
    validMapping(book, feed.mapping)
      ? feed
      : null
  const mapping = feedMapping(book, saved?.mapping)
  // A previous consent only applies to the codes that were actually displayed.
  const changed =
    !!saved &&
    (saved.id !== identity(book) || Object.keys(mapping).some((key) => mapping[key] !== saved.mapping[key]))
  const active = enabled && !changed ? saved : null
  function onConflict(codes: string[]) {
    setBlocked((prev) => [...new Set([...prev, ...codes])])
    // The user may have activated the feed while the checks were still running.
    configure()
  }
  function configure(mapping?: QuoteMap, allowLocal = false) {
    const config = mapping ? { id: identity(book), mapping, allowLocal } : null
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
    setFeed(config)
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
      checked = Date.now()
      loading = true
      setBusy(true)
      try {
        const quotes = await marketData<Quote[]>(
          { action: 'quotes', codes: Object.values(active.mapping) },
          controller.signal,
        )
        if (!controller.signal.aborted) {
          setBatch({ feed: active, at: Date.now(), quotes })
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
  const quotes = active && batch?.feed === active && timestamp - batch.at < 1800000 ? batch.quotes : []
  const marked = active ? markedBook(book, active.mapping, quotes, timestamp, active.allowLocal) : null
  const used = quotes.filter((q) => !marked?.local.includes(q.code))
  const closing = used.filter((q) => q.closeDate)
  const oldest = Math.min(...used.filter((q) => !q.closeDate).map((q) => q.timestamp))
  const sources = [...new Set(used.map((q) => q.source ?? 'EODHD'))].join(' + ')
  const label = marked
    ? [
        marked.local.length && `Totale misto · locali: ${marked.local.join(', ')}`,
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

export function FeedPanel({ book, feed, enabled }: { book: Book; feed: Quotes; enabled: boolean }) {
  const [draft, setDraft] = useState(() => feed.mapping)
  const [confirm, check] = useState(false)
  const [allowLocal, mix] = useState(feed.active?.allowLocal ?? false)
  const conflicts = Object.values(draft).filter((code) => feed.blocked.includes(code))
  const ready = validMapping(book, draft)
  const items = book.stocks.map((s) => ({
    code: draft[stockKey(s)],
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
        <small>{feed.active ? 'Attivo' : enabled ? 'Pronto' : 'Non configurato'}</small>
      </div>
      <p>
        Conferma codice, mercato e valuta prima di attivare. Ogni 15 minuti con l’app visibile inviamo a EODHD
        solo i ticker indicati, fino a 15. Se il prezzo differito manca o è scaduto, cerchiamo la chiusura non
        rettificata sullo stesso listino. Cambio invariato.
      </p>
      {items.some(({ code }) => code?.endsWith('.MI')) && (
        <p>
          Milano · prima cerchiamo l’ultimo scambio in euro nel file pubblico differito di Euronext (ritardo
          di almeno 15 minuti), poi su EODHD. Non è una chiusura ufficiale. Nessun dato del portafoglio viene
          inviato a Euronext.
        </p>
      )}
      {feed.changed && (
        <p className="amber">
          Automazione sospesa: sono cambiati alcuni codici. Controlla la proposta prima di riattivare.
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
              const quote = feed.quotes.find((q) => q.code === code)
              const date = quote && quoteDate(quote, Date.now())
              const mismatch = quote && !matchesPosition(quote, s)
              const usable = !mismatch && date && date >= priceFloor(book, s)
              return (
                <tr key={id}>
                  <td>
                    {id}
                    <small>
                      {s.name} · {s.currency}
                    </small>
                  </td>
                  <td>
                    <input
                      aria-label={'Codice ' + id}
                      value={code ?? ''}
                      maxLength={22}
                      disabled={!!feed.active}
                      onChange={(e) => {
                        setDraft({ ...draft, [id]: e.target.value.trim().toUpperCase() })
                        check(false)
                      }}
                    />
                    {listing(s) !== listing(s, s.symbol) && <small>Codice listino: {listing(s)}</small>}
                  </td>
                  <td>{fmt(s.price)}</td>
                  <td>
                    {quote && usable ? fmt(quote.price) : '—'}
                    <small>
                      {!feed.active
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
          Verifica i codici: listino coerente con la posizione, nessun duplicato, da 1 a 15 titoli. Per un
          listino non supportato mantieni il prezzo manuale.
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
              <input type="checkbox" checked={allowLocal} onChange={(e) => mix(e.target.checked)} />
              Consenti un totale misto: usa i prezzi locali solo per i titoli scoperti. Senza questa scelta
              basta una quotazione mancante per mantenere tutto il portafoglio ai prezzi locali.
            </label>
            <label className="check">
              <input type="checkbox" checked={confirm} onChange={(e) => check(e.target.checked)} />
              Ho verificato le corrispondenze, incluse le valute di negoziazione e gli eventuali ADR.
              Autorizzo l’invio dei ticker.
            </label>
            <button
              className="primary"
              disabled={!ready || !confirm || conflicts.length > 0}
              onClick={() => feed.configure(draft, allowLocal)}
            >
              Attiva aggiornamento automatico
            </button>
          </>
        )
      )}
    </section>
  )
}
