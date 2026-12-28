import { stockKey, type Book, type Stock } from './book.ts'

export const venues = {
  XETRA: 'Xetra',
  F: 'Francoforte',
  MI: 'Milano',
  PA: 'Parigi',
  AS: 'Amsterdam',
  MC: 'Madrid',
  BR: 'Bruxelles',
  LS: 'Lisbona',
  US: 'Stati Uniti',
}
const aliases: Record<string, string> = {
  ETR: 'XETRA',
  XETR: 'XETRA',
  FRA: 'F',
  XFRA: 'F',
  BIT: 'MI',
  XMIL: 'MI',
  EPA: 'PA',
  XPAR: 'PA',
  AMS: 'AS',
  XAMS: 'AS',
  BME: 'MC',
  XMAD: 'MC',
  NASDAQ: 'US',
  NYSE: 'US',
  XNAS: 'US',
  XNYS: 'US',
}
export function validCode(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    /^[A-Z0-9][A-Z0-9-]{0,15}\.[A-Z]+$/.test(code) &&
    Object.hasOwn(venues, code.split('.')[1])
  )
}
// A broker's mnemonic need not match the symbol on the execution venue.
// Do not rename stockKey (the ledger, thesis and revisions all reference it).
function venueSymbol(s: Stock, venue: string) {
  const name = s.name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
  if (
    venue === 'PA' &&
    s.symbol === 'ENGIE' &&
    (!s.isin || s.isin === 'FR0010208488') &&
    /^ENGIE( S A| SA)?$/.test(name)
  )
    return 'ENGI'
  if (
    venue === 'F' &&
    s.symbol === 'RR' &&
    (!s.isin || s.isin === 'GB00B63H8491') &&
    /^ROLLS ROYCE( HOLDINGS)?( PLC)?$/.test(name)
  )
    return 'RRU'
  return s.symbol
}

export function listing(s: Stock, symbol?: string) {
  const venue = aliases[s.exchange] ?? s.exchange
  const code = `${symbol ?? venueSymbol(s, venue)}.${venue}`
  return validCode(code) && (venue === 'US' ? 'USD' : 'EUR') === s.currency ? code : ''
}
export type Quote = {
  code: string
  price: number
  previous: number | null
  timestamp: number
  closeDate?: string
  source?: 'Euronext'
  segment?: 'MTAA' | 'BGEM' | 'EXGM'
  isin?: string
}
export type ListingMatch = { code: string; name: string; currency: string; isin: string | null }
export const validLookup = (query: unknown): query is string =>
  typeof query === 'string' && /^[\p{L}\d][\p{L}\d .&'-]{0,59}$/u.test(query)
export type Candidate = {
  code: string
  isin?: string
  recoveredBy?: 'EODHD'
  name: string
  sector: string
  date: string
  price: number
  cap: number
  eps: number | null
  yieldPct: number | null
  week: number | null
}
export type Period = {
  date: string
  currency: string
  filed: string | null
  revenue: number | null
  income: number | null
  operating: number | null
  assets: number | null
  equity: number | null
  netDebt: number | null
  operatingCash: number | null
  fcf: number | null
}
export type Report = {
  source?: 'Eulerpool'
  isin?: string
  exchange?: string
  code: string
  name: string
  asOf: string
  pe: number | null
  growth: number | null
  roe: number | null
  margin: number | null
  yearly: Period[]
  quarterly: Period[]
}
export type EconomicEvent = {
  date: string
  country: string
  title: string
  actual: number | null
  estimate: number | null
  previous: number | null
}
export type QuoteMap = Record<string, string>

export function feedMapping(book: Book, saved?: QuoteMap): QuoteMap {
  return Object.fromEntries(
    book.stocks.map((s) => {
      const key = stockKey(s)
      const old = saved?.[key]
      // Retain custom choices, but propose the corrected symbol for an old default.
      return [key, old && old !== listing(s, s.symbol) ? old : listing(s)]
    }),
  )
}

export function validMapping(book: Book, mapping: QuoteMap) {
  const count = book.stocks.length
  return (
    count > 0 &&
    count <= 15 &&
    Object.keys(mapping).length === count &&
    new Set(Object.values(mapping)).size === count &&
    book.stocks.every((s) => {
      const code = mapping[stockKey(s)]
      return validCode(code) && listing(s, code.split('.')[0]) === code
    })
  )
}

export function marketDate(code: string, now: number) {
  return new Date(now).toLocaleDateString('sv-SE', {
    timeZone: code.endsWith('.US') ? 'America/New_York' : 'Europe/Rome',
  })
}

export function quoteDate(q: Quote, now: number) {
  if (!Number.isFinite(q.price) || q.price <= 0 || q.price > 1e12) return ''
  if (q.closeDate !== undefined) {
    const date = q.closeDate
    const time = Date.parse(date)
    const age = Date.parse(marketDate(q.code, now)) - time
    return Number.isFinite(time) &&
      new Date(time).toISOString().slice(0, 10) === date &&
      age >= 0 &&
      age <= 5 * 86400000
      ? date
      : ''
  }
  if (!Number.isFinite(q.timestamp) || q.timestamp > now + 60000 || now - q.timestamp > 5 * 86400000)
    return ''
  return marketDate(q.code, q.timestamp)
}

export function matchesPosition(q: Quote, stock: Stock) {
  if (q.source !== 'Euronext') return true
  return (
    q.code.endsWith('.MI') && stock.currency === 'EUR' && !!q.isin && (!stock.isin || stock.isin === q.isin)
  )
}

export function priceFloor(book: Book, stock: Stock) {
  const id = stockKey(stock)
  // Trades are newest first. A snapshot may predate the opening or a later execution.
  const trade = book.trades.find((t) => t.symbol === id && t.type !== 'Dividendo')
  return [book.quoteDate ?? book.asOf, stock.opened ?? '', trade?.date ?? ''].sort().at(-1)!
}

// A feed is a session overlay, never a journal entry or a fabricated historical snapshot.
export function markedBook(book: Book, mapping: QuoteMap, quotes: Quote[], now: number, allowLocal = false) {
  if (!validMapping(book, mapping)) return null
  const byCode = new Map(quotes.map((q) => [q.code, q]))
  const dates = new Set<string>()
  const local: string[] = []
  const stocks = book.stocks.map((s) => {
    const code = mapping[stockKey(s)]
    const q = byCode.get(code)
    const date = q && quoteDate(q, now)
    if (!q || !date || !matchesPosition(q, s) || date < priceFloor(book, s)) {
      local.push(code)
      return { ...s, change: undefined, dayEUR: undefined }
    }
    dates.add(date)
    const prev = q.closeDate || q.source === 'Euronext' ? null : q.previous
    return {
      ...s,
      price: q.price,
      change: prev && prev > 0 ? (q.price / prev - 1) * 100 : undefined,
      dayEUR:
        prev && prev > 0 ? ((q.price - prev) * s.quantity) / (s.currency === 'USD' ? book.fx : 1) : undefined,
    }
  })
  if (!dates.size || (local.length && !allowLocal)) return null
  // Closing quantities don't capture intraday exposure, including a full exit.
  // Keep each instrument's price return, but never present that as the holder's P/L.
  const firstDate = [...dates].sort()[0]
  const traded =
    stocks.some((s) => s.opened && dates.has(s.opened)) ||
    book.trades.some((t) => t.type !== 'Dividendo' && t.date >= firstDate)
  const sameSession = !traded && dates.size === 1 && !local.length && !quotes.some((q) => q.closeDate)
  return {
    ...book,
    local,
    traded,
    stocks: sameSession ? stocks : stocks.map((s) => ({ ...s, dayEUR: undefined })),
  }
}
