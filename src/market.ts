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
export function listing(s: Stock, symbol = s.symbol) {
  const venue = aliases[s.exchange] ?? s.exchange
  const code = `${symbol}.${venue}`
  return validCode(code) && (venue === 'US' ? 'USD' : 'EUR') === s.currency ? code : ''
}
export type Quote = { code: string; price: number; previous: number | null; timestamp: number }
export type ListingMatch = { code: string; name: string; currency: string; isin: string | null }
export const validLookup = (query: unknown): query is string =>
  typeof query === 'string' && /^[\p{L}\d][\p{L}\d .&'-]{0,59}$/u.test(query)
export type Candidate = {
  code: string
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

// A feed is a session overlay, never a journal entry or a fabricated historical snapshot.
export function markedBook(book: Book, mapping: QuoteMap, quotes: Quote[], now: number) {
  const byCode = new Map(quotes.map((q) => [q.code, q]))
  const dates = new Set<string>()
  const stocks = book.stocks.map((s) => {
    const code = mapping[stockKey(s)]
    const q = byCode.get(code)
    if (
      !q ||
      listing(s, code.split('.')[0]) !== code ||
      !(q.price > 0 && q.price <= 1e12) ||
      !Number.isFinite(q.timestamp) ||
      q.timestamp > now + 60000 ||
      now - q.timestamp > 5 * 86400000
    )
      return null
    const date = new Date(q.timestamp).toLocaleDateString('sv-SE', {
      timeZone: code.endsWith('.US') ? 'America/New_York' : 'Europe/Rome',
    })
    if (date < (book.quoteDate ?? book.asOf)) return null
    dates.add(date)
    const prev = q.previous
    return {
      ...s,
      price: q.price,
      change: prev && prev > 0 ? (q.price / prev - 1) * 100 : undefined,
      dayEUR:
        prev && prev > 0 ? ((q.price - prev) * s.quantity) / (s.currency === 'USD' ? book.fx : 1) : undefined,
    }
  })
  if (!stocks.length || stocks.some((s) => !s) || new Set(Object.values(mapping)).size !== stocks.length)
    return null
  return { ...book, stocks: stocks.map((s) => (dates.size === 1 ? s! : { ...s!, dayEUR: undefined })) }
}
