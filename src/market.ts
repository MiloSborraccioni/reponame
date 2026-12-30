import { stockKey, validFx, type Book, type Stock, type PriceMark } from './book.ts'
import { regularTime } from './marketHours.ts'

export const maxTickers = 50
export const intradayLimit = 15 * 60_000
export const directLimit = 60_000
export type FxTick = { rate: number; timestamp: number }
function recent(timestamp: number, now: number) {
  return Number.isSafeInteger(timestamp) && timestamp <= now + 3000 && now - timestamp <= intradayLimit
}
export function freshFx(tick: FxTick, now: number) {
  return validFx(tick.rate) && recent(tick.timestamp, now)
}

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
export function savedCodes(key: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(list) ? list.filter(validCode) : []
  } catch {
    return []
  }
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

export function listingVenue(s: Stock) {
  const venue = aliases[s.exchange] ?? s.exchange
  return Object.hasOwn(venues, venue) && (venue === 'US' ? 'USD' : 'EUR') === s.currency ? venue : ''
}
export function listing(s: Stock, symbol?: string) {
  const venue = listingVenue(s)
  const code = `${symbol ?? venueSymbol(s, venue)}.${venue}`
  return validCode(code) ? code : ''
}
export type Quote = {
  code: string
  price: number
  previous: number | null
  timestamp: number
  closeDate?: string
  source?: 'Euronext' | 'Deutsche Börse' | 'Cboe' | 'Eulerpool' | 'Cboe 1m' | 'SIX'
  session?: 'open' | 'extended-hours'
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
// Both providers deliver complete statements in one response. Bound the
// normalized archive independently of the number of visible chart columns.
export const statementLimits = { yearly: 60, quarterly: 240 } as const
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
  // Financial statements can be published under another listing of the same
  // share. This identifier is never a quote, EPS or price-history target.
  statementCode?: string
  warnings?: string[]
  sector?: string
  industry?: string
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

// Audited cross-listings only. The source codes are not accepted as inputs to
// quote/history actions. Reporting currency is independent of both price units.
const issuers = new Map([
  ['ABJ.XETRA', { isin: 'CH0012221716', code: 'ABBN.SW', currency: 'USD', unit: 'CHF' }],
  ['1NESN.MI', { isin: 'CH0038863350', code: 'NESN.SW', currency: 'CHF', unit: 'CHF' }],
  ['RRU.F', { isin: 'GB00B63H8491', code: 'RR.LSE', currency: 'GBP', unit: 'GBX' }],
])
export const statementIssuer = (code: string) => issuers.get(code)

export function reportingCurrency(report: Report) {
  const issuer = statementIssuer(report.code)
  if (issuer && issuer.isin === report.isin && issuer.code === report.statementCode) return issuer.currency
  return report.code.endsWith('.US') ? 'USD' : 'EUR'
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

export function validMapping(book: Book, mapping: QuoteMap, allowLocal = false) {
  const entries = Object.entries(mapping)
  const stocks = new Map(book.stocks.map((s) => [stockKey(s), s]))
  return (
    entries.length > 0 &&
    entries.length <= maxTickers &&
    (allowLocal === true || entries.length === book.stocks.length) &&
    new Set(Object.values(mapping)).size === entries.length &&
    entries.every(([id, code]) => {
      const s = stocks.get(id)
      return !!s && validCode(code) && listing(s, code.split('.')[0]) === code
    })
  )
}

export type Feed = {
  id: string
  mapping: QuoteMap
  intraday?: boolean
  afterHours?: boolean
  estimateFromTrades?: boolean
  forex?: boolean
  allowLocal?: boolean
  selectedOnly?: boolean
  suspended?: boolean
}

export const feedIdentity = (stocks: Stock[]) =>
  JSON.stringify(stocks.map((s) => [stockKey(s), s.currency, s.name, ...(s.isin ? [s.isin] : [])]).sort())

function matchesFeed(book: Book, feed: Feed) {
  // Older consent covered the entire book. Never start a previously invalid partial mapping.
  if (
    book.demo ||
    feed.id !== feedIdentity(book.stocks) ||
    (feed.allowLocal !== undefined && typeof feed.allowLocal !== 'boolean') ||
    !feed.mapping ||
    (feed.forex === true && (feed.intraday !== true || Object.keys(feed.mapping).length >= maxTickers)) ||
    (feed.intraday !== true && Object.keys(feed.mapping).length > 15) ||
    !validMapping(book, feed.mapping, feed.allowLocal === true && feed.selectedOnly === true)
  )
    return false
  const proposed = feedMapping(book, feed.mapping)
  return Object.entries(feed.mapping).every(([id, code]) => proposed[id] === code)
}

// A new position, CSV replacement or identity correction is not proof of a sale.
// Persist suspensions too: undoing a change must not silently revive an old consent.
export function reconcileFeed(previous: Book, book: Book, feed: Feed | null): Feed | null {
  if (!feed || feed.suspended || matchesFeed(book, feed)) return feed
  const sale = book.trades[0]
  if (
    sale?.type === 'Vendita' &&
    book.trades.length === previous.trades.length + 1 &&
    book.stocks.length === previous.stocks.length - 1 &&
    matchesFeed(previous, feed)
  ) {
    const exited = previous.stocks.find((s) => stockKey(s) === sale.symbol)
    const survivors = previous.stocks.filter((s) => stockKey(s) !== sale.symbol)
    if (
      exited &&
      sale.name === exited.name &&
      sale.currency === exited.currency &&
      Math.abs(sale.qty - exited.quantity) <= 2 * Number.EPSILON * exited.quantity &&
      feedIdentity(survivors) === feedIdentity(book.stocks)
    ) {
      const mapping = { ...feed.mapping }
      delete mapping[sale.symbol]
      const narrowed = { ...feed, id: feedIdentity(survivors), mapping }
      if (narrowed.forex && !survivors.some((s) => s.currency === 'USD')) delete narrowed.forex
      if (matchesFeed(book, narrowed)) return narrowed
    }
  }
  return { ...feed, suspended: true }
}

export function marketDate(code: string, now: number) {
  return new Date(now).toLocaleDateString('sv-SE', {
    timeZone: code.endsWith('.US') ? 'America/New_York' : 'Europe/Rome',
  })
}

export function quoteDate(q: Quote, now: number) {
  if (!Number.isFinite(q.price) || q.price <= 0 || q.price > 1e12) return ''
  if (q.source === 'Cboe' && (q.closeDate !== undefined || !q.session || !recent(q.timestamp, now))) return ''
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
  if (q.source === 'Eulerpool' || q.source === 'SIX')
    return !!q.isin && (!stock.isin || stock.isin === q.isin)
  if (q.source === 'Deutsche Börse')
    return (
      /\.(F|XETRA)$/.test(q.code) &&
      stock.currency === 'EUR' &&
      !!q.isin &&
      (!stock.isin || stock.isin === q.isin)
    )
  if (q.source !== 'Euronext') return true
  return (
    /\.(MI|PA|AS|BR|LS)$/.test(q.code) &&
    stock.currency === 'EUR' &&
    !!q.isin &&
    (!stock.isin || stock.isin === q.isin)
  )
}

export function priceFloor(book: Book, stock: Stock) {
  const id = stockKey(stock)
  // Trades are newest first. A snapshot may predate the opening or a later execution.
  const trade = book.trades.find((t) => t.symbol === id && t.type !== 'Dividendo')
  return [book.quoteDate ?? book.asOf, stock.opened ?? '', trade?.date ?? ''].sort().at(-1)!
}

// Historical series, coverage diagnostics and current valuation have different
// freshness requirements. Never use retrieval time or a date-only close here.
export function intradayQuote(q: Quote, now: number) {
  return (
    q.closeDate === undefined &&
    recent(q.timestamp, now) &&
    validCode(q.code) &&
    !!quoteDate(q, now) &&
    regularTime(q.code, q.timestamp) &&
    regularTime(q.code, now) &&
    (q.source === 'Cboe' || q.source === 'Cboe 1m' || q.source === 'Eulerpool' || q.source === 'SIX'
      ? q.session === 'open'
      : q.session === undefined || q.session === 'open')
  )
}
export function directQuote(q: Quote, now: number) {
  return q.source === 'Cboe' && now - q.timestamp <= directLimit && intradayQuote(q, now)
}
export function priceSource(q: Quote, now: number) {
  if (q.source === 'Cboe') return directQuote(q, now) ? 'Cboe · diretta' : 'Cboe · ultimo scambio'
  if (q.source === 'Cboe 1m') return 'Cboe · minuto'
  if (q.source === 'Eulerpool') return 'Eulerpool · intraday'
  return `${q.source ?? 'EODHD'} · differito`
}
export function acceptedPrices(book: Book, mapping: QuoteMap, quotes: Quote[], now: number) {
  const byCode = new Map<string, Quote>()
  if (!validMapping(book, mapping, true)) return byCode
  for (const q of quotes) {
    if (intradayQuote(q, now) && (byCode.get(q.code)?.timestamp ?? 0) <= q.timestamp) byCode.set(q.code, q)
  }
  const prices = new Map<string, Quote>()
  for (const s of book.stocks) {
    const code = mapping[stockKey(s)]
    const q = byCode.get(code)
    if (q && matchesPosition(q, s) && quoteDate(q, now) >= priceFloor(book, s)) prices.set(code, q)
  }
  return prices
}

// A feed is a session overlay, never a journal entry or a fabricated historical snapshot.
export function markedBook(
  book: Book,
  mapping: QuoteMap,
  quotes: Quote[],
  now: number,
  allowLocal = false,
  tick?: FxTick,
) {
  const prices = acceptedPrices(book, mapping, quotes, now)
  const fx = tick && freshFx(tick, now) ? tick : undefined
  const dates = new Set<string>()
  const local: string[] = []
  const marks = new Map<string, PriceMark>()
  const stocks = book.stocks.map((s) => {
    const code = mapping[stockKey(s)]
    const q = prices.get(code)
    const date = q && quoteDate(q, now)
    if (!q || !date || (s.currency === 'USD' && !fx)) {
      local.push(code ?? stockKey(s))
      return { ...s, change: undefined, dayEUR: undefined }
    }
    dates.add(date)
    marks.set(stockKey(s), { source: priceSource(q, now), timestamp: q.timestamp })
    const prev = q.closeDate || q.source ? null : q.previous
    return {
      ...s,
      price: q.price,
      change: prev && prev > 0 ? (q.price / prev - 1) * 100 : undefined,
      dayEUR:
        prev && prev > 0
          ? ((q.price - prev) * s.quantity) / (s.currency === 'USD' ? fx!.rate : 1)
          : undefined,
    }
  })
  if (!dates.size || (local.length && !allowLocal)) return null
  // Closing quantities don't capture intraday exposure, including a full exit.
  // Keep each instrument's price return, but never present that as the holder's P/L.
  const firstDate = [...dates].sort()[0]
  const traded =
    (book.quantityChangeDate !== undefined && book.quantityChangeDate >= firstDate) ||
    stocks.some((s) => s.opened && dates.has(s.opened)) ||
    book.trades.some((t) => t.type !== 'Dividendo' && t.date >= firstDate)
  const sameSession =
    !traded && dates.size === 1 && !local.length && !quotes.some((q) => q.closeDate || q.source === 'Cboe')
  return {
    ...book,
    ...(fx && book.stocks.some((s) => s.currency === 'USD')
      ? { fx: fx.rate, fxDate: marketDate('EURUSD', fx.timestamp) }
      : {}),
    prices,
    marks,
    local,
    traded,
    stocks: sameSession ? stocks : stocks.map((s) => ({ ...s, dayEUR: undefined })),
  }
}
