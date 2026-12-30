import { dateLabel, type Book, type Position } from './book'
import { archivedPriceDate } from './thesisEvidence'

const rome = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', timeStyle: 'medium' })

export function PriceOrigin({ s, book }: { s: Position; book?: Book }) {
  const mark = s.marketMark
  if (mark?.lastTradeDate)
    return (
      <small className="amber">
        Stima · {mark.source} · {dateLabel(mark.lastTradeDate)} · {rome.format(mark.timestamp)} Roma
      </small>
    )
  if (mark?.closeDate)
    return (
      <small className="price-intraday">
        {mark.source} · {dateLabel(mark.closeDate)}
      </small>
    )
  if (mark)
    return (
      <small className="price-intraday">
        Intraday · {mark.source} · {rome.format(mark.timestamp)} Roma
      </small>
    )
  return (
    <small className={s.archived ? 'amber' : undefined}>
      {book?.demo ? 'Demo' : 'Locale'}
      {book && ` · ${dateLabel(archivedPriceDate(book, s))}`}
      {s.archived && ' · Intraday non disponibile'}
    </small>
  )
}
