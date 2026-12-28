import { calendarDate, stockKey, type Book, type Stock } from './book.ts'

// A broker's summary of a lot is not an execution ledger. In particular
// displayed unit prices are rounded and may not reproduce the broker's P/L.
type Lot = {
  symbol: string
  ticker: string
  name: string
  currency: Stock['currency']
  opened: string
  qty: number
  cost: number
  price: number
}
export type OpenLot = Lot &
  ({ dayEUR: number; change: number } | { gainEUR: number; returnPct: number }) & {
    afterHours?: { price: number; delta: number; change: number }
  }
export type ClosedLot = Lot & {
  closed: string
  exit: number
  realized: number
  returnPct: number
}
export type Activity = { open: OpenLot[]; closed: ClosedLot[] }

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Storico delle foto non valido.')
}
const positive = (n: number) => Number.isFinite(n) && n > 0 && n <= 1e12

export function parseActivity(raw: unknown): Activity {
  const data = raw as Activity
  check(
    Array.isArray(data?.open) &&
      Array.isArray(data.closed) &&
      data.open.length &&
      data.closed.length &&
      data.open.length + data.closed.length <= 5000,
  )
  for (const row of [...data.open, ...data.closed]) {
    check(row && typeof row.symbol === 'string' && /^[A-Z0-9.-]{1,16}:[A-Z0-9.-]{1,16}$/.test(row.symbol))
    check([row.name, row.ticker].every((s) => typeof s === 'string' && s.trim() && s.length <= 100))
    check(
      ['USD', 'EUR'].includes(row.currency) &&
        calendarDate(row.opened) &&
        [row.qty, row.cost, row.price].every(positive),
    )
  }
  for (const row of data.open) {
    check(!('closed' in row))
    if ('gainEUR' in row)
      check(
        Number.isFinite(row.gainEUR) &&
          Number.isFinite(row.returnPct) &&
          !('dayEUR' in row || 'change' in row),
      )
    else check(Number.isFinite(row.change) && Number.isFinite(row.dayEUR) && !('returnPct' in row))
    const ah = row.afterHours
    if (ah !== undefined)
      check(ah && positive(ah.price) && Number.isFinite(ah.delta) && Number.isFinite(ah.change))
  }
  for (const row of data.closed) {
    check(calendarDate(row.closed) && row.closed >= row.opened && positive(row.exit))
    check(Number.isFinite(row.realized) && Number.isFinite(row.returnPct))
  }
  check(new Set(data.open.map((row) => row.symbol)).size === data.open.length)
  check(
    new Set(
      data.closed.map((row) => [row.symbol, row.opened, row.closed, row.qty, row.cost, row.exit].join('|')),
    ).size === data.closed.length,
  )
  return data
}

export function attachActivity(book: Book, activity: Activity): Book {
  if (!book.fromPhoto || book.demo || book.activity) return book
  const stocks = book.stocks.map((s) => {
    const key = stockKey(s)
    const row = activity.open.find((r) => r.symbol === key)
    // A newer purchase, sale or replacement is not necessarily the original lot.
    if (
      !row ||
      s.opened ||
      s.quantity !== row.qty ||
      s.cost !== row.cost ||
      s.currency !== row.currency ||
      book.trades.some((t) => t.symbol === key && t.type !== 'Dividendo')
    )
      return s
    return {
      ...s,
      opened: row.opened,
      ...(!book.asOf &&
        !book.quoteDate &&
        'dayEUR' in row &&
        s.price === row.price && { dayEUR: row.dayEUR, change: row.change }),
    }
  })
  return { ...book, activity, stocks }
}

export function closedSummary(rows: ClosedLot[]) {
  const net = rows.reduce((sum, r) => sum + Math.round(r.realized * 100), 0) / 100
  const gains = rows.filter((row) => row.realized > 0).length
  const losses = rows.filter((row) => row.realized < 0).length
  return { net, gains, losses }
}
