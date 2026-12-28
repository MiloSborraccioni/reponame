import { marketDate } from '../src/market.ts'
import { onEuronext, type EuronextVenue } from '../src/official.ts'
import { sessionDates } from '../src/session.ts'
import type { EuropeanBoard, EuropeanRow } from '../src/europe.ts'
import { eulerDirectory } from './directory.ts'
import { germanPrices } from './germany.ts'
import { tradeBoard } from './milan.ts'

export async function venueBoard(
  exchange: EuronextVenue | 'XETRA' | 'F',
  now: number,
): Promise<EuropeanBoard> {
  if (onEuronext(exchange)) return tradeBoard(exchange, now)
  const catalog = eulerDirectory(exchange)
  const { date, prior, live } = sessionDates('.' + exchange, now)
  const prices = await germanPrices([...catalog.keys()], now)
  const byCode = new Map(prices.map((p) => [p.code, p]))
  const rows: EuropeanRow[] = []
  for (const [code, item] of catalog) {
    const p = byCode.get(code)
    const same = p?.isin === item.isin && item.currency === 'EUR' ? p : undefined
    const dated = (at: number, day: string) => at <= now && marketDate(code, at) === day
    const auction = (day: string) => {
      const matches = same?.auctions?.filter((a) => dated(a.timestamp, day))
      return matches?.length === 1 ? matches[0].price : null
    }
    const close = !live && exchange === 'XETRA' ? auction(date) : null
    const previous = exchange === 'XETRA' ? auction(prior) : null
    rows.push({
      code,
      isin: item.isin,
      name: item.name,
      currency: item.currency,
      trade: same?.trade && dated(same.trade.timestamp, date) ? same.trade : undefined,
      book: same?.book && dated(same.book.timestamp, date) ? same.book : undefined,
      ...((close || previous) && { reference: 'Asta Xetra' as const }),
      close,
      previous,
      open: null,
      high: null,
      low: null,
      volume: null,
    })
  }
  const issues = rows.some((r) => r.trade || r.book || r.reference)
    ? []
    : ['File Deutsche Börse senza riscontri verificabili.']
  return { exchange, date, prior, requested: date, rows, issues }
}
