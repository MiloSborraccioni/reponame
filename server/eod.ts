import {
  freshFx,
  intradayQuote,
  validCode,
  validLookup,
  marketDate,
  quoteDate,
  statementIssuer,
  statementLimits,
  type ListingMatch,
  venues,
  type Quote,
  type Candidate,
  type Period,
  type Report,
  type EconomicEvent,
} from '../src/market.ts'
import { regularTime } from '../src/marketHours.ts'
import { lastSession } from '../src/session.ts'
import { monthsBefore, type Bar, type Usage } from '../src/priceHistory.ts'
import { catalysts } from './catalysts.ts'
import { eodToken } from './credentials.ts'
import { groupByClose } from './statementArchive.ts'
import { validIsin } from '../src/isin.ts'
import type { Coverage } from '../src/coverage.ts'
import { milanBoard, milanListing } from './milan.ts'
import { eulerDirectory } from './directory.ts'
import { rules } from '../src/opportunities.ts'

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

// Both providers can return estimates for periods that have already ended.
export function estimated(r: Row) {
  const flags = [
    r.estimated,
    r.estimate,
    r.isEstimate,
    r.isEstimated,
    r.forecast,
    r.isForecast,
    r.projected,
    r.isProjected,
    r.is_estimate,
    r.is_estimated,
    r.is_forecast,
    r.is_projected,
  ]
  return (
    flags.some((v) => v === true || v === 1 || (typeof v === 'string' && /^(true|1|yes)$/i.test(v.trim()))) ||
    [r.type, r.status, r.periodType, r.period_type].some(
      (v) => typeof v === 'string' && /estimate|forecast|projection|projected/i.test(v),
    )
  )
}

export function historicalRow(value: unknown): Row {
  const r = row(value)
  return estimated(r) ? {} : r
}

function statementDate(value: unknown) {
  const date = sessionDate(value)
  if (!date || typeof value !== 'string') return ''
  return value === date || (/^[\d-]{10}[T ]/.test(value) && Number.isFinite(Date.parse(value))) ? date : ''
}

export function parseQuotes(data: unknown, codes: string[]): Quote[] {
  const quotes: Quote[] = []
  for (const raw of Array.isArray(data) ? data : [data]) {
    const r = row(raw),
      code = text(r.code),
      timestamp = num(r.timestamp),
      price = num(r.close)
    if (!codes.includes(code) || !timestamp || !price || price <= 0 || price > 1e12 || timestamp > 1e11)
      continue
    quotes.push({
      code,
      timestamp: timestamp * 1000,
      price,
      previous: num(r.previousClose),
      ...(r.session === 'extended-hours' && {
        session: 'extended-hours' as const,
      }),
    })
  }
  return quotes
}

export function parseReport(data: unknown, code: string): Report {
  const { General, Highlights, Financials } = row(data)
  const g = row(General),
    h = historicalRow(Highlights),
    f = row(Financials)
  // MostRecentQuarter is a fiscal end, not the publication or update date.
  const asOf = statementDate(g.UpdatedAt)
  const warnings = new Set<string>()
  if (!asOf) warnings.add('Data di aggiornamento EODHD non verificabile.')
  const exchange = text(g.Exchange).trim().toUpperCase()
  const usListing =
    code.endsWith('.US') && ['NASDAQ', 'NYSE', 'NYSE MKT', 'NYSE ARCA', 'AMEX'].includes(exchange)
  if (g.Code !== code.split('.')[0] || !g.Name || !f.Income_Statement) throw Error()
  function periods(kind: 'quarterly' | 'yearly'): Period[] {
    const items = (name: string) => {
      const statement = row(f[name])
      const series = row(statement[kind])
      if ([f, statement, series].some((r) => estimated(r) || r.final === false)) return []
      return Object.values(series)
        .map(row)
        .filter((r) => !estimated(r) && r.final !== false)
    }
    const byDate = (rows: Row[]) => groupByClose(rows, (r) => statementDate(r.date))
    const balances = byDate(items('Balance_Sheet')),
      flows = byDate(items('Cash_Flow'))
    const periods = items('Income_Statement')
      .filter((i) => day(i.date))
      .sort((a, b) => day(b.date).localeCompare(day(a.date)))
    const dates = groupByClose(periods, (r) => day(r.date))
    return [...dates.values()].slice(0, statementLimits[kind]).map(([i, other]) => {
      const date = day(i.date)
      const currency = text(i.currency_symbol) || text(row(f.Income_Statement).currency_symbol)
      const filing = (v: Row) =>
        v.filing_date == null || v.filing_date === '' ? null : statementDate(v.filing_date)
      const validFiling = (d: string | null) => d === null || (d >= date && (!asOf || d <= asOf))
      const filed = filing(i)
      // Keep the period in place: skipping an invalid latest filing would promote an older one.
      const coherent = statementDate(i.date) === date && validFiling(filed) && (!asOf || date <= asOf)
      if (!coherent) warnings.add('Periodi con date di chiusura o deposito incoerenti esclusi.')
      const duplicate = !!other
      if (duplicate) warnings.add('Chiusure duplicate: importi non utilizzabili.')
      const usable = coherent && !duplicate
      const income = usable ? i : {}
      const matching = (entries: Map<string, Row[]>, name: string): Row => {
        if (!usable || !currency) return {}
        const matches = (entries.get(date) ?? []).filter(
          (v) => (v.currency_symbol || row(f[name]).currency_symbol) === currency,
        )
        if (!matches.length) return {}
        const other = filing(matches[0])
        if (matches.length !== 1 || !validFiling(other) || (filed && other && filed !== other)) {
          warnings.add('Prospetti patrimoniali o flussi duplicati o con depositi incoerenti esclusi.')
          return {}
        }
        return matches[0]
      }
      let b = matching(balances, 'Balance_Sheet'),
        c = matching(flows, 'Cash_Flow')
      if (!filed && filing(b) && filing(c) && filing(b) !== filing(c)) {
        warnings.add('Date di deposito discordanti tra stato patrimoniale e flussi di cassa.')
        b = {}
        c = {}
      }
      return {
        date,
        currency: currency || 'n.d.',
        filed: filed || null,
        revenue: num(income.totalRevenue),
        income: num(income.netIncome),
        operating: num(income.operatingIncome),
        assets: num(b.totalAssets),
        equity: num(b.totalStockholderEquity),
        netDebt: num(b.netDebt),
        operatingCash: num(c.totalCashFromOperatingActivities),
        fcf: num(c.freeCashFlow),
      }
    })
  }
  const yearly = periods('yearly')
  const quarterly = periods('quarterly')
  return {
    code,
    name: text(g.Name),
    ...(text(g.Sector) && { sector: text(g.Sector) }),
    ...(text(g.Industry) && { industry: text(g.Industry) }),
    isin: text(g.ISIN).trim().toUpperCase(),
    exchange: usListing ? 'US' : exchange,
    asOf,
    pe: num(h.PERatio),
    growth: percent(h.QuarterlyRevenueGrowthYOY),
    roe: percent(h.ReturnOnEquityTTM),
    margin: percent(h.OperatingMarginTTM),
    yearly,
    quarterly,
    ...(warnings.size && { warnings: [...warnings] }),
  }
}
export function parseScreen(data: unknown, venue: string): Candidate[] {
  return parseScreenCoverage(data, venue).rows
}

function parseScreenCoverage(data: unknown, venue: string) {
  const list = row(data).data
  if (!Array.isArray(list)) throw Error()
  const rows: Candidate[] = []
  const recoverable = new Set<string>()
  const sample = list.slice(0, 100)
  const currencies = venue === 'US' ? ['$', 'USD'] : ['€', 'EUR']
  let wrongVenue = 0,
    wrongCurrency = 0,
    invalid = 0
  for (const entry of sample) {
    const r = row(entry),
      exchange = text(r.exchange).toUpperCase(),
      currency = text(r.currency_symbol)
    if (exchange && exchange !== venue) {
      wrongVenue++
      continue
    }
    const code = `${text(r.code)}.${venue}`
    if (currency && !currencies.includes(currency)) {
      if (exchange === venue && validCode(code)) recoverable.add(code)
      wrongCurrency++
      continue
    }
    const price = num(r.adjusted_close),
      cap = num(r.market_capitalization),
      date = day(r.last_day_data_date)
    if (
      estimated(r) ||
      !exchange ||
      !currency ||
      !validCode(code) ||
      !price ||
      price < 0 ||
      !cap ||
      cap < 0 ||
      !date
    ) {
      if (exchange === venue && validCode(code)) recoverable.add(code)
      invalid++
      continue
    }
    const yieldPct = percent(r.dividend_yield)
    // A unique local listing can supply a missing identifier, never repair a
    // malformed identifier or choose between conflicting share classes.
    const identifiers = [r.isin, r.ISIN, r.Isin]
      .filter((v) => v != null && v !== '')
      .map((v) => text(v).trim().toUpperCase())
    const isin = identifiers.length ? identifiers[0] : eulerDirectory(venue).get(code)?.isin
    rows.push({
      code,
      ...(isin && validIsin(isin) && identifiers.every((id) => id === isin) && { isin }),
      price,
      cap,
      name: text(r.name),
      date,
      sector: text(r.sector),
      eps: num(r.earnings_share),
      week: num(r.refund_5d_p),
      yieldPct: yieldPct !== null && yieldPct >= 0 && yieldPct <= 100 ? yieldPct : null,
    })
  }
  // Keep only identifiers, never prices or ratios from unverified rows.
  for (const r of rows) recoverable.delete(r.code)
  return {
    rows,
    received: sample.length,
    wrongVenue,
    wrongCurrency,
    invalid,
    ...(recoverable.size && { recoverable: [...recoverable] }),
  }
}

function sessionDate(value: unknown) {
  const date = day(value)
  const instant = Date.parse(date)
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === date ? date : ''
}

export function parseHistory(data: unknown, from: string, to: string, code?: string): Bar[] {
  if (!Array.isArray(data)) throw Error()
  const sessions = new Map<string, Bar>()
  const ambiguous = new Set<string>()
  const listing = code && eulerDirectory(code.split('.')[1]).get(code)
  for (const raw of data) {
    const r = row(raw)
    const date = sessionDate(r.date)
    const adjusted = num(r.adjusted_close)
    if (
      !date ||
      date < from ||
      date > to ||
      !adjusted ||
      adjusted < 0 ||
      adjusted > 1e12 ||
      estimated(r) ||
      r.final === false ||
      (code && r.code != null && r.code !== code && r.code !== code.split('.')[0]) ||
      (code && r.currency != null && r.currency !== (code.endsWith('.US') ? 'USD' : 'EUR')) ||
      (listing && r.isin != null && r.isin !== listing.isin)
    )
      continue
    const close = num(r.close)
    const volume = num(r.volume)
    const bar = {
      date,
      adjusted,
      close: close && close > 0 && close <= 1e12 ? close : null,
      volume: volume !== null && volume >= 0 && volume <= Number.MAX_SAFE_INTEGER ? volume : null,
    }
    const prev = sessions.get(date)
    if (prev && (prev.adjusted !== adjusted || prev.close !== bar.close || prev.volume !== bar.volume))
      ambiguous.add(date)
    sessions.set(date, bar)
  }
  for (const date of ambiguous) sessions.delete(date)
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

export function parseListings(data: unknown, inspectCurrency = false): ListingMatch[] {
  if (!Array.isArray(data)) throw Error()
  const matches = new Map<string, ListingMatch>()
  for (const raw of data.slice(0, 100)) {
    const { Code, Exchange, Name, Currency, ISIN } = row(raw)
    const code = `${text(Code)}.${text(Exchange)}`.toUpperCase()
    const currency = text(Currency)
    if (!validCode(code) || !text(Name) || !/^[A-Z]{3}$/.test(currency)) continue
    if (!inspectCurrency && currency !== (code.endsWith('.US') ? 'USD' : 'EUR')) continue
    matches.set(code, { code, currency, name: text(Name), isin: validIsin(text(ISIN)) ? text(ISIN) : null })
  }
  return [...matches.values()]
}

export class ProviderError extends Error {
  status: number
  constructor(status: number) {
    const messages: Record<number, string> = {
      401: 'EODHD: chiave non riconosciuta. Verifica App Secrets.',
      402: 'EODHD: quota esaurita. Controlla i consumi in Fonti.',
      403: 'Accesso negato da EODHD. Verifica chiave, piano e copertura.',
      404: 'EODHD non trova lo strumento. Controlla ticker e listino.',
      429: 'EODHD: limite di richieste raggiunto. Riprova tra poco.',
    }
    super(messages[status] ?? 'EODHD non disponibile. Riprova più tardi.')
    this.status = status
  }
}

const cache = new Map<string, { expires: number; result: Promise<unknown> }>()
export { load as loadEod }
async function load<T>(
  path: string,
  params: Record<string, string>,
  ttl: number,
  parse: (data: unknown) => T,
) {
  const token = eodToken()
  if (!token) throw new ProviderError(401)
  const query = new URLSearchParams({ ...params, fmt: 'json' })
  const key = `${path}?${query}`
  const entry = cache.get(key)
  if (ttl && entry && entry.expires > Date.now()) return entry.result as Promise<T>
  const result = fetch(`https://eodhd.com/api/${path}?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    cache: 'no-store',
  })
    .then(async (res) => {
      if (!res.ok) throw new ProviderError(res.status)
      return parse(await res.json())
    })
    .catch((e) => {
      if (ttl) cache.delete(key)
      if (e instanceof ProviderError) throw e
      throw Error()
    })
  if (!ttl) return result
  if (cache.size >= 128) cache.delete(cache.keys().next().value!)
  cache.set(key, { expires: Date.now() + ttl, result })
  return result
}
function delayed(codes: string[]) {
  return load(`real-time/${codes[0]}`, codes.length > 1 ? { s: codes.slice(1).join(',') } : {}, 300000, (d) =>
    parseQuotes(d, codes),
  )
}

// A one-off conversion for the session only. Never update the ledger FX rate.
export function sessionFx() {
  return load('real-time/EURUSD.FOREX', {}, 0, (data) => {
    const quotes = parseQuotes(data, ['EURUSD.FOREX'])
    if (quotes.length !== 1) throw new ProviderError(422)
    const tick = { rate: quotes[0].price, timestamp: quotes[0].timestamp }
    if (!freshFx(tick, Date.now()) || tick.rate < 0.1 || tick.rate > 10 || tick.timestamp > Date.now())
      throw new ProviderError(422)
    return tick
  })
}

function closingFxDate(now: number) {
  const code = 'AAPL.US'
  if (regularTime(code, now)) return ''
  const date = lastSession(code, now)
  // Even on equity half-days, the same-day FX candle can still be trading.
  const time = new Date(now).toLocaleTimeString('sv-SE', { timeZone: 'America/New_York', hourCycle: 'h23' })
  return date === marketDate(code, now) && time < '17:15' ? '' : date
}

export async function closingFx() {
  const date = closingFxDate(Date.now())
  if (!date) throw new ProviderError(422)
  return load('eod/EURUSD.FOREX', { from: date, to: date, period: 'd', order: 'a' }, 0, (data) => {
    // A single-day query must yield exactly one row, even before filtering.
    if (!Array.isArray(data) || data.length !== 1 || closingFxDate(Date.now()) !== date)
      throw new ProviderError(422)
    const r = row(data[0])
    const rate = num(r.close)
    // The daily endpoint normally omits metadata. Reject any contradictory echo.
    const consistent = (fields: unknown[], ...allowed: unknown[]) =>
      fields.every((v) => v === undefined || allowed.includes(v))
    if (
      r.date !== date ||
      r.timestamp !== undefined ||
      (r.period !== undefined && r.period !== 'd') ||
      estimated(r) ||
      !consistent([r.final, r.isFinal, r.is_final], true) ||
      !consistent([r.provisional, r.isProvisional, r.is_provisional, r.preliminary, r.adjusted], false) ||
      (r.status !== undefined && !/^(final|closed|complete|completed)$/i.test(text(r.status))) ||
      !consistent([r.code, r.symbol, r.ticker, r.pair], 'EURUSD.FOREX', 'EURUSD') ||
      (r.exchange !== undefined && r.exchange !== 'FOREX') ||
      !consistent([r.base, r.base_currency], 'EUR') ||
      !consistent([r.currency, r.quote, r.quote_currency], 'USD') ||
      (typeof r.close === 'string' && !/^\d+(?:\.\d+)?$/.test(r.close)) ||
      rate === null ||
      rate < 0.1 ||
      rate > 10
    )
      throw new ProviderError(422)
    return { date, rate }
  })
}

export function sessionQuote(code: string) {
  if (!validCode(code)) throw new ProviderError(400)
  return load(`real-time/${code}`, {}, 0, (data) => {
    const quotes = parseQuotes(data, [code])
    return quotes.length === 1 && intradayQuote(quotes[0], Date.now()) ? quotes[0] : null
  })
}

// Keep the last unadjusted close separate from the dividend/split adjusted series.
// A session date is not an observed trade time.
function daily(code: string, full: boolean, ttl = 900000) {
  const to = marketDate(code, Date.now())
  const from = monthsBefore(to, full ? 62 : 1)
  return load(`eod/${code}`, { from, to, period: 'd', order: 'a' }, ttl, (data) => {
    if (!Array.isArray(data)) throw Error()
    let close: Quote | null = null
    const references = new Map<string, number | null>()
    for (const entry of data) {
      const r = row(entry)
      const price = num(r.close)
      const date = sessionDate(r.date)
      // Session comparisons use raw closes even when adjusted history is missing.
      // Preserve ambiguous dates as gaps rather than choosing a duplicate.
      if (!full && date >= from && date <= to) {
        const invalid =
          references.has(date) ||
          estimated(r) ||
          r.final === false ||
          (r.code != null && r.code !== code && r.code !== code.split('.')[0]) ||
          (r.currency != null && r.currency !== (code.endsWith('.US') ? 'USD' : 'EUR'))
        references.set(date, invalid ? null : price)
      }
      if (
        date >= from &&
        date <= to &&
        price &&
        price > 0 &&
        price <= 1e12 &&
        date > (close?.closeDate ?? '')
      )
        close = { code, price, closeDate: date, timestamp: 0, previous: null }
    }
    return {
      close,
      bars: full ? parseHistory(data, from, to, code) : [],
      references: [...references.keys()]
        .sort()
        .slice(-10)
        .map((date) => ({ date, close: references.get(date) ?? null })),
    }
  })
}

export async function eodSession(code: string) {
  if (!validCode(code)) throw new ProviderError(400)
  return (await daily(code, false, 0)).references
}

const fatal = (e: unknown): e is ProviderError =>
  e instanceof ProviderError && [401, 402, 429].includes(e.status)
function fresh(quote: Quote | null | undefined) {
  return quote && quoteDate(quote, Date.now()) ? quote : null
}

async function eodPrices(codes: string[]) {
  const quotes = new Map<string, Quote>()
  const received = new Set<string>()
  let failure: ProviderError | undefined
  try {
    for (const q of await delayed(codes)) {
      received.add(q.code)
      if (fresh(q)) quotes.set(q.code, q)
    }
  } catch (e) {
    // Some exchanges reject the entire request when the first symbol is unknown.
    if (!(e instanceof ProviderError) || ![400, 403, 404, 422].includes(e.status)) throw e
    if (e.status === 403) failure = e
  }
  const pending = codes.filter((code) => !quotes.has(code))
  async function recover() {
    while (pending.length) {
      const code = pending.shift()!
      try {
        if (!failure && codes.length > 1 && !received.has(code)) {
          const q = fresh(
            (
              await delayed([code]).catch((e) => {
                if (fatal(e)) throw e
                return []
              })
            )[0],
          )
          if (q) {
            quotes.set(code, q)
            continue
          }
        }
        if (fatal(failure)) return
        const close = fresh((await daily(code, false)).close)
        if (close) quotes.set(code, close)
      } catch (e) {
        if (fatal(e)) {
          pending.length = 0
          failure = e
        } else if (!failure && e instanceof ProviderError && e.status === 403) {
          failure = e
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, pending.length) }, recover))
  if (!quotes.size && failure) throw failure
  return codes.flatMap((code) => quotes.get(code) ?? [])
}

async function prices(codes: string[]) {
  const milan = codes.filter((code) => code.endsWith('.MI'))
  if (!milan.length) return eodPrices(codes)
  // A rejected .MI symbol must not invalidate the batch for other exchanges.
  const others = codes.filter((code) => !code.endsWith('.MI'))
  let failure: unknown
  const [listings, regular] = await Promise.all([
    Promise.all(milan.map((code) => milanListing(code).catch(() => null))),
    others.length
      ? eodPrices(others).catch((e) => {
          failure = e
          return []
        })
      : [],
  ])
  const result = new Map(regular.map((q) => [q.code, q]))
  for (const item of listings) if (item?.quote) result.set(item.code, item.quote)
  const missing = milan.filter((code) => !result.has(code))
  if (missing.length && !fatal(failure)) {
    try {
      for (const quote of await eodPrices(missing)) result.set(quote.code, quote)
    } catch (error) {
      failure ??= error
    }
  }
  if (!result.size && failure) throw failure
  return codes.flatMap((code) => result.get(code) ?? [])
}

async function inspect(code: string): Promise<Coverage> {
  const issues: Coverage['issues'] = {}
  function failed(key: keyof Coverage['issues'], e: unknown) {
    if (fatal(e)) throw e
    issues[key] = e instanceof ProviderError ? e.message : 'Risposta non disponibile'
  }
  async function check<T>(key: keyof Coverage['issues'], task: Promise<T>) {
    try {
      return await task
    } catch (e) {
      failed(key, e)
      return null
    }
  }
  const [symbol, exchange] = code.split('.')
  const [real, listing] = await Promise.all([
    check('quote', delayed([code])),
    check(
      'listing',
      load(
        `search/${symbol}`,
        { exchange, limit: '100' },
        900000,
        (data) => parseListings(data, true).find((item) => item.code === code) ?? null,
      ),
    ),
  ])
  const [history, report, events, milan] = await Promise.all([
    check('history', daily(code, true)),
    check('report', statements(code)),
    catalysts(code, load, failed).catch((e) => {
      if (fatal(e)) throw e
      return null
    }),
    milanListing(code),
  ])
  const quote = fresh(real?.[0]) ?? fresh(history?.close)
  if (!quote && (real?.length || history?.close)) issues.quote = 'Prezzo scaduto o data non valida'
  const count = (periods: Period[]) =>
    periods.filter((p) => p.revenue !== null || p.income !== null || p.fcf !== null).length
  return {
    code,
    checkedAt: Date.now(),
    listing,
    milan,
    quote,
    issues,
    history: history ? { count: history.bars.length, last: history.bars.at(-1)?.date ?? null } : null,
    report: report
      ? {
          name: report.name,
          quarterly: count(report.quarterly),
          yearly: count(report.yearly),
          ...(report.statementCode && { statementCode: report.statementCode }),
        }
      : null,
    news: events?.news?.items.length ?? null,
    earnings: events?.earnings?.items.length ?? null,
  }
}

function fundamentals(code: string) {
  return load(`fundamentals/${code}`, {}, 3600000, (data) => {
    const general = row(row(data).General)
    const highlights = historicalRow(row(data).Highlights)
    return {
      report: parseReport(data, code),
      currency: text(general.CurrencyCode),
      cap: num(highlights.MarketCapitalization),
      eps: num(highlights.EarningsShare),
      yieldPct: percent(highlights.DividendYield),
    }
  })
}

async function statements(code: string) {
  const issuer = statementIssuer(code)
  if (!issuer) return (await fundamentals(code)).report
  const venue = code.split('.')[1]
  const item = eulerDirectory(venue).get(code)
  if (!item || item.isin !== issuer.isin || item.currency !== 'EUR') throw new ProviderError(422)
  const { report, currency } = await fundamentals(issuer.code)
  if (
    report.isin !== item.isin ||
    report.exchange !== issuer.code.split('.')[1] ||
    currency !== issuer.unit ||
    report.yearly[0]?.currency !== issuer.currency
  )
    throw new ProviderError(422)
  // Carry both identities. No price-based ratios from the Swiss or London
  // listing; accounts are already denominated in their own reporting units.
  return {
    ...report,
    code,
    exchange: venue,
    statementCode: issuer.code,
    pe: null,
    growth: null,
    margin: null,
    roe: null,
  }
}

// A missing price series must not force us to use a stale close or estimate an
// EPS. Rebuild the whole observation on one source, outside the bulk screener.
export async function recoverObservation(code: string): Promise<Candidate | null> {
  if (!validCode(code) || code.endsWith('.US')) return null
  const venue = code.split('.')[1]
  const item = eulerDirectory(venue).get(code)
  if (!item) return null
  const { report, currency, cap, eps, yieldPct } = await fundamentals(code)
  const to = marketDate(code, Date.now())
  if (
    report.exchange !== venue ||
    report.isin !== item.isin ||
    currency !== 'EUR' ||
    !cap ||
    cap < 0 ||
    eps === null ||
    !sessionDate(report.asOf) ||
    report.asOf > to ||
    Date.parse(to) - Date.parse(report.asOf) > 210 * 86400000
  )
    return null
  const series = await load(
    `eod/${code}`,
    { from: monthsBefore(to, 1), to, period: 'd', order: 'd' },
    900000,
    (data) => {
      if (!Array.isArray(data)) return []
      return data
        .map(row)
        .map((r) => ({ date: sessionDate(r.date), price: estimated(r) ? null : num(r.adjusted_close) }))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7)
    },
  )
  const bars = series.slice(0, 6)
  if (
    bars.length !== 6 ||
    bars.some(
      ({ date, price }) =>
        !date ||
        date > to ||
        [0, 6].includes(new Date(date).getUTCDay()) ||
        !price ||
        price < 0 ||
        price > 1e12,
    ) ||
    new Set(bars.map((b) => b.date)).size !== 6 ||
    series[6]?.date === bars[5].date ||
    Date.parse(to) - Date.parse(bars[0].date) > rules.days * 86400000 ||
    Date.parse(bars[0].date) - Date.parse(bars[5].date) > 10 * 86400000
  )
    return null
  const price = bars[0].price!
  return {
    code,
    isin: item.isin,
    name: item.name,
    sector: item.sector,
    price,
    eps,
    cap,
    yieldPct,
    date: bars[0].date,
    week: (price / bars[5].price! - 1) * 100,
    recoveredBy: 'EODHD',
  }
}

export function marketQuery(input: unknown) {
  const { action, codes, code, venue, country, query, prices: withPrices } = row(input)
  if (action === 'milan' && typeof withPrices === 'boolean') return milanBoard(withPrices)
  if (action === 'usage') return load('user', {}, 10000, parseUsage)
  if (action === 'probeEod' && validCode(code))
    return load(`real-time/${code}`, {}, 0, (data) => parseQuotes(data, [code])[0] ?? null)
  if (action === 'coverage' && validCode(code)) return inspect(code)
  if (action === 'lookup' && validLookup(query))
    return load(`search/${encodeURIComponent(query)}`, { type: 'stock', limit: '100' }, 900000, parseListings)
  if (action === 'catalysts' && validCode(code))
    return catalysts(code, load, (_, e) => {
      if (fatal(e) || (e instanceof ProviderError && e.status === 403)) throw e
    })
  if (action === 'history' && validCode(code)) return daily(code, true).then(({ bars }) => bars)
  if (action === 'session' && validCode(code)) return daily(code, false).then(({ references }) => references)
  if (
    action === 'quotes' &&
    Array.isArray(codes) &&
    codes.length > 0 &&
    codes.length <= 15 &&
    codes.every(validCode) &&
    new Set(codes).size === codes.length
  ) {
    return prices(codes)
  }
  if (action === 'report' && validCode(code)) return statements(code)
  if (
    (action === 'screen' || action === 'screenCoverage') &&
    typeof venue === 'string' &&
    Object.hasOwn(venues, venue)
  ) {
    const filters: [string, string, string | number][] = [['exchange', '=', venue.toLowerCase()]]
    // Filter unusable capitalizations locally so the ticker can still be researched.
    const screen = load(
      'screener',
      { filters: JSON.stringify(filters), sort: 'market_capitalization.desc', limit: '100' },
      900000,
      (d) => parseScreenCoverage(d, venue),
    )
    return action === 'screen' ? screen.then(({ rows }) => rows) : screen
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
