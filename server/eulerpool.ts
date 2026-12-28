import { calendarDate } from '../src/book.ts'
import { directoryCode } from '../src/listingSearch.ts'
import { marketDate, validCode, venues, type Candidate, type Period, type Report } from '../src/market.ts'
import { eulerDirectory, type Equity } from './directory.ts'
import { recoverObservation, ProviderError } from './eod.ts'
import { opportunities } from '../src/opportunities.ts'

type Row = Record<string, unknown>
type Resource = 'metrics' | 'candles' | 'kpi' | 'cashflowstatement' | 'fundamentals-quarterly'
const row = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {})
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0
const million = (v: unknown) => (number(v) === null ? null : number(Number(v) * 1e6))
const eulerToken = () => process.env.EULERPOOL_API_TOKEN?.trim() || process.env.EULERPOOL_API_KEY?.trim()
export const eulerConfigured = () => !!eulerToken()

export class EulerError extends Error {
  status: number
  constructor(message: string, status = 422) {
    super(`Eulerpool · ${message}`)
    this.status = status
  }
}

const errors: Record<number, string> = {
  401: 'Chiave non riconosciuta. Verifica la chiave Eulerpool in App Secrets.',
  402: 'Quota o piano insufficiente.',
  403: 'Il piano non consente questa richiesta.',
  404: 'Dati non disponibili per questo titolo.',
  429: 'Limite di richieste raggiunto. Controlla la quota prima di riprovare.',
}

// Only the five documented read endpoints, never a URL or an identifier supplied by the browser.
const cache = new Map<string, { expires: number; data: Promise<unknown> }>()
async function load(resource: Resource, item: Equity) {
  const path = `${resource}/${resource === 'candles' ? item.symbol + '?range=1m' : item.isin}`
  const hit = cache.get(path)
  if (hit && hit.expires > Date.now()) return hit.data
  const data = fetch(`https://api.eulerpool.com/api/1/equity/${path}`, {
    headers: { Authorization: `Bearer ${eulerToken()}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
    redirect: 'error',
    cache: 'no-store',
  })
    .then(async (res) => {
      if (!res.ok)
        throw new EulerError(
          `${resource}: ${errors[res.status] ?? 'Servizio non disponibile.'}`,
          res.status === 404 ? 422 : res.status === 429 ? 429 : 502,
        )
      const value: unknown = await res.json()
      if (!value || typeof value !== 'object' || row(value).error)
        throw new EulerError(`${resource}: risposta non valida.`, 502)
      return value
    })
    .catch((e) => {
      cache.delete(path)
      if (e instanceof EulerError) throw e
      throw new EulerError(`${resource}: servizio non raggiungibile o risposta non valida.`, 502)
    })
  if (cache.size >= 128) cache.delete(cache.keys().next().value!)
  cache.set(path, { data, expires: Date.now() + 900000 })
  return data
}

function matches(r: Row, item: Equity) {
  return (
    (!r.isin || r.isin === item.isin) &&
    (!r.ticker || r.ticker === item.symbol || r.ticker === item.symbol.split('.')[0]) &&
    (!r.currency || r.currency === item.currency)
  )
}

function metricsFor(item: Equity, raw: unknown) {
  const metrics = row(raw)
  if (metrics.isin !== item.isin || metrics.currency !== item.currency || !matches(metrics, item))
    throw new EulerError('ISIN, ticker o valuta non coerenti con il listino selezionato.')
  return {
    pe: number(row(metrics.valuation).pe),
    cap: million(row(metrics.valuation).marketCap),
    eps: number(row(metrics.perShare).eps),
    yieldPct: number(row(metrics.perShare).dividendYield),
  }
}

export function eulerCandidate(item: Equity, metrics: unknown, candles: unknown, today: string): Candidate {
  const { cap, eps, yieldPct } = metricsFor(item, metrics)
  if (!cap || cap < 0) throw new EulerError('Capitalizzazione non disponibile.')
  if (!Array.isArray(candles)) throw new EulerError('Serie giornaliera non disponibile.')
  // Ignore a provisional latest bar but never skip an unfinished session inside
  // the comparison. Allow holiday weeks, not a month of sporadic trades.
  const sorted = candles.map(row).sort((a, b) => String(b.date).localeCompare(String(a.date)))
  const start = sorted[0]?.final === false ? 1 : 0
  const sessions = sorted.slice(start, start + 6)
  const last = sessions[0]
  if (
    sessions.length !== 6 ||
    !calendarDate(last.date) ||
    sessions.some(
      (r) =>
        r.final !== true ||
        !calendarDate(r.date) ||
        r.date > today ||
        [0, 6].includes(new Date(r.date).getUTCDay()) ||
        r.currency !== 'EUR' ||
        !matches(r, item) ||
        !positive(r.adjusted_close),
    ) ||
    new Set(sessions.map((r) => r.date)).size !== 6 ||
    sorted[start + 6]?.date === sessions[5].date ||
    Date.parse(last.date) - Date.parse(String(sessions[5].date)) > 10 * 86400000
  )
    throw new EulerError('Servono sei chiusure rettificate definitive e distinte in EUR sul listino.')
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

function periods(raw: unknown, item: Equity, today: string) {
  if (!Array.isArray(raw)) throw new EulerError('Serie contabile non disponibile.')
  return raw
    .map(row)
    .filter(
      (r) => calendarDate(r.period) && r.period <= today && r.estimated !== true && r.isEstimate !== true,
    )
    .sort((a, b) => String(b.period).localeCompare(String(a.period)))
    .map((r) => {
      if (!matches(r, item)) throw new EulerError('Valuta o identità discordante tra i prospetti.')
      return { ...r, period: String(r.period) } as Row & { period: string }
    })
}

// KPI uses currency units, while the statement series uses millions. Reconcile
// the starting net income before combining cash and profit from separate feeds.
function cashScale(income: number | null, flow?: Row) {
  const start = number(flow?.netIncomeStartingLine)
  if (!start || !income) return null
  return [1e6, 1].find((scale) => Math.abs((start * scale) / income - 1) <= 0.02) ?? null
}

export function eulerReport(
  item: Equity,
  metrics: unknown,
  bundle: unknown,
  cash: unknown,
  quarters: unknown,
  today: string,
): Report {
  const data = row(bundle)
  if (data.isin !== item.isin || !matches(data, item))
    throw new EulerError('ISIN del bilancio non verificato.')
  const flows = periods(cash, item, today)
  const annual = periods(data.kpi, item, today).slice(0, 8)
  const yearly = annual.map((r): Period => {
    if (r.currency !== item.currency)
      throw new EulerError(`Valuta di bilancio non verificabile in ${item.currency}.`)
    const income = number(r.netIncome)
    const matches = flows.filter((f) => f.period === r.period)
    const flow = matches.length === 1 ? matches[0] : undefined
    const scale = cashScale(income, flow)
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
  if (!yearly.length) throw new EulerError('Nessun esercizio storico disponibile.')
  const quarterly = periods(quarters, item, today)
    .slice(0, 8)
    .map((r): Period => ({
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
  return {
    code: directoryCode(item),
    name: item.name,
    isin: item.isin,
    exchange: directoryCode(item).split('.')[1],
    asOf: today,
    source: 'Eulerpool',
    pe: metrics === null ? null : metricsFor(item, metrics).pe,
    growth: null,
    roe: null,
    margin: null,
    yearly,
    quarterly,
  }
}

export async function eulerQuery(input: unknown) {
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
    (action !== 'eulerScreen' && action !== 'eulerReport')
  )
    throw new EulerError('Richiesta non valida.', 400)
  const item = eulerDirectory(code.split('.')[1]).get(code)
  if (!item) throw new EulerError('Quotazione non identificata in modo univoco nel catalogo.', 400)
  const today = marketDate(code, Date.now())
  if (action === 'eulerScreen') {
    let candidate: Candidate | undefined
    let failure: EulerError | undefined
    try {
      const metrics = await load('metrics', item)
      metricsFor(item, metrics)
      candidate = eulerCandidate(item, metrics, await load('candles', item), today)
      const { excluded } = opportunities([candidate], code.split('.')[1], today)
      if (!excluded.stale && !excluded.missing && !excluded.invalid) return candidate
    } catch (e) {
      if (!(e instanceof EulerError) || e.status !== 422) throw e
      failure = e
    }
    if (process.env.EODHD_API_TOKEN?.trim()) {
      try {
        const observation = await recoverObservation(code)
        if (observation) return observation
      } catch (e) {
        if (e instanceof ProviderError && [401, 402, 403, 429].includes(e.status))
          throw new EulerError(`Recupero interrotto. ${e.message}`, e.status === 429 ? 429 : 502)
      }
    }
    if (candidate) return candidate
    throw failure
  }
  const metrics = await load('metrics', item).catch((e) => {
    if (e instanceof EulerError && e.status === 422) return null
    throw e
  })
  if (metrics !== null) metricsFor(item, metrics)
  const bundle = await load('kpi', item)
  // A missing supplementary series must not erase the issuer's annual accounts.
  // Preserve quota, authorization and identity failures as errors.
  const optional = (resource: Resource) =>
    load(resource, item).catch((e) => {
      if (e instanceof EulerError && e.status === 422) return []
      throw e
    })
  const [cash, quarters] = await Promise.all([
    optional('cashflowstatement'),
    optional('fundamentals-quarterly'),
  ])
  return eulerReport(item, metrics, bundle, cash, quarters, today)
}
