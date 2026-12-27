import { useEffect, useState } from 'react'
import { Radio, RefreshCw } from 'lucide-react'
import { dateLabel, fmt, stockKey, type Book } from './book'
import { listing, markedBook, type Quote, type QuoteMap } from './market'

export async function marketData<T>(query: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/market', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
    signal,
  })
  if (!response.headers.get('Content-Type')?.includes('application/json'))
    throw Error('Riapri Meridian online e verifica l’accesso.')
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Dati non disponibili.')
  return data
}

const codesFor = (b: Book): QuoteMap => Object.fromEntries(b.stocks.map((s) => [stockKey(s), listing(s)]))
const identity = (b: Book) => JSON.stringify(b.stocks.map((s) => [stockKey(s), s.currency, s.name]).sort())
const sessionKey = 'meridian.feed.v1'
type Feed = { id: string; mapping: QuoteMap }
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
  const active = enabled && !book.demo && feed?.id === identity(book) ? feed : null
  function configure(mapping?: QuoteMap) {
    const config = mapping ? { id: identity(book), mapping } : null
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
  const marked = active ? markedBook(book, active.mapping, quotes, timestamp) : null
  const dates = quotes.map((q) => q.timestamp)
  const oldest = Math.min(...dates)
  const label = marked
    ? `EODHD · differiti · da ${clock(oldest)} (Roma)`
    : busy
      ? 'Verifica delle quotazioni…'
      : 'Prezzi locali · ' + dateLabel(book.quoteDate ?? book.asOf)
  return { marked, active, label, quotes, message, busy, configure, refresh: () => retry((n) => n + 1) }
}
export type Quotes = ReturnType<typeof useQuotes>

export function FeedPanel({ book, feed, enabled }: { book: Book; feed: Quotes; enabled: boolean }) {
  const [draft, setDraft] = useState(() => feed.active?.mapping ?? codesFor(book))
  const [confirm, check] = useState(false)
  const ready =
    book.stocks.length > 0 &&
    book.stocks.length <= 15 &&
    book.stocks.every((s) => {
      const code = draft[stockKey(s)]
      return !!code && listing(s, code.split('.')[0]) === code
    }) &&
    new Set(Object.values(draft)).size === book.stocks.length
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
        solo i ticker indicati, fino a 15. Prezzi differiti, cambio del portafoglio invariato.
      </p>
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
              <th>Codice EODHD</th>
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
                  </td>
                  <td>{fmt(s.price)}</td>
                  <td>{quote ? fmt(quote.price) : '—'}</td>
                  <td>{quote ? clock(quote.timestamp) : '—'}</td>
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
      {feed.active ? (
        <>
          <p>
            {feed.label}. Le posizioni originali e lo storico restano invariati. Se manca un prezzo, è
            anteriore alla rilevazione o supera cinque giorni, l’intero portafoglio torna ai prezzi locali.
            Con sedute diverse non sommiamo le variazioni giornaliere.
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
              <input type="checkbox" checked={confirm} onChange={(e) => check(e.target.checked)} />
              Ho verificato le corrispondenze, incluse le valute di negoziazione e gli eventuali ADR.
              Autorizzo l’invio dei ticker.
            </label>
            <button className="primary" disabled={!ready || !confirm} onClick={() => feed.configure(draft)}>
              Attiva aggiornamento automatico
            </button>
          </>
        )
      )}
    </section>
  )
}
