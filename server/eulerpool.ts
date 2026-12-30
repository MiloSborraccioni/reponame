import { calendarDate } from '../src/book.ts'
import { validIsin } from '../src/isin.ts'
import { directoryCode } from '../src/listingSearch.ts'
import {
  marketDate,
  statementLimits,
  validCode,
  venues,
  type Candidate,
  type Period,
  type Quote,
  type Report,
} from '../src/market.ts'
import { eulerDirectory, type Equity } from './directory.ts'
import { estimated, historicalRow, recoverObservation, ProviderError } from './eod.ts'
import { opportunities, rules } from '../src/opportunities.ts'
import { eodToken, eulerToken } from './credentials.ts'
import { groupByClose } from './statementArchive.ts'
import { regularTime } from '../src/marketHours.ts'
import { monthsBefore, type Bar } from '../src/priceHistory.ts'

type Row = Record<string, unknown>
type Resource = 'metrics' | 'candles' | 'kpi' | 'cashflowstatement' | 'fundamentals-quarterly'
type Endpoint = Resource | 'last-trade' | 'quotes/latest'
const row = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {})
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0
const million = (v: unknown) => (number(v) === null ? null : number(Number(v) * 1e6))
export const eulerConfigured = () => !!eulerToken()

export class EulerError extends Error {
  status: number
  constructor(
    message: string,
    status = 422,
    readonly providerStatus?: number,
  ) {
    super(`Eulerpool · ${message}`)
    this.status = status
  }
}

class Unavailable extends EulerError {}
class IdentityMismatch extends EulerError {}

const errors: Record<number, string> = {
  401: 'Chiave non riconosciuta. Verifica la chiave Eulerpool in App Secrets.',
  402: 'Quota o credito insufficiente. Verifica la fatturazione.',
  403: 'Il piano non consente questa richiesta.',
  404: 'Dati non disponibili per questo titolo.',
  429: 'Limite di richieste raggiunto. Controlla la quota prima di riprovare.',
}

// Some plans signal exhausted credits in a 403 or in a JSON error envelope.
// Classify the failure locally; never forward provider text or the request URL.
export function blockingStatus(detail: string) {
  if (/insufficient_quota|billing_hard_limit_reached/i.test(detail)) return 402
  if (/plan_or_tier_required|subscription_required|permission_denied/i.test(detail)) return 403
  if (/rate[\s_-]*limit|too many requests/i.test(detail)) return 429
  if (/quota|credits?/i.test(detail)) return 402
  if (/limit exceeded|\b429\b/i.test(detail)) return 429
  if (/unauthori[sz]ed|invalid[_ -]?(?:api[_ -]?)?key|\b401\b/i.test(detail)) return 401
  if (/payment required|\b402\b/i.test(detail)) return 402
  if (/forbidden|access[_ -]denied|\b403\b/i.test(detail)) return 403
}

const denial = (status: number) => [401, 402, 403, 429].includes(status)

function providerError(resource: Endpoint, status: number, httpStatus = status) {
  // The body can distinguish a quota issue from an entitlement failure.
  // Preserve the actual HTTP denial for callers, and the diagnosis separately.
  const Failure = denial(status) ? EulerError : Unavailable
  const code = denial(httpStatus) ? httpStatus : status
  return new Failure(
    `${resource}: ${errors[status] ?? 'Servizio non disponibile.'}`,
    code === 404 ? 422 : denial(code) || code === 503 || code === 504 ? code : 502,
    status,
  )
}

async function request(resource: Endpoint, path: string) {
  try {
    const area = resource === 'last-trade' || resource === 'quotes/latest' ? 'market' : 'equity'
    const res = await fetch(`https://api.eulerpool.com/api/1/${area}/${path}`, {
      headers: { Authorization: `Bearer ${eulerToken()}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
      cache: 'no-store',
    })
    if (!res.ok) {
      if ([401, 402].includes(res.status)) throw providerError(resource, res.status)
      const detail = await res.text().catch(() => '')
      throw providerError(resource, blockingStatus(detail) ?? res.status, res.status)
    }
    const value: unknown = await res.json()
    const { error, message, status, statusCode, code, success } = row(value)
    const blocked = blockingStatus(JSON.stringify({ error, message, status, statusCode, code }))
    if (blocked) throw providerError(resource, blocked)
    if (
      !value ||
      typeof value !== 'object' ||
      error ||
      status === 'error' ||
      success === false ||
      [status, statusCode, code].some((v) => /^[45]\d\d$/.test(String(v)))
    )
      throw new Unavailable(`${resource}: risposta non valida.`, 502)
    return value
  } catch (e) {
    if (e instanceof EulerError) throw e
    throw new Unavailable(`${resource}: servizio non raggiungibile o risposta non valida.`, 502)
  }
}

// Only catalog identifiers; never accept an upstream URL from the browser.
const cache = new Map<string, { expires: number; data: Promise<unknown> }>()
async function load(
  resource: Resource,
  item: Equity,
  mode: 'cached' | 'fresh' = 'cached',
  range: '1m' | '5y' = '1m',
) {
  const path = `${resource}/${resource === 'candles' ? `${item.symbol}?range=${range}` : item.isin}`
  if (mode === 'fresh') return request(resource, path)
  const hit = cache.get(path)
  if (hit && hit.expires > Date.now()) return hit.data
  const data = request(resource, path).catch((e) => {
    cache.delete(path)
    throw e
  })
  if (cache.size >= 128) cache.delete(cache.keys().next().value!)
  cache.set(path, { data, expires: Date.now() + 900000 })
  return data
}

async function supplement(
  resource: 'metrics' | 'cashflowstatement' | 'fundamentals-quarterly',
  item: Equity,
) {
  try {
    return await load(resource, item)
  } catch (e) {
    if (e instanceof Unavailable) return null
    throw e
  }
}

function verifyIdentity(r: Row, item: Equity) {
  const conflicts = (value: unknown, ...valid: string[]) =>
    value != null && value !== '' && !valid.some((v) => v === value)
  const ticker = item.symbol.split('.')[0]
  if (
    conflicts(r.isin, item.isin) ||
    conflicts(r.ticker, item.symbol, ticker) ||
    conflicts(r.symbol, item.symbol, ticker) ||
    conflicts(r.mic, item.mic) ||
    conflicts(r.currency, item.currency)
  )
    throw new IdentityMismatch('ISIN, ticker, sede o valuta non coerenti con il listino selezionato.')
}

function listing(code: string) {
  if (!validCode(code)) throw new EulerError('Codice del listino non valido.', 400)
  const item = eulerDirectory(code.split('.')[1]).get(code)
  if (!item || directoryCode(item) !== code || !validIsin(item.isin))
    throw new EulerError('Quotazione non identificata in modo univoco nel catalogo.', 400)
  return item
}

function tradeTime(r: Row) {
  // Both clocks may be present; the seconds field may omit subsecond precision.
  const seconds = number(r.timestamp)
  const timestamp = r.ts === undefined && seconds !== null ? seconds * 1000 : number(r.ts)
  if (
    timestamp === null ||
    !Number.isSafeInteger(timestamp) ||
    (r.timestamp !== undefined && seconds !== Math.floor(timestamp / 1000) && seconds !== timestamp / 1000)
  )
    throw new EulerError('Timestamp dello scambio non valido o discordante.')
  const age = Date.now() - timestamp
  if (age < -3000) throw new EulerError('Orario dello scambio nel futuro.')
  if (age > 900000) throw new EulerError('Ultimo scambio più vecchio di 15 minuti.')
  return timestamp
}

function tradeSession(r: Row, timestamp: number, code: string): NonNullable<Quote['session']> {
  const us = code.endsWith('.US')
  // Classify the print using the venue's own window, not the request time.
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: us ? 'America/New_York' : 'Europe/Rome',
    weekday: 'short',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const local = Object.fromEntries(clock.formatToParts(timestamp).map(({ type, value }) => [type, value]))
  const minute = Number(local.hour) * 60 + Number(local.minute)
  const month = Number(local.month)
  const day = Number(local.day)
  const unknown = new EulerError('Seduta dello scambio non verificabile per questo listino.')
  if (local.weekday === 'Sat' || local.weekday === 'Sun') throw unknown
  let extended = r.extendedHours === true || r.extended_hours === true
  for (const session of [r.session, r.ms, r.marketState, r.market_state]) {
    if (session === undefined || session === 'open' || session === 'regular' || session === 'REGULAR')
      continue
    if (
      typeof session !== 'string' ||
      !['extended-hours', 'pre-market', 'post-market', 'PRE', 'POST'].includes(session)
    )
      throw unknown
    extended = true
  }
  if (!us) {
    if (extended || !regularTime(code, timestamp)) throw unknown
    return 'open'
  }
  if (minute < 4 * 60 || minute >= 20 * 60) throw unknown
  const earlyClose =
    (month === 11 && local.weekday === 'Fri' && day >= 23 && day <= 29) ||
    (month === 7 && day === 3) ||
    (month === 12 && day === 24)
  return extended || minute < 9 * 60 + 30 || minute >= (earlyClose ? 13 : 16) * 60 ? 'extended-hours' : 'open'
}

export async function eulerTrade(code: string): Promise<Quote> {
  if (!eulerConfigured()) throw new EulerError('Configura EULERPOOL_API_TOKEN in App Secrets.', 503)
  const item = listing(code)
  const r = row(await request('last-trade', `last-trade/${item.symbol}`))
  if (r.source === 'eulerpool-daily-close')
    throw new EulerError('Disponibile solo la chiusura giornaliera, non uno scambio intraday.')
  const venue = code.split('.')[1]
  const us = venue === 'US'
  const usFeed = us && (r.source === 'live' || r.source === 'eulerpool')
  if (!usFeed && r.source !== 'eulerpool-realtime')
    throw new EulerError('Fonte intraday non verificabile per questo listino.')

  verifyListing(r, item, code, { optionalCurrency: usFeed })
  const price = number(r.price)
  if (price === null || price <= 0 || price > 1e12) throw new EulerError('Prezzo dello scambio non valido.')
  const timestamp = tradeTime(r)
  const session = tradeSession(r, timestamp, code)
  return { code, isin: item.isin, price, previous: null, timestamp, session, source: 'Eulerpool' }
}

function verifyListing(
  r: Row,
  item: Equity,
  code: string,
  { optionalCurrency, optionalTicker }: { optionalCurrency?: boolean; optionalTicker?: boolean },
) {
  const venue = code.split('.')[1]
  // A bare ticker or even the same ISIN cannot identify a European cross-list.
  const matches = (value: unknown, ...allowed: string[]) =>
    value === undefined || allowed.some((id) => value === id)
  const markets = [item.mic, item.market, venue, item.symbol.split('.')[1] ?? 'US']
  if (
    (r.ticker !== item.symbol && !(optionalTicker && r.ticker === undefined)) ||
    !matches(r.symbol, item.symbol) ||
    !matches(r.code, code, item.symbol) ||
    !matches(r.isin, item.isin) ||
    !matches(r.mic, item.mic) ||
    ![r.exchange, r.venue, r.market].every((id) => matches(id, ...markets)) ||
    !matches(r.feed, ...(venue === 'US' ? ['US.SAMPLE'] : markets)) ||
    (r.currency !== item.currency && !(optionalCurrency && r.currency === undefined))
  )
    throw new IdentityMismatch('ISIN, ticker, sede o valuta non coerenti con il listino selezionato.')
}

// A separate, user-requested snapshot. Never return a Quote: neither recency
// nor permission to read Latest establishes a live-feed entitlement.
export async function eulerLatest(code: string) {
  const item = listing(code)
  if (!eulerConfigured()) throw new EulerError('Configura EULERPOOL_API_TOKEN in App Secrets.', 503)
  const data = row(await request('quotes/latest', `quotes/latest?stocks=${encodeURIComponent(item.symbol)}`))
  if (!Object.hasOwn(data, item.symbol))
    throw new EulerError('Nessuna quotazione sulla sede richiesta. Eventuale listino predefinito escluso.')
  const r = row(data[item.symbol])
  // Latest may omit currency. Preserve its provenance instead of treating
  // the catalog currency as a confirmation from the market feed.
  verifyListing(r, item, code, { optionalCurrency: true })
  const price = number(r.price)
  if (price === null || price <= 0 || price > 1e12 || estimated(r))
    throw new EulerError('Prezzo assente, stimato o non valido.')
  const seconds = number(r.timestamp)
  const timestamp = Number(seconds) * 1000
  const checkedAt = Date.now()
  if (
    !Number.isSafeInteger(seconds) ||
    timestamp <= 0 ||
    timestamp > checkedAt ||
    (r.ts !== undefined && r.ts !== timestamp)
  )
    throw new EulerError('Timestamp non valido: attesi secondi Unix non futuri.')
  return {
    source: 'Eulerpool · Quotes Latest',
    code,
    ticker: item.symbol,
    currency: item.currency,
    currencyConfirmed: r.currency === item.currency,
    isin: item.isin,
    price,
    timestamp,
    checkedAt,
    delayed:
      checkedAt - timestamp >= 900000 ||
      r.delayed === true ||
      r.isDelayed === true ||
      positive(r.delay) ||
      /delayed|close/i.test(String(r.source)),
  }
}

const dayMs = 86400000
function candleDate(r: Row, today: string) {
  let date = r.date
  if (r.timestamp != null) {
    const time = number(r.timestamp)
    if (time === null || time <= 0 || time % dayMs !== 0 || time > Date.parse(today))
      throw new EulerError('Timestamp della seduta non valido.')
    const utc = new Date(time).toISOString().slice(0, 10)
    if (date != null && date !== utc) throw new EulerError('Data e timestamp della seduta discordanti.')
    date = utc
  }
  if (!calendarDate(date) || date > today || [0, 6].includes(new Date(date).getUTCDay()))
    throw new EulerError('Data della seduta non valida.')
  return date
}

function bars(item: Equity, candles: unknown, today: string) {
  if (!Array.isArray(candles) || !candles.length)
    throw new EulerError('Serie giornaliera vuota o non disponibile.')
  return candles
    .map((value): Row & { date: string } => {
      const r = row(value)
      verifyIdentity(r, item)
      if (r.code != null && r.code !== item.symbol && r.code !== directoryCode(item))
        throw new IdentityMismatch('Codice della seduta diverso dal listino selezionato.')
      return { ...r, date: candleDate(r, today) }
    })
    .sort((a, b) => b.date.localeCompare(a.date))
}

function historyPrice(value: unknown) {
  const price = number(value)
  return price !== null && price > 0 && price <= 1e12 ? price : null
}

function historyBars(item: Equity, code: string, candles: unknown, today: string) {
  if (!Array.isArray(candles) || !candles.length)
    throw new EulerError('Serie giornaliera vuota o non disponibile.')
  const from = monthsBefore(today, 60)
  type Session = Omit<Bar, 'adjusted'> & { adjusted: number | null }
  const sessions = new Map<string, Session | null>()
  for (const value of candles) {
    const r = row(value)
    // Candles need not echo the native symbol, but must never identify another listing.
    verifyListing(r, item, code, { optionalTicker: true })
    const date = candleDate(r, today)
    if (date < from) continue
    const adjusted = historyPrice(r.adjusted_close)
    const close = historyPrice(r.close)
    // A duplicate stays ambiguous even when one of its rows is provisional.
    if (sessions.has(date) || r.final !== true || estimated(r) || (adjusted === null && close === null)) {
      sessions.set(date, null)
      continue
    }
    const volume = number(r.volume)
    sessions.set(date, {
      date,
      adjusted,
      close,
      volume: volume !== null && volume >= 0 && volume <= Number.MAX_SAFE_INTEGER ? volume : null,
    })
  }
  const history = [...sessions.values()]
    .filter((bar) => bar !== null)
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!history.length) throw new EulerError('Nessuna chiusura definitiva e univoca disponibile.')
  // Use one basis for the entire series, never bridge a missing adjustment with a raw close.
  if (history.every((bar): bar is Bar => bar.adjusted !== null))
    return { basis: 'adjusted' as const, history }
  return {
    basis: 'close' as const,
    history: history.flatMap(({ date, close, volume }) => (close === null ? [] : [{ date, close, volume }])),
  }
}

// Keep the original listing (including secondary listings) and native currency.
// An unfinished bar is useful as context but is never a definitive reference.
export async function eulerSession(code: string) {
  if (!eulerConfigured()) throw new EulerError('Configura EULERPOOL_API_TOKEN in App Secrets.', 503)
  const item = listing(code)
  const today = marketDate(code, Date.now())
  const series = bars(item, await load('candles', item, 'fresh'), today)
  return series.slice(0, 10).map((bar) => {
    const price = number(bar.close)
    const usable =
      bar.currency === item.currency &&
      !estimated(bar) &&
      price !== null &&
      price > 0 &&
      price <= 1e12 &&
      series.filter((other) => other.date === bar.date).length === 1
    return {
      date: bar.date,
      close: usable && bar.final === true ? price : null,
      ...(usable && bar.final === false && { indicative: price }),
      source: 'Eulerpool' as const,
      isin: item.isin,
    }
  })
}

// Manual diagnostic only: one fresh native-symbol request, no screen, fallback
// or dividend adjustment. Candles need not repeat the exact catalog ISIN.
export async function eulerClose(code: string): Promise<{ price: number; date: string; isin: string }> {
  if (!eulerConfigured()) throw new EulerError('Configura EULERPOOL_API_TOKEN in App Secrets.', 503)
  const item = listing(code)
  const today = marketDate(code, Date.now())
  const sorted = bars(item, await load('candles', item, 'fresh'), today)
  const last = sorted.find((bar) => bar.final !== false)
  if (!last || last.final !== true) throw new EulerError('Nessuna chiusura definitiva disponibile.')
  if (sorted.some((bar) => bar !== last && bar.date === last.date))
    throw new EulerError('Chiusura ambigua: seduta duplicata.')
  if (last.currency !== item.currency) throw new EulerError('Valuta di chiusura non verificabile.')
  if (Date.parse(today) - Date.parse(last.date) > rules.days * dayMs)
    throw new EulerError('Ultima chiusura definitiva troppo datata.')
  const price = number(last.close)
  if (price === null || price <= 0 || price > 1e12) throw new EulerError('Prezzo di chiusura non valido.')
  return { price, date: last.date, isin: item.isin }
}

function metricsFor(item: Equity, raw: unknown) {
  const metrics = row(raw)
  verifyIdentity(metrics, item)
  if (metrics.isin !== item.isin || metrics.currency !== item.currency || estimated(metrics)) return null
  const valuation = historicalRow(metrics.valuation)
  const perShare = historicalRow(metrics.perShare)
  return {
    pe: number(valuation.pe),
    cap: million(valuation.marketCap),
    eps: number(perShare.eps),
    yieldPct: number(perShare.dividendYield),
  }
}

// Use a public reference instrument, independent of the viewer's holdings.
export function eulerProbe() {
  const item = listing('PRY.MI')
  return {
    url: `https://api.eulerpool.com/api/1/equity/metrics/${item.isin}`,
    valid(data: unknown) {
      const metrics = metricsFor(item, data)
      return metrics?.cap != null && metrics.cap > 0
    },
  }
}

export function eulerCandidate(item: Equity, metrics: unknown, candles: unknown, today: string): Candidate {
  const verified = metricsFor(item, metrics)
  if (!verified) throw new EulerError('ISIN o valuta delle metriche non verificabili.')
  const { cap, eps, yieldPct } = verified
  if (!cap || cap < 0) throw new EulerError('Capitalizzazione non disponibile.')
  // Ignore a provisional latest bar but never skip an unfinished session inside
  // the comparison. Allow holiday weeks, not a month of sporadic trades.
  const sorted = bars(item, candles, today)
  const start = sorted[0]?.final === false ? 1 : 0
  const sessions = sorted.slice(start, start + 6)
  const last = sessions[0]
  if (
    sessions.length !== 6 ||
    sessions.some(
      (r) => estimated(r) || r.final !== true || r.currency !== 'EUR' || !positive(r.adjusted_close),
    ) ||
    (start === 1 && sorted[0].date === last.date) ||
    new Set(sessions.map((r) => r.date)).size !== 6 ||
    sorted[start + 6]?.date === sessions[5].date ||
    Date.parse(last.date) - Date.parse(sessions[5].date) > 10 * dayMs
  )
    throw new EulerError('Servono sei chiusure rettificate definitive e distinte in EUR sul listino.')
  // Only the manual close diagnostic uses the unadjusted price.
  if (last.close != null && !positive(last.close)) throw new EulerError('Prezzo di chiusura non valido.')
  const price = Number(last.adjusted_close)
  return {
    code: directoryCode(item),
    isin: item.isin,
    name: item.name,
    sector: item.sector,
    date: last.date,
    price,
    cap,
    eps,
    yieldPct,
    week: (price / Number(sessions[5].adjusted_close) - 1) * 100,
  }
}

type Statement = Row & { period: string }
function periods(raw: unknown, item: Equity, today: string): Statement[] {
  const history: Statement[] = []
  for (const value of Array.isArray(raw) ? raw : [raw]) {
    const r = row(value)
    if (estimated(r) || r.final === false) continue
    verifyIdentity(r, item)
    if (calendarDate(r.period) && r.period <= today) history.push({ ...r, period: r.period })
  }
  return history.sort((a, b) => b.period.localeCompare(a.period))
}

function annualPeriods(bundle: unknown, item: Equity, today: string) {
  const data = row(bundle)
  verifyIdentity(data, item)
  if (data.isin !== item.isin) throw new EulerError('ISIN del bilancio non verificato.')
  const history = estimated(data) || data.final === false ? [] : periods(data.kpi, item, today)
  if (!history.length) throw new EulerError('Nessun esercizio storico disponibile.')
  const annual = history.filter((r) => r.currency === item.currency || data.currency === item.currency)
  if (!annual.length) throw new EulerError('Valuta di bilancio non verificabile.')
  return annual
}

// Reconcile the cash fields directly when available. The opening profit
// in a cash-flow statement can differ from profit attributable to owners.
function cashScale(kpi: Row, flow?: Row) {
  const scales = [1e6, 1]
  const fields = ['netOperatingCashFlow', 'fcf']
  const shared = fields.filter((key) => number(kpi[key]) !== null && number(flow?.[key]) !== null)
  const consistent = (scale: number) =>
    shared.every((key) => {
      const a = Number(kpi[key]),
        b = Number(flow?.[key]) * scale
      return Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 0.000001
    })
  if (shared.length === 2 && shared.every((key) => kpi[key] !== 0)) return scales.find(consistent) ?? null
  const income = number(kpi.netIncome)
  const start = number(flow?.netIncomeStartingLine)
  if (!start || !income) return null
  return scales.find((scale) => consistent(scale) && Math.abs((start * scale) / income - 1) <= 0.02) ?? null
}

export function eulerReport(
  item: Equity,
  metrics: unknown,
  bundle: unknown,
  cash: unknown,
  quarters: unknown,
  today: string,
): Report {
  return buildReport(
    item,
    metricsFor(item, metrics)?.pe ?? null,
    annualPeriods(bundle, item, today),
    periods(cash, item, today),
    periods(quarters, item, today),
    today,
  )
}

function buildReport(
  item: Equity,
  pe: number | null,
  annual: Statement[],
  flows: Statement[],
  quarters: Statement[],
  today: string,
): Report {
  const warnings: string[] = []
  // Keep an ambiguous date as a gap, never promote the preceding year or
  // accept just one side of a duplicate at the archive boundary.
  function observations(rows: Statement[], limit: number) {
    return [...groupByClose(rows, (r) => r.period)].slice(0, limit).map(([period, matches]): Statement => {
      if (matches.length === 1) return matches[0]
      const warning = 'Chiusure duplicate: importi non utilizzabili.'
      if (!warnings.includes(warning)) warnings.push(warning)
      return { period }
    })
  }
  const cashByDate = groupByClose(flows, (r) => r.period)
  const yearly = observations(annual, statementLimits.yearly).map((r): Period => {
    const income = number(r.netIncome)
    const matches = cashByDate.get(r.period) ?? []
    const flow = matches.length === 1 ? matches[0] : undefined
    const scale = cashScale(r, flow)
    const amount = (v: unknown) => (scale && number(v) !== null ? number(Number(v) * scale) : null)
    const debt = number(r.debt),
      liquid = number(r.cashShortTermInvestments)
    return {
      date: r.period,
      currency: item.currency,
      filed: null,
      revenue: number(r.revenue),
      operating: number(r.ebit),
      income,
      assets: number(r.assets),
      equity: number(r.equity),
      netDebt: debt !== null && liquid !== null ? number(debt - liquid) : null,
      operatingCash: amount(flow?.netOperatingCashFlow),
      fcf: amount(flow?.fcf),
    }
  })
  const quarterly = observations(quarters, statementLimits.quarterly).map((r): Period => ({
    date: r.period,
    currency: item.currency,
    filed: null,
    revenue: million(r.revenue),
    operating: million(r.ebit),
    income: million(r.earnings),
    assets: null,
    equity: null,
    netDebt: null,
    operatingCash: null,
    fcf: null,
  }))
  if (yearly.length === 1) warnings.push('Un solo esercizio storico: confronto annuale non disponibile.')
  if (pe === null) warnings.push('P/E non disponibile o non verificabile.')
  if (yearly.some((p) => p.operatingCash === null || p.fcf === null))
    warnings.push('Flussi di cassa incompleti o non riconciliabili con gli esercizi.')
  if (!quarterly.length) warnings.push('Trimestri storici non disponibili.')
  return {
    code: directoryCode(item),
    name: item.name,
    ...(item.sector && { sector: item.sector }),
    isin: item.isin,
    exchange: directoryCode(item).split('.')[1],
    asOf: today,
    source: 'Eulerpool',
    pe,
    growth: null,
    roe: null,
    margin: null,
    yearly,
    quarterly,
    ...(warnings.length ? { warnings } : {}),
  }
}

type EulerHistory = { code: string; isin: string; currency: string } & ReturnType<typeof historyBars>
type EulerResult = { items: Equity[] } | Candidate | Report | EulerHistory

export async function eulerQuery(input: unknown): Promise<EulerResult> {
  if (!eulerConfigured()) throw new EulerError('Configura EULERPOOL_API_TOKEN in App Secrets.', 503)
  const body = row(input)
  const { code, action } = body
  if (
    action === 'eulerCatalog' &&
    Object.keys(body).length === 2 &&
    typeof body.venue === 'string' &&
    Object.hasOwn(venues, body.venue) &&
    body.venue !== 'US'
  )
    return { items: Array.from(eulerDirectory(body.venue).values()) }
  if (
    Object.keys(body).length !== 2 ||
    !validCode(code) ||
    (code.endsWith('.US') && action !== 'eulerReport') ||
    (action !== 'eulerScreen' && action !== 'eulerReport' && action !== 'eulerHistory')
  )
    throw new EulerError('Richiesta non valida.', 400)
  const item = listing(code)
  const today = marketDate(code, Date.now())
  if (action === 'eulerHistory') {
    const candles = await load('candles', item, 'cached', '5y')
    return { code, isin: item.isin, currency: item.currency, ...historyBars(item, code, candles, today) }
  }
  if (action === 'eulerScreen') {
    let candidate: Candidate | undefined
    let failure: EulerError | undefined
    try {
      const metrics = await load('metrics', item)
      if (!metricsFor(item, metrics)) throw new EulerError('ISIN o valuta delle metriche non verificabili.')
      candidate = eulerCandidate(item, metrics, await load('candles', item), today)
      const { excluded } = opportunities([candidate], code.split('.')[1], today)
      if (!excluded.stale && !excluded.missing && !excluded.invalid) return candidate
    } catch (e) {
      if (
        !(e instanceof EulerError) ||
        e instanceof IdentityMismatch ||
        ![422, 502, 503, 504].includes(e.status)
      )
        throw e
      failure = e
    }
    if (eodToken()) {
      try {
        const observation = await recoverObservation(code)
        if (observation) return observation
      } catch (e) {
        if (e instanceof ProviderError && denial(e.status))
          throw new EulerError(`Recupero interrotto. ${e.message}`, e.status)
      }
    }
    if (candidate) return candidate
    throw failure
  }
  // Validate each response before spending another request. Only the annual
  // accounts are required; quota, authentication and identity errors must stop here.
  const pe = metricsFor(item, await supplement('metrics', item))?.pe ?? null
  const annual = annualPeriods(await load('kpi', item), item, today)
  const flows = periods(await supplement('cashflowstatement', item), item, today)
  const quarters = periods(await supplement('fundamentals-quarterly', item), item, today)
  return buildReport(item, pe, annual, flows, quarters, today)
}
