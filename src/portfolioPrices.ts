import { analyze, dateLabel, stockKey, type Book, type PriceMark, type Position } from './book.ts'
import { marketDate, validMapping, type Feed, type QuoteMap } from './market.ts'
import { sessionDates, validPrice, type sessionReport } from './session.ts'

type Report = ReturnType<typeof sessionReport>

// The session report already checked identity, dates, ledger chronology and
// freshness. A single verified price is usable even without a return.
export function portfolioPrices(
  book: Book,
  report: Report,
  feed: Feed | null,
  codes: QuoteMap,
  previewMixed = false,
) {
  if (book.demo || !validMapping(book, feed?.mapping ?? codes, true)) return null
  const marks = new Map<string, PriceMark>()
  const fx = report.conversion ?? report.closingFx
  let usd = false
  const stocks = book.stocks.map((s) => {
    const id = stockKey(s)
    const unchanged = { ...s, change: undefined, dayEUR: undefined }
    if (!codes[id] || (feed && feed.mapping[id] !== codes[id])) return unchanged
    const price = report.moves.get(id) ?? report.standalone.get(id)
    const trade = report.lastTrades.get(id)
    if (
      !price &&
      trade &&
      s.currency === 'EUR' &&
      (previewMixed || (feed?.afterHours && feed.allowLocal && feed.estimateFromTrades === true))
    ) {
      marks.set(id, {
        source: 'Ultimo scambio Euronext',
        timestamp: trade.timestamp,
        lastTradeDate: trade.date,
      })
      return { ...unchanged, price: trade.price }
    }
    if (!price || !validPrice(price.price) || (!price.at && !price.closeDate)) return unchanged
    if (s.currency === 'USD') {
      if (!fx) return unchanged
      usd = true
    }
    marks.set(id, { source: price.source, timestamp: price.at ?? 0, closeDate: price.closeDate })
    return { ...unchanged, price: price.price }
  })
  if (!marks.size || (marks.size !== stocks.length && !feed?.allowLocal && !previewMixed)) return null
  const fxDate =
    report.closingFx?.date ?? (report.conversion && marketDate('EURUSD', report.conversion.timestamp))
  const visible = { ...book, stocks, ...(usd && fx && fxDate ? { fx: fx.rate, fxDate } : {}) }
  return { book: visible, stats: analyze(visible, marks), usesFx: usd }
}

export function priceSummary(rows: Position[]) {
  const dates = new Set<string>()
  let live = 0
  let estimated = 0
  for (const { marketMark: mark } of rows) {
    if (mark?.closeDate) dates.add(mark.closeDate)
    else if (mark?.lastTradeDate) {
      dates.add(mark.lastTradeDate)
      estimated++
    } else if (mark) live++
  }
  const closed = rows.filter((s) => s.marketMark?.closeDate).length
  const local = rows.length - live - closed - estimated
  const detail = [
    closed && `${closed}/${rows.length} ${closed === 1 ? 'chiusura' : 'chiusure'}`,
    estimated && `${estimated} ${estimated === 1 ? 'ultimo scambio' : 'ultimi scambi'} Euronext`,
    [...dates].sort().map(dateLabel).join(' / '),
    live && `${live} entro 15 min`,
    local && `${local} in archivio`,
  ]
    .filter(Boolean)
    .join(' · ')
  return {
    closed,
    estimated,
    live,
    local,
    detail,
    label:
      local || estimated ? 'Stima mista' : !closed ? 'Intraday' : live ? 'Intraday e chiusure' : 'Chiusura',
  }
}

// Make completed observations reusable only for that venue's expected day.
// Requests are bounded even when the exchange has not published a close.
export function dueClosures(mapping: QuoteMap, report: Report, attempts: Map<string, number>, now: number) {
  const wanted: string[] = []
  for (const [id, code] of Object.entries(mapping)) {
    const { live, date } = sessionDates(code, now)
    if (live || !date) continue
    const move = report.moves.get(id) ?? report.standalone.get(id)
    if (move?.closeDate === date) continue
    if (now - (attempts.get(`${code}:${date}`) ?? 0) < 30 * 60000) continue
    wanted.push(code)
  }
  return wanted.slice(0, 15)
}
