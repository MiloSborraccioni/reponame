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

export function DataHealth({ book, stats, feed, go, open, estimate, data }: Props) {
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
  return (
    <div className="health">
      <div className="health-source">
        <Database size={20} />
        <div>
          <b>{book.demo ? 'Simulazione' : feed.marked ? 'Prezzi di sessione' : 'Archivio locale'}</b>
          <small>
            {book.demo
              ? 'Dati illustrativi'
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
  )
}
