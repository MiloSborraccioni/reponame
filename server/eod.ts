import {
  validCode,
  validLookup,
  type ListingMatch,
  venues,
  type Quote,
  type Candidate,
  type Period,
  type Report,
  type EconomicEvent,
} from '../src/market.ts'
import { monthsBefore, type Bar, type Usage } from '../src/priceHistory.ts'
import { catalysts } from './catalysts.ts'
import { validIsin } from '../src/isin.ts'

type Row = Record<string, unknown>
const row = (v: unknown): Row => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Row) : {})
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 150) : '')
const num = (v: unknown) =>
  typeof v === 'number' || (typeof v === 'string' && v.trim()) ? (Number.isFinite(+v) ? +v : null) : null
const percent = (v: unknown) => {
  const n = num(v)
  return n === null ? null : n * 100
}
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(text(v)) ? text(v).slice(0, 10) : '')

export function parseQuotes(data: unknown, codes: string[]): Quote[] {
  const quotes: Quote[] = []
  for (const raw of Array.isArray(data) ? data : [data]) {
    const r = row(raw),
      code = text(r.code),
      timestamp = num(r.timestamp),
      price = num(r.close)
    if (!codes.includes(code) || !timestamp || !price || price <= 0 || price > 1e12 || timestamp > 1e11)
      continue
    quotes.push({ code, timestamp: timestamp * 1000, price, previous: num(r.previousClose) })
  }
  return quotes
}

export function parseReport(data: unknown, code: string): Report {
  const { General, Highlights, Financials } = row(data)
  const g = row(General),
    h = row(Highlights),
    f = row(Financials)
  if (g.Code !== code.split('.')[0] || !g.Name || !f.Income_Statement) throw Error()
  function periods(kind: 'quarterly' | 'yearly'): Period[] {
    const items = (name: string) => Object.values(row(row(f[name])[kind])).map(row)
    const balances = items('Balance_Sheet'),
      flows = items('Cash_Flow')
    return items('Income_Statement')
      .filter((i) => day(i.date))
      .sort((a, b) => day(b.date).localeCompare(day(a.date)))
      .slice(0, 8)
      .map((i) => {
        const currency = text(i.currency_symbol) || text(row(f.Income_Statement).currency_symbol)
        const matching = (entries: Row[], name: string) =>
          entries.find(
            (v) =>
              v.date === i.date &&
              currency &&
              (v.currency_symbol || row(f[name]).currency_symbol) === currency,
          ) ?? {}
        const b = matching(balances, 'Balance_Sheet'),
          c = matching(flows, 'Cash_Flow')
        return {
          date: day(i.date),
          currency: currency || 'n.d.',
          filed: day(i.filing_date) || null,
          revenue: num(i.totalRevenue),
          income: num(i.netIncome),
          operating: num(i.operatingIncome),
          assets: num(b.totalAssets),
          equity: num(b.totalStockholderEquity),
          netDebt: num(b.netDebt),
          operatingCash: num(c.totalCashFromOperatingActivities),
          fcf: num(c.freeCashFlow),
        }
      })
  }
  return {
    code,
    name: text(g.Name),
    asOf: day(g.UpdatedAt) || day(h.MostRecentQuarter),
    pe: num(h.PERatio),
    growth: percent(h.QuarterlyRevenueGrowthYOY),
    roe: percent(h.ReturnOnEquityTTM),
    margin: percent(h.OperatingMarginTTM),
    yearly: periods('yearly'),
    quarterly: periods('quarterly'),
  }
}
export function parseScreen(data: unknown, venue: string): Candidate[] {
  const list = row(data).data
  if (!Array.isArray(list)) throw Error()
  const items: Candidate[] = []
  for (const entry of list.slice(0, 100)) {
    const r = row(entry),
      code = `${text(r.code)}.${venue}`,
      price = num(r.adjusted_close),
      cap = num(r.market_capitalization)
    if (
      !validCode(code) ||
      text(r.exchange).toUpperCase() !== venue ||
      !price ||
      price < 0 ||
      !cap ||
      cap < 0 ||
      !day(r.last_day_data_date)
    )
      continue
    if (!(venue === 'US' ? ['$', 'USD'] : ['€', 'EUR']).includes(text(r.currency_symbol))) continue
    const yieldPct = percent(r.dividend_yield)
    items.push({
      code,
      price,
      cap,
      name: text(r.name),
      date: day(r.last_day_data_date),
      sector: text(r.sector),
      eps: num(r.earnings_share),
      week: num(r.refund_5d_p),
      yieldPct: yieldPct !== null && yieldPct >= 0 && yieldPct <= 100 ? yieldPct : null,
    })
  }
  return items
}

function sessionDate(value: unknown) {
  const date = day(value)
  const instant = Date.parse(date)
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === date ? date : ''
}

export function parseHistory(data: unknown, from: string, to: string): Bar[] {
  if (!Array.isArray(data)) throw Error()
  const sessions = new Map<string, Bar>()
  for (const raw of data) {
    const r = row(raw)
    const date = sessionDate(r.date)
    const adjusted = num(r.adjusted_close)
    if (!date || date < from || date > to || !adjusted || adjusted < 0 || adjusted > 1e12) continue
    const close = num(r.close)
    const volume = num(r.volume)
    sessions.set(date, {
      date,
      adjusted,
      close: close && close > 0 && close <= 1e12 ? close : null,
      volume: volume !== null && volume >= 0 && volume <= Number.MAX_SAFE_INTEGER ? volume : null,
    })
  }
  return [...sessions.values()].sort((a, b) => a.date.localeCompare(b.date))
}

// /user also contains contact, subscription and billing fields. Only return counters.
export function parseUsage(data: unknown): Usage {
  const r = row(data)
  const used = num(r.apiRequests)
  const limit = num(r.dailyRateLimit)
  if (
    used === null ||
    used < 0 ||
    !Number.isSafeInteger(used) ||
    !limit ||
    limit < 0 ||
    !Number.isSafeInteger(limit)
  )
    throw Error()
  return { used, limit, date: sessionDate(r.apiRequestsDate) || null }
}

export function parseListings(data: unknown): ListingMatch[] {
  if (!Array.isArray(data)) throw Error()
  const matches = new Map<string, ListingMatch>()
  for (const raw of data.slice(0, 100)) {
    const { Code, Exchange, Name, Currency, ISIN } = row(raw)
    const code = `${text(Code)}.${text(Exchange)}`.toUpperCase()
    const currency = text(Currency)
    if (!validCode(code) || !text(Name) || currency !== (code.endsWith('.US') ? 'USD' : 'EUR')) continue
    matches.set(code, { code, currency, name: text(Name), isin: validIsin(text(ISIN)) ? text(ISIN) : null })
  }
  return [...matches.values()]
}

export class ProviderError extends Error {
  constructor(status: number) {
    const messages: Record<number, string> = {
      401: 'EODHD non riconosce la chiave. Verifica App Secrets.',
      402: 'Quota EODHD esaurita. Controlla i consumi in Fonti.',
      403: 'Accesso negato da EODHD. Verifica chiave, piano e copertura.',
      404: 'EODHD non trova lo strumento. Controlla ticker e listino.',
      429: 'Limite di richieste EODHD raggiunto. Riprova tra poco.',
    }
    super(messages[status] ?? 'EODHD non disponibile. Riprova più tardi.')
  }
}

const cache = new Map<string, { expires: number; result: Promise<unknown> }>()
async function load(
  path: string,
  params: Record<string, string>,
  ttl: number,
  parse: (data: unknown) => unknown,
) {
  const query = new URLSearchParams({ ...params, fmt: 'json' })
  const key = `${path}?${query}`
  const entry = cache.get(key)
  if (entry && entry.expires > Date.now()) return entry.result
  const result = fetch(`https://eodhd.com/api/${path}?${query}`, {
    headers: { Authorization: `Bearer ${process.env.EODHD_API_TOKEN!.trim()}` },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    cache: 'no-store',
  })
    .then(async (res) => {
      if (!res.ok) throw new ProviderError(res.status)
      return parse(await res.json())
    })
    .catch((e) => {
      cache.delete(key)
      if (e instanceof ProviderError) throw e
      throw Error()
    })
  if (cache.size >= 128) cache.delete(cache.keys().next().value!)
  cache.set(key, { expires: Date.now() + ttl, result })
  return result
}
export function marketQuery(input: unknown) {
  const { action, codes, code, venue, country, query } = row(input)
  if (action === 'usage') return load('user', {}, 10000, parseUsage)
  if (action === 'lookup' && validLookup(query))
    return load(`search/${encodeURIComponent(query)}`, { type: 'stock', limit: '100' }, 900000, parseListings)
  if (action === 'catalysts' && validCode(code)) return catalysts(code, load)
  if (action === 'history' && validCode(code)) {
    const to = new Date().toLocaleDateString('sv-SE', {
      timeZone: code.endsWith('.US') ? 'America/New_York' : 'Europe/Rome',
    })
    const from = monthsBefore(to, 62)
    return load(`eod/${code}`, { from, to, period: 'd', order: 'a' }, 900000, (d) =>
      parseHistory(d, from, to),
    )
  }
  if (
    action === 'quotes' &&
    Array.isArray(codes) &&
    codes.length > 0 &&
    codes.length <= 15 &&
    codes.every(validCode)
  ) {
    return load(
      `real-time/${codes[0]}`,
      codes.length > 1 ? { s: codes.slice(1).join(',') } : {},
      300000,
      (d) => parseQuotes(d, codes),
    )
  }
  if (action === 'report' && validCode(code))
    return load(`fundamentals/${code}`, {}, 3600000, (d) => parseReport(d, code))
  if (action === 'screen' && typeof venue === 'string' && Object.hasOwn(venues, venue)) {
    const filters = JSON.stringify([
      ['exchange', '=', venue.toLowerCase()],
      ['market_capitalization', '>', 0],
    ])
    return load('screener', { filters, sort: 'market_capitalization.desc', limit: '100' }, 900000, (d) =>
      parseScreen(d, venue),
    )
  }
  if (
    action === 'events' &&
    typeof country === 'string' &&
    ['US', 'DE', 'IT', 'FR', 'ES', 'GB', 'JP', 'CN'].includes(country)
  ) {
    const date = (offset: number) =>
      new Date(Date.now() + offset * 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
    return load('economic-events', { country, from: date(-7), to: date(14), limit: '500' }, 900000, (d) => {
      if (!Array.isArray(d)) throw Error()
      return d
        .map(row)
        .filter((r) => r.country === country && day(r.date) && text(r.type))
        .map((r): EconomicEvent => ({
          country,
          date: day(r.date),
          title: [r.type, r.period, r.comparison].map(text).filter(Boolean).join(' · '),
          actual: num(r.actual),
          estimate: num(r.estimate),
          previous: num(r.previous),
        }))
        .sort((a, b) => a.date.localeCompare(b.date))
    })
  }
  return null
}
