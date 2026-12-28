import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, Landmark } from 'lucide-react'
import { dateLabel, fmt, pct, tone } from './book'
import { exchanges, type Exchange, type EuropeanBoard, type EuropeanRow } from './europe'
import { marketData } from './marketData'
import { validCode } from './market'
import { onEuronext } from './official'
import './europeBoard.css'

const number = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 6 })
const time = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', timeStyle: 'medium' })
const size = 20
function comparison(row: EuropeanRow) {
  const last = row.trade?.price ?? row.close
  const previous = row.priorTrade?.price ?? row.previous
  const change = last && previous ? (last / previous - 1) * 100 : null
  return { last, previous, change }
}
type Loaded = { data: EuropeanBoard; free: boolean }
type Props = { active: boolean; enabled: boolean; radar?: (code: string) => void }

export function EuropeBoard({ active, enabled, radar }: Props) {
  const [exchange, select] = useState<Exchange>('MI')
  const [results, setResults] = useState<Partial<Record<Exchange, Loaded>>>({})
  const [busy, wait] = useState('')
  const [error, warn] = useState('')
  const [search, filter] = useState('')
  const [order, sort] = useState('name')
  const [offset, page] = useState(0)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  if (!active) return null
  const loaded = results[exchange]
  const board = loaded?.data
  const free = loaded?.free
  async function load(trades: boolean) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    wait(trades ? 'Euronext' : 'EODHD')
    warn('')
    try {
      const data = await marketData<EuropeanBoard>(
        { action: trades ? 'tradeBoard' : 'europeBoard', exchange },
        controller.signal,
      )
      if (data.exchange !== exchange || !Array.isArray(data.rows))
        throw Error('Risposta del listino non valida.')
      setResults((old) => ({ ...old, [exchange]: { data, free: trades } }))
      page(0)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      pending.current = null
      wait('')
    }
  }
  const rows = board?.rows ?? []
  const priced = rows.filter((r) => comparison(r).last !== null).length
  const paired = rows.filter((r) => comparison(r).change !== null).length
  const query = search.trim().toLowerCase()
  const filtered = rows
    .filter(
      (r) =>
        (order !== 'missing' || comparison(r).change === null) &&
        (!query || `${r.code} ${r.name} ${r.isin}`.toLowerCase().includes(query)),
    )
    .sort((a, b) => {
      if (order === 'up' || order === 'down') {
        const left = comparison(a).change,
          right = comparison(b).change
        if (left === null || right === null) return Number(left === null) - Number(right === null)
        return order === 'up' ? right - left : left - right
      }
      return a.name.localeCompare(b.name, 'it')
    })
  return (
    <section className="panel pad euro-board" aria-label="Listini europei">
      <div className="panel-title">
        <h2>
          <Landmark size={18} /> Listini europei
        </h2>
        <small>
          {Object.keys(results).length}/{Object.keys(exchanges).length} mercati consultati
        </small>
      </div>
      <div className="euro-actions">
        <label>
          Piazza
          <select
            disabled={!!busy}
            value={exchange}
            onChange={(e) => {
              select(e.target.value as Exchange)
              page(0)
              filter('')
              warn('')
              sort('name')
            }}
          >
            {Object.entries(exchanges).map(([id, name]) => (
              <option key={id} value={id}>
                {name} · {id}
              </option>
            ))}
          </select>
        </label>
        {onEuronext(exchange) && (
          <button className="primary" disabled={!!busy} onClick={() => load(true)}>
            Scambi gratuiti
          </button>
        )}
        {enabled && (
          <button className="secondary" disabled={!!busy} onClick={() => load(false)}>
            Chiusure · fino a 201 crediti
          </button>
        )}
      </div>
      <small>
        {onEuronext(exchange) &&
          'Euronext: ultimi scambi in EUR del catalogo locale, differiti di almeno 15 minuti. '}
        {enabled
          ? 'EODHD: anagrafica azionaria e due giornate di prezzi non rettificati, su richiesta. '
          : 'Per le chiusure configura EODHD in Fonti. '}
        {exchange === 'MI' && 'La copertura EODHD per Milano e GEM non è garantita.'}
      </small>
      {busy && (
        <p role="status">
          Verifica di {exchanges[exchange]} · {busy}…
        </p>
      )}
      {error && (
        <p className="amber" role="alert">
          {error} {board && 'Restano visibili i dati precedenti.'}
        </p>
      )}
      {board && (
        <>
          <div className="euro-coverage">
            <strong>
              {fmt(priced, 0)}/{fmt(rows.length, 0)} {free ? 'scambi' : 'chiusure'}
            </strong>
            <span>{fmt(paired, 0)} confronti</span>
            <meter min={0} max={rows.length || 1} value={priced} aria-label="Titoli con prezzo" />
            <small>
              {free ? '© Euronext N.V. · scambi, non chiusure' : 'EODHD · chiusure'} · {dateLabel(board.date)}
              {board.prior && ` rispetto al ${dateLabel(board.prior)}`}
            </small>
          </div>
          {board.date !== board.requested && (
            <small className="amber">
              Data richiesta: {dateLabel(board.requested)}. Visualizzata la seduta restituita dalla fonte.
            </small>
          )}
          {board.issues.map((issue) => (
            <small key={issue} className="amber">
              {issue}
            </small>
          ))}
          <div className="euro-actions">
            <label>
              Cerca nel listino
              <input
                type="search"
                value={search}
                placeholder="Titolo, ticker o ISIN"
                onChange={(e) => {
                  filter(e.target.value)
                  page(0)
                }}
              />
            </label>
            <label>
              Vista
              <select
                value={order}
                onChange={(e) => {
                  sort(e.target.value)
                  page(0)
                }}
              >
                <option value="name">Tutti i titoli</option>
                <option value="up">Maggiori rialzi</option>
                <option value="down">Maggiori ribassi</option>
                <option value="missing">Confronto mancante</option>
              </select>
            </label>
          </div>
          <small>
            {free
              ? 'Orari di Roma · variazioni fra gli ultimi scambi delle due sedute.'
              : 'Unità della fonte, senza conversione. Verifica GBX/GBP a Londra e gli eventuali frazionamenti.'}{' '}
            Nessuna rivalutazione del portafoglio.
          </small>
          <div className="euro-nav">
            <button disabled={!offset} aria-label="Pagina precedente" onClick={() => page(offset - size)}>
              <ChevronLeft />
            </button>
            <small>
              {filtered.length
                ? `${offset + 1}–${Math.min(offset + size, filtered.length)} di ${fmt(filtered.length, 0)}`
                : 'Nessun risultato'}
            </small>
            <button
              disabled={offset + size >= filtered.length}
              aria-label="Pagina successiva"
              onClick={() => page(offset + size)}
            >
              <ChevronRight />
            </button>
          </div>
          {filtered.slice(offset, offset + size).map((row) => {
            const { last, previous, change } = comparison(row)
            return (
              <details key={row.code}>
                <summary>
                  <span>
                    {row.code}
                    <small>{row.name}</small>
                  </span>
                  <span>
                    {last === null ? '—' : number.format(last)}
                    <small>{row.currency || 'Unità assente'}</small>
                  </span>
                  <b className={tone(change ?? 0)}>{change === null ? '—' : pct(change)}</b>
                </summary>
                <small>
                  {row.isin || 'ISIN assente'} · Precedente:{' '}
                  {previous === null ? '—' : number.format(previous)}
                  {row.priorTrade && ` alle ${time.format(row.priorTrade.timestamp)}`}
                  {row.trade && ` · Ultimo scambio alle ${time.format(row.trade.timestamp)}`}
                </small>
                {!free && (
                  <small>
                    {['Apertura', 'Max', 'Min', 'Volume']
                      .map((label, i) => {
                        const n = [row.open, row.high, row.low, row.volume][i]
                        return `${label} ${n === null ? '—' : number.format(n)}`
                      })
                      .join(' · ')}
                  </small>
                )}
                {radar && row.currency === 'EUR' && validCode(row.code) && (
                  <button className="text-button" onClick={() => radar(row.code)}>
                    Storico e bilanci <ArrowUpRight size={14} />
                  </button>
                )}
              </details>
            )
          })}
        </>
      )}
    </section>
  )
}
