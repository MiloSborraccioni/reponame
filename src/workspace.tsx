import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  ChartCandlestick,
  ChevronRight,
  Clock3,
  Database,
  FileCheck2,
  Fingerprint,
  Scale,
} from 'lucide-react'
import { dateLabel, fmt, today, type Analysis, type Book, type Position } from './book'
import { readiness } from './readiness'
import { priceSummary } from './portfolioPrices'
import { statementKey } from './statementHistory'
import { regularTime } from './marketHours'
import { validCode } from './market'
import { preferEuler } from './sourcePriority'
import type { useQuotes } from './quotes'

export function RomeClock() {
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const update = () => setTime(new Date())
    const timer = setInterval(update, 15000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return (
    <time className="rome-clock" dateTime={time.toISOString()}>
      <Clock3 size={15} />
      {time.toLocaleString('it-IT', {
        timeZone: 'Europe/Rome',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })}{' '}
      · Roma
    </time>
  )
}

type Props = {
  book: Book
  stats: Analysis
  feed: ReturnType<typeof useQuotes>
  go: (page: number, tab?: string) => void
  open: (s: Position) => void
  estimate: (s: Position) => void
  data: () => void
}

function QualityMap({ book, stats, feed, go, open, estimate }: Props) {
  const [id, pick] = useState('')
  const row = stats.rows.find((s) => s.id === id) ?? stats.rows[0]
  if (!row) return null
  const code = feed.mapping[row.id]
  const key = statementKey(row)
  const report = key && book.statementHistory?.[key]?.[0]
  const q = feed.coverage?.prices.get(code)
  const price = book.demo
    ? 'Simulazione'
    : row.marketMark?.lastTradeDate
      ? `Stima · ${row.marketMark.source} · ${dateLabel(row.marketMark.lastTradeDate)} · ${new Date(row.marketMark.timestamp).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })} Roma`
      : row.marketMark?.closeDate
        ? `${row.marketMark.source} · ${dateLabel(row.marketMark.closeDate)}`
        : !validCode(code)
          ? 'Sede o valuta non supportata'
          : feed.blocked.includes(code)
            ? 'Conflitto di identità'
            : feed.changed
              ? 'Riconferma le posizioni'
              : !feed.active?.mapping[row.id]
                ? 'Flusso non attivo sul titolo'
                : !regularTime(code, Date.now())
                  ? 'Fuori orario ordinario'
                  : !q
                    ? 'Nessuna quotazione idonea entro 15 minuti'
                    : row.currency === 'USD' && !feed.coverage?.fx
                      ? 'Cambio EUR/USD non idoneo'
                      : `${q.source ?? 'EODHD'} · ${new Date(q.timestamp).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })} Roma`
  return (
    <details className="fact-map">
      <summary>Verifica per posizione · {row.id}</summary>
      <select aria-label="Copertura per posizione" value={row.id} onChange={(e) => pick(e.target.value)}>
        {stats.rows.map((s) => (
          <option key={s.id} value={s.id}>
            {s.id} · {s.name}
          </option>
        ))}
      </select>
      <small>
        {row.isin || 'ISIN mancante'} · {code || 'Nessuna sede'} · {row.currency}
      </small>
      <div className="fact-tiles">
        <button onClick={() => go(7, 'Quotazioni')}>
          Prezzo e cambio<small>{price}</small>
        </button>
        <button onClick={() => open(row)}>
          Bilanci salvati
          <small>
            {!key
              ? 'Verifica ISIN e sede'
              : report
                ? `${report.source} · ${report.captured}${report.partial ? ' · parziale' : ''}`
                : `Da verificare · priorità ${preferEuler(key.split('|')[0]) ? 'Eulerpool' : 'EODHD'}`}
          </small>
        </button>
        <button onClick={() => estimate(row)}>
          Valutazione
          <small>
            {book.dcf?.[key]
              ? `DCF · ${book.dcf[key].date}`
              : book.models?.[row.id]
                ? `EPS · ${book.models[row.id].date}`
                : 'Nessun modello salvato'}
          </small>
        </button>
      </div>
      <small>
        Il codice del flusso può essere personalizzato. Le verifiche di bilancio richiedono l’identità del
        dossier. Seleziona una scheda per approfondire.
      </small>
    </details>
  )
}

export function DataHealth(props: Props) {
  const { book, stats, feed, go, open, estimate, data } = props
  const { identity, daily, theses, models, fxAge } = readiness(book, stats, today())
  const groups = [
    {
      title: 'Identità',
      icon: Fingerprint,
      coverage: identity,
      hint: 'ISIN valido nel dossier. Non certifica la corrispondenza del listino.',
    },
    {
      title: 'Contributi di seduta',
      icon: ChartCandlestick,
      coverage: daily,
      hint: 'P/L di seduta disponibile in euro. Il totale richiede tutti i contributi.',
    },
    {
      title: 'Tesi documentate',
      icon: FileCheck2,
      coverage: theses,
      hint: 'Idea, condizione di invalidazione e data di revisione presenti. Controlla le scadenze in Avvisi.',
    },
    {
      title: 'Valutazioni',
      icon: Scale,
      coverage: models,
      hint: 'Modelli calcolabili con data e fonte. Il prezzo e le ipotesi possono essere cambiati.',
    },
  ]
  const count = stats.rows.length
  const prices = priceSummary(stats.rows)
  return (
    <div>
      <QualityMap {...props} />
      <div className="health">
        <div className="health-source">
          <Database size={20} />
          <div>
            <b>
              {book.demo
                ? 'Simulazione'
                : prices.closed || prices.live || prices.estimated
                  ? prices.label
                  : 'Archivio locale'}
            </b>
            <small>
              {book.demo
                ? 'Dati illustrativi'
                : prices.closed || prices.live || prices.estimated
                  ? prices.detail
                  : book.fromPhoto && !book.quoteDate && !feed.marked
                    ? 'Foto · prezzi senza data'
                    : feed.label}
            </small>
            <small className={fxAge === null || fxAge > 5 ? 'amber' : ''}>
              EUR/USD {fmt(book.fx, 4)} · {dateLabel(book.fxDate)}
              {fxAge === null ? ' · verifica data' : fxAge > 5 ? ` · ${fxAge} giorni fa` : ''}
            </small>
          </div>
          <button className="text-button" onClick={data}>
            Dati <ChevronRight />
          </button>
        </div>
        {count ? (
          <>
            <p>Copertura per peso sui soli titoli aperti. Apri una voce per vedere cosa manca.</p>
            {groups.map(({ title, icon: Icon, coverage, hint }) => (
              <details key={title}>
                <summary>
                  <Icon size={18} />
                  <span>
                    {title}
                    <small>
                      {coverage.complete} di {count} titoli
                    </small>
                  </span>
                  <b>{fmt(coverage.weight, 1)}%</b>
                  <ChevronRight size={16} />
                  <i>
                    <i style={{ width: `${coverage.weight}%` }} />
                  </i>
                </summary>
                <p>{hint}</p>
                {coverage.missing.map((s) => (
                  <button
                    key={s.id}
                    onClick={() =>
                      coverage === models ? estimate(s) : coverage === daily ? go(7, 'Quotazioni') : open(s)
                    }
                  >
                    <span>
                      {s.name}
                      <small>
                        {s.id} · {fmt(s.weight, 1)}%
                      </small>
                    </span>
                    <ArrowUpRight size={16} />
                  </button>
                ))}
              </details>
            ))}
          </>
        ) : (
          <p>Importa le posizioni da Dati per controllare la copertura.</p>
        )}
        <div className="health-links">
          <button className="secondary" onClick={() => go(7, 'Quotazioni')}>
            Quotazioni <ArrowUpRight />
          </button>
          <button className="secondary" onClick={() => go(7, 'Fonti')}>
            Fonti e quote <ArrowUpRight />
          </button>
        </div>
      </div>
    </div>
  )
}
