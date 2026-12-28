import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import type { Equity } from '../server/directory'
import { marketData } from './marketData'
import type { MilanBoard } from './milan'
import { localMatches } from './listingSearch'
import { Intraday } from './intraday'
import './milanBoard.css'

const pageSize = 20
const rome = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  dateStyle: 'short',
  timeStyle: 'short',
})
const euros = new Intl.NumberFormat('it-IT', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 6,
})

export function MilanList({
  active,
  children,
  inspect,
  trial,
}: {
  active: boolean
  children: ReactNode
  inspect: (item: Equity) => void
  trial: (code: string) => void
}) {
  const [board, setBoard] = useState<MilanBoard>()
  const [request, setRequest] = useState({ prices: false })
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState('name')
  const [page, setPage] = useState(0)
  const results = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setBusy(true)
    setError('')
    marketData<MilanBoard>({ action: 'milan', prices: request.prices }, signal)
      .then((data) => {
        if (signal.aborted) return
        if (!data.items.length) throw Error('Catalogo vuoto')
        setBoard(data)
      })
      .catch(() => {
        if (!signal.aborted)
          setError(
            request.prices
              ? 'Prezzi non aggiornati. Il listino resta consultabile.'
              : 'Catalogo di Milano non disponibile. Verifica la connessione e riprova.',
          )
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [request])

  // Keep the current search, page and prices when switching to the screener and back.
  if (!active) return null

  const items = board?.items ?? []
  const priced = items.filter((item) => item.quote).length
  const filtered = localMatches(
    [...items].sort((a, b) => a.name.localeCompare(b.name, 'it')),
    search,
  )
  if (order !== 'name') {
    filtered.sort((a, b) => {
      if (a.quote && !b.quote) return -1
      if (!a.quote && b.quote) return 1
      if (a.quote && b.quote && a.quote.price !== b.quote.price)
        return (a.quote.price - b.quote.price) * (order === 'low' ? 1 : -1)
      return 0
    })
  }
  const pages = Math.ceil(filtered.length / pageSize)
  const current = Math.max(0, Math.min(page, pages - 1))
  const start = current * pageSize
  function goTo(next: number) {
    setPage(next)
    results.current?.focus({ preventScroll: true })
    results.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <div className="milan-board">
      <div className="market-query">
        {children}
        <button className="primary" disabled={busy} onClick={() => setRequest({ prices: !!board })}>
          <Search aria-hidden />
          {busy && board ? 'Caricamento…' : error && !board ? 'Riprova' : 'Esplora'}
        </button>
      </div>
      <p>
        Esplora aggiunge i prezzi degli ultimi scambi disponibili su{' '}
        <a
          href="https://marketdata.euronext.com/data-reporting-service/trades-file"
          target="_blank"
          rel="noreferrer"
        >
          Euronext <ArrowUpRight size={13} aria-hidden />
        </a>
        . <b>Ritardo di almeno 15 minuti · ora di Roma.</b> Sono scambi storici, non prezzi correnti né
        chiusure ufficiali.
      </p>
      <div role="status">
        {busy && <p>{board ? 'Ricerca degli ultimi scambi…' : 'Caricamento del listino di Milano…'}</p>}
        {error && <p className="error">{error}</p>}
        {!busy && !error && board?.status === 'unavailable' && (
          <p>Prezzi Euronext non disponibili. Puoi consultare il listino e riprovare più tardi.</p>
        )}
        {!busy && !error && board?.status === 'empty' && (
          <p>Nessuno scambio disponibile per questi titoli nei dati Euronext consultati.</p>
        )}
        {board && (
          <small>
            {board.status === 'catalog'
              ? `${items.length} titoli in catalogo${request.prices ? '' : ' · prezzi non richiesti'}`
              : `${priced} su ${items.length} titoli con prezzo`}
            {board.checkedAt !== undefined && ` · Verifica dei file: ${rome.format(board.checkedAt)} Roma`}
          </small>
        )}
      </div>
      {board && (
        <>
          <div className="milan-filters">
            <label>
              Simbolo, nome, ISIN o settore
              <input
                type="search"
                placeholder="Es. Prysmian, PRY.MI"
                autoCapitalize="none"
                autoCorrect="off"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(0)
                }}
              />
            </label>
            <label>
              Ordina per
              <select
                value={order}
                onChange={(e) => {
                  setOrder(e.target.value)
                  setPage(0)
                }}
              >
                <option value="name">{search.trim() ? 'Pertinenza e nome' : 'Nome A–Z'}</option>
                <option value="low">Prezzo crescente</option>
                <option value="high">Prezzo decrescente</option>
              </select>
            </label>
          </div>
          <div className="milan-results" ref={results} tabIndex={-1} aria-live="polite">
            {filtered.length
              ? `${start + 1}–${Math.min(start + pageSize, filtered.length)} di ${filtered.length} titoli`
              : 'Nessun titolo trovato. Modifica la ricerca.'}
          </div>
          {filtered.length > 0 && (
            <ul aria-label="Titoli di Milano">
              {filtered.slice(start, start + pageSize).map(({ quote, ...item }) => (
                <li className="milan-trial" key={item.symbol}>
                  <button onClick={() => inspect(item)} aria-haspopup="dialog">
                    <span>
                      <b>{item.symbol}</b> <ArrowUpRight size={13} aria-hidden />
                      <strong>{item.name}</strong>
                      <small>{[item.isin, item.sector].filter(Boolean).join(' · ')}</small>
                    </span>
                    {quote ? (
                      <span className="milan-price">
                        <b>{euros.format(quote.price)}</b>
                        <small>Euronext · scambio differito</small>
                        <small>
                          {rome.format(quote.timestamp)} Roma{quote.segment && ` · ${quote.segment}`}
                        </small>
                      </span>
                    ) : board.status !== 'catalog' ? (
                      <small className="milan-price">Prezzo assente</small>
                    ) : null}
                  </button>
                  <button
                    className="text-button"
                    aria-label={`Prova ${item.symbol} con Eulerpool`}
                    onClick={() => {
                      trial(item.symbol)
                      window.scrollTo(0, 0)
                    }}
                  >
                    Eulerpool
                  </button>
                  <Intraday code={item.symbol} isin={item.isin} />
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="statusrow">
              <button
                className="secondary"
                aria-label="Pagina precedente"
                disabled={!current}
                onClick={() => goTo(current - 1)}
              >
                <ChevronLeft aria-hidden />
              </button>
              <small>
                Pagina {current + 1} di {pages}
              </small>
              <button
                className="secondary"
                aria-label="Pagina successiva"
                disabled={current + 1 === pages}
                onClick={() => goTo(current + 1)}
              >
                <ChevronRight aria-hidden />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
