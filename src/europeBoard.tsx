import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, Landmark } from 'lucide-react'
import { dateLabel, fmt, pct, tone } from './book'
import { exchanges, marketMic, type Exchange, type EuropeanBoard, type EuropeanRow } from './europe'
import {
  catalogGaps,
  combineBoards,
  coverage,
  comparison,
  hasCloses,
  hasVenueFile,
  missingCsv,
  recoveredRow,
} from './europeCoverage'
import { EuropeResearch } from './europeResearch'
import { MilanReferenceUpload } from './milanReferenceUpload'
import { saveFile } from './forms'
import { sessionDates, type Reference } from './session'
import { marketData } from './marketData'
import { validCode } from './market'
import { onEuronext } from './official'
import './europeBoard.css'

const number = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 6 })
const time = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', timeStyle: 'medium' })
const size = 20
function exportGaps(board: EuropeanBoard) {
  saveFile(`Meridian-${marketMic[board.exchange]}-${board.requested}.csv`, missingCsv(board))
}
type Loaded = { data: EuropeanBoard; free: boolean; daily?: EuropeanBoard; venue?: EuropeanBoard }
type Catalog = { exchange: Exchange; rows: Pick<EuropeanRow, 'code' | 'name' | 'isin' | 'currency'>[] }
type Props = {
  active: boolean
  enabled: boolean
  eulerpool?: boolean
  six?: boolean
  radar?: (code: string) => void
}

export function EuropeBoard({ active, enabled, eulerpool, six, radar }: Props) {
  const [exchange, select] = useState<Exchange>('MI')
  const [results, setResults] = useState<Partial<Record<Exchange, Loaded>>>({})
  const [catalog, setCatalog] = useState<Catalog>()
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
  const stats = board && coverage(board)
  const gaps = board && catalogGaps(board)
  const showFile = hasVenueFile(exchange)
  const sameDates =
    loaded?.daily &&
    loaded.venue &&
    loaded.daily.date === loaded.venue.date &&
    loaded.daily.prior === loaded.venue.prior &&
    loaded.daily.date === loaded.daily.requested
  const alternate = loaded && !sameDates && (free ? loaded.daily : loaded.venue)
  async function lookup() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    wait('Anagrafica EODHD')
    warn('')
    try {
      const result = await marketData<Catalog>({ action: 'europeCatalog', exchange }, controller.signal)
      if (result.exchange !== exchange || !Array.isArray(result.rows)) throw Error('Anagrafica non valida.')
      setCatalog(result)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      pending.current = null
      wait('')
    }
  }
  function switchTo(next: Exchange) {
    select(next)
    page(0)
    filter('')
    warn('')
    sort('name')
  }
  function apply(data: EuropeanBoard) {
    if (!loaded) return
    setResults((old) => (old[exchange] === loaded ? { ...old, [exchange]: { ...loaded, data } } : old))
    page(0)
  }
  async function recover(row: EuropeanRow, provider: 'Eulerpool' | 'SIX') {
    if (!board || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    wait(`${row.code} · ${provider}`)
    warn('')
    try {
      const results = await marketData<{ code: string; isin?: string; bars?: Reference[]; issue?: string }[]>(
        {
          action: provider === 'Eulerpool' ? 'eulerSessionGroup' : 'sixSessionGroup',
          codes: [row.code],
          trade: false,
        },
        controller.signal,
      )
      const result = results.length === 1 && results[0]
      const updated = result && recoveredRow(board, row, provider, result, Date.now())
      if (!updated)
        throw Error((result && result.issue) || 'Due chiusure definitive per lo stesso ISIN non confermate.')
      apply({ ...board, rows: board.rows.map((r) => (r === row ? updated : r)) })
    } catch (e) {
      warn(`${row.code} · ${provider}: ${(e as Error).message}`)
    } finally {
      pending.current = null
      wait('')
    }
  }
  async function load(trades: boolean) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    wait(trades ? 'File di borsa' : 'EODHD')
    warn('')
    try {
      async function read(action: 'tradeBoard' | 'europeBoard') {
        const data = await marketData<EuropeanBoard>({ action, exchange }, controller.signal)
        if (data.exchange !== exchange || !Array.isArray(data.rows))
          throw Error('Risposta del listino non valida.')
        return data
      }
      const daily = trades ? loaded?.daily : await read('europeBoard')
      let venue = loaded?.venue
      if (trades) venue = await read('tradeBoard')
      else if (
        showFile &&
        daily &&
        daily.date === daily.requested &&
        !daily.limited &&
        !sessionDates('.' + exchange, Date.now()).live
      ) {
        wait('Confronto con la borsa')
        venue = await read('tradeBoard').catch(() => {
          warn('File di borsa non disponibile. Mostro il solo catalogo EODHD.')
          return undefined
        })
      }
      let data = trades ? venue! : daily!
      if (daily && venue) {
        const combined = combineBoards(daily, venue)
        if (combined !== daily) data = combined
      }
      setResults((old) => ({ ...old, [exchange]: { data, free: data === venue, daily, venue } }))
      page(0)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      pending.current = null
      wait('')
    }
  }
  const rows = board?.rows ?? []
  const paired = rows.filter((r) => comparison(r).change !== null).length
  const query = search.trim().toLowerCase()
  const standalone = !board && catalog?.exchange === exchange
  const matches = standalone
    ? catalog.rows.filter((r) => `${r.code} ${r.name} ${r.isin}`.toLowerCase().includes(query))
    : []
  const filtered = rows
    .filter(
      (r) =>
        (order !== 'missing' || comparison(r).change === null) &&
        (order !== 'gaps' || board?.date !== board?.requested || !hasCloses(r)) &&
        (order !== 'identity' || !r.isin || !r.currency || r.conflict) &&
        (order !== 'local' || r.localOnly) &&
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
          <select disabled={!!busy} value={exchange} onChange={(e) => switchTo(e.target.value as Exchange)}>
            {Object.entries(exchanges).map(([id, name]) => (
              <option key={id} value={id}>
                {name} · {id}
              </option>
            ))}
          </select>
        </label>
        {showFile && (
          <button className="primary" disabled={!!busy} onClick={() => load(true)}>
            {onEuronext(exchange) ? 'Scambi gratuiti' : 'File Deutsche Börse'}
          </button>
        )}
        {enabled && exchange !== 'MI' && (
          <>
            {!board && !standalone && (
              <button className="secondary" disabled={!!busy} onClick={lookup}>
                Solo catalogo · 1 credito
              </button>
            )}
            <button className="secondary" disabled={!!busy} onClick={() => load(false)}>
              Chiusure · fino a 206 crediti
            </button>
          </>
        )}
      </div>
      <small>
        {onEuronext(exchange) &&
          'Euronext: ultimi scambi in EUR del catalogo locale, differiti di almeno 15 minuti. '}
        {showFile && !onEuronext(exchange) && 'Deutsche Börse: campione differito, non l’intera seduta. '}
        {exchange === 'MI'
          ? 'Milano e GEM assenti dal catalogo EODHD. Gli scambi non sono chiusure.'
          : enabled
            ? 'EODHD: due sedute concluse, prezzi non rettificati. '
            : 'Per le chiusure configura EODHD in Fonti. '}
      </small>
      {Object.keys(results).length > 1 && (
        <div className="euro-switch" role="group" aria-label="Piazze già consultate">
          {Object.values(results).map(({ data }) => {
            const c = coverage(data)
            return (
              <button
                key={data.exchange}
                disabled={!!busy}
                aria-pressed={exchange === data.exchange}
                onClick={() => switchTo(data.exchange)}
              >
                {exchanges[data.exchange]}{' '}
                <small>
                  {fmt(c.pairs, 0)}/{fmt(c.total, 0)} coppie
                </small>
              </button>
            )
          })}
        </div>
      )}
      {busy && (
        <p role="status">
          Verifica di {exchanges[exchange]} · {busy}…
        </p>
      )}
      {error && (
        <p className="amber" role="alert">
          {error}
        </p>
      )}
      {standalone && (
        <>
          <div className="euro-actions">
            <label>
              Cerca per lo storico o i bilanci
              <input
                type="search"
                value={search}
                placeholder="Titolo, ticker o ISIN"
                onChange={(e) => filter(e.target.value)}
              />
            </label>
          </div>
          <small>
            {fmt(matches.length, 0)} risultati · prezzi di listino non richiesti.{' '}
            {matches.length > size && `Mostro i primi ${size}. Restringi la ricerca.`}
          </small>
          {matches.slice(0, size).map((row) => (
            <details key={row.code}>
              <summary>
                <span>
                  {row.code}
                  <small>{row.name}</small>
                </span>
                <span>{row.isin || 'ISIN assente'}</span>
                <b>{row.currency || '—'}</b>
              </summary>
              <EuropeResearch exchange={exchange} row={row} />
            </details>
          ))}
        </>
      )}
      {board && stats && (
        <>
          {alternate && (
            <button
              className="text-button"
              disabled={!!busy}
              onClick={() => {
                setResults((old) => ({ ...old, [exchange]: { ...loaded, data: alternate, free: !free } }))
                page(0)
                warn('')
              }}
            >
              Vedi {free ? 'chiusure' : 'file di borsa'} del {dateLabel(alternate.date)} già in memoria
            </button>
          )}
          <div className="euro-coverage">
            <strong>
              {fmt(free ? stats.trades : stats.closes, 0)}/{fmt(rows.length, 0)}{' '}
              {free ? 'scambi' : 'chiusure'}
            </strong>
            <span>{fmt(paired, 0)} confronti</span>
            <meter
              min={0}
              max={rows.length || 1}
              value={free ? stats.trades : stats.closes}
              aria-label={free ? 'Titoli con scambi' : 'Titoli con chiusura'}
            />
            <small>
              {marketMic[exchange]} · {!free && 'EODHD · '}
              {loaded.venue &&
                (free || loaded.daily !== board) &&
                (onEuronext(exchange) ? '© Euronext N.V. · ' : 'Deutsche Börse · ')}
              {dateLabel(board.date)}
              {board.prior && ` rispetto al ${dateLabel(board.prior)}`}
            </small>
            <div className="euro-metrics">
              <span>
                Due chiusure<b>{fmt(stats.pairs, 0)}</b>
              </span>
              <span>
                ISIN e unità<b>{fmt(stats.identified, 0)}</b>
              </span>
              <span>
                OHLCV completi<b>{fmt(stats.ohlcv, 0)}</b>
              </span>
            </div>
            {showFile && (
              <small>
                {fmt(stats.trades, 0)} scambi osservati
                {!onEuronext(exchange) &&
                  ` · ${fmt(stats.books, 0)} book · ${fmt(stats.auctions, 0)} coppie d’asta`}
                . Esclusi dal conteggio delle chiusure.
              </small>
            )}
            {!!board.catalog?.length && (
              <small>
                {fmt(gaps!.length, 0)} ISIN su {fmt(board.catalog.length, 0)} del catalogo locale non
                riscontrati {free ? 'nel file di ricerca' : 'nel catalogo EODHD'}. Il catalogo locale non è il
                listino ufficiale.
              </small>
            )}
          </div>
          <div className="euro-actions">
            <button
              className="secondary"
              onClick={() => {
                sort('gaps')
                filter('')
                page(0)
              }}
            >
              Senza due chiusure · {fmt(stats.total - stats.pairs, 0)}
            </button>
            <button className="text-button" onClick={() => exportGaps(board)}>
              Esporta lacune CSV
            </button>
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
          {exchange === 'MI' && (
            <div className="euro-import">
              <MilanReferenceUpload board={board} apply={apply} />
            </div>
          )}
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
                <option value="gaps">Due chiusure mancanti o incomplete</option>
                <option value="identity">Identità da verificare</option>
                <option value="local">Solo catalogo locale</option>
              </select>
            </label>
          </div>
          <small>
            Orari di Roma · variazioni fra prezzi della stessa fonte, in unità originali. Verifica eventuali
            frazionamenti. Nessuna rivalutazione del portafoglio.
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
            const { last, previous, change, source } = comparison(row)
            const local = !row.conflict && !!row.isin && row.currency === 'EUR' && validCode(row.code)
            const canRecover =
              local &&
              (six || eulerpool) &&
              !hasCloses(row) &&
              board.date === board.requested &&
              !sessionDates(row.code, Date.now()).live
            return (
              <details key={`${row.code}:${row.isin}:${board.date}`}>
                <summary>
                  <span>
                    {row.code}
                    <small>{row.name}</small>
                  </span>
                  <span>
                    {last === null ? '—' : number.format(last)}
                    <small>
                      {source} · {row.currency || 'Unità assente'}
                    </small>
                  </span>
                  <b className={tone(change ?? 0)}>{change === null ? '—' : pct(change)}</b>
                </summary>
                <small>
                  {row.isin || 'ISIN assente'} {row.segment && `· ${row.segment}`} · Precedente:{' '}
                  {previous === null ? '—' : number.format(previous)}
                  {source === 'Scambio' && row.priorTrade && ` alle ${time.format(row.priorTrade.timestamp)}`}
                </small>
                {row.conflict && <small className="amber">ISIN o valuta in conflitto. Prezzi esclusi.</small>}
                {row.localOnly && <small>Codice presente solo nel catalogo locale.</small>}
                {row.trade && (
                  <small>
                    Scambio osservato · {number.format(row.trade.price)} alle{' '}
                    {time.format(row.trade.timestamp)}
                  </small>
                )}
                {row.book && (
                  <small>
                    Denaro {number.format(row.book.bid)} · lettera {number.format(row.book.ask)} alle{' '}
                    {time.format(row.book.timestamp)} · non è uno scambio
                  </small>
                )}
                {!free && !row.conflict && !row.reference && !row.localOnly && (
                  <small>
                    {['Apertura', 'Max', 'Min', 'Volume']
                      .map((label, i) => {
                        const n = [row.open, row.high, row.low, row.volume][i]
                        return `${label} ${n === null ? '—' : number.format(n)}`
                      })
                      .join(' · ')}
                  </small>
                )}
                {canRecover && (
                  <div className="euro-actions">
                    {eulerpool && (
                      <button
                        disabled={!!busy}
                        className="secondary"
                        onClick={() => recover(row, 'Eulerpool')}
                      >
                        Cerca chiusure · Eulerpool
                      </button>
                    )}
                    {six && (
                      <button disabled={!!busy} className="secondary" onClick={() => recover(row, 'SIX')}>
                        Cerca chiusure · SIX
                      </button>
                    )}
                    <small>Una richiesta di serie a consumo.</small>
                  </div>
                )}
                {enabled && exchange !== 'MI' && !free && !!row.isin && !row.conflict && !row.localOnly && (
                  <EuropeResearch exchange={exchange} row={row} />
                )}
                {radar && local && (
                  <button className="text-button" onClick={() => radar(row.code)}>
                    Storico e bilanci in Radar <ArrowUpRight size={14} />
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
