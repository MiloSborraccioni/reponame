import { calendarDate, total } from './book.ts'
import { marketData } from './marketData.ts'
import { validCode } from './market.ts'
import type { Bar } from './priceHistory.ts'

export const basketLimit = 15
type Price = Pick<Bar, 'date' | 'adjusted'>
type FX = { date: string; value: number }

export async function histories(codes: string[], signal: AbortSignal) {
  if (
    !codes.length ||
    codes.length > basketLimit ||
    !codes.every(validCode) ||
    new Set(codes).size !== codes.length
  )
    throw Error('Verifica i codici di mercato del paniere.')
  const series: Price[][] = []
  // Sequential: stop consuming quota on the first failure or cancellation.
  for (const code of codes) {
    signal.throwIfAborted()
    try {
      const prices = await marketData<Price[]>({ action: 'history', code }, signal)
      if (!Array.isArray(prices) || prices.length < 41) throw Error('Meno di 41 chiusure.')
      series.push(prices.slice(-1800))
    } catch (e) {
      throw Error(`${code} · ${(e as Error).message}`)
    }
  }
  return series
}

// No forward filling: each return spans exactly the same interval for every asset.
export function align(series: Price[][], usd: boolean[], fx: FX[] | null, limit: number) {
  const rates = new Map(fx?.map((p) => [p.date, p.value]))
  const prices = series.map((bars, i) => {
    const map = new Map<string, number>()
    for (const { date, adjusted } of bars) {
      const rate = usd[i] && fx ? rates.get(date) : 1
      if (
        calendarDate(date) &&
        rate &&
        rate > 0 &&
        Number.isFinite(rate) &&
        Number.isFinite(adjusted) &&
        adjusted > 0
      )
        map.set(date, adjusted / rate)
    }
    return map
  })
  const dates = [...prices[0].keys()]
    .filter((d) => prices.every((map) => map.has(d)))
    .sort()
    .slice(-1 - limit)
  if (dates.length < 41)
    throw Error(`Solo ${dates.length} chiusure comuni su 41 necessarie. Rivedi il paniere o il cambio.`)
  const days = (Date.parse(dates.at(-1)!) - Date.parse(dates[0])) / 86400000
  if (
    days > dates.length * 2 ||
    dates.slice(1).some((d, i) => Date.parse(d) - Date.parse(dates[i]) > 7 * 86400000)
  )
    throw Error('Serie troppo discontinue per stimare il rischio per seduta.')
  const returns = prices.map((map) => dates.slice(1).map((d, i) => map.get(d)! / map.get(dates[i])! - 1))
  if (returns.some((r) => r.some((x) => !Number.isFinite(x) || x <= -1 || x > 5)))
    throw Error('Salto di prezzo anomalo: verifica le serie rettificate.')
  return { dates, returns }
}

function centered(xs: number[]) {
  const mean = total(xs) / xs.length
  return xs.map((x) => x - mean)
}

function dot(a: number[], b: number[]) {
  return total(a.map((x, i) => x * b[i]))
}

export function correlations(returns: number[][]) {
  const rows = returns.map(centered)
  const norms = rows.map((r) => Math.sqrt(dot(r, r)))
  return rows.map((a, i) =>
    rows.map((b, j) =>
      norms[i] && norms[j] ? Math.min(1, Math.max(-1, dot(a, b) / (norms[i] * norms[j]))) : null,
    ),
  )
}

// Connected components: two members may be linked through a third holding.
export function clusters(matrix: (number | null)[][], threshold: number) {
  const seen = new Set<number>()
  const groups: number[][] = []
  matrix.forEach((_, i) => {
    if (seen.has(i)) return
    const group = [i]
    seen.add(i)
    for (const member of group) {
      matrix[member].forEach((rho, j) => {
        if (rho !== null && rho >= threshold && !seen.has(j)) {
          seen.add(j)
          group.push(j)
        }
      })
    }
    if (group.length > 1) groups.push(group)
  })
  return groups
}

export function risk(returns: number[][], values: number[], confidence: number) {
  const nav = total(values)
  const weights = values.map((v) => v / nav)
  const daily = returns[0].map((_, i) =>
    dot(
      weights,
      returns.map((r) => r[i]),
    ),
  )
  const residuals = centered(daily)
  const volatility = Math.sqrt((252 * dot(residuals, residuals)) / (daily.length - 1))
  // Nearest-rank loss VaR and integral of the empirical quantile over the upper tail.
  const losses = daily.map((x) => -x).sort((a, b) => b - a)
  const mass = ((100 - confidence) * daily.length) / 100
  const whole = Math.floor(mass)
  const es = (total(losses.slice(0, whole)) + (mass - whole) * losses[whole]) / mass
  const varLoss = losses[whole]
  // Split fractional tail mass equally over ties at the cutoff; using the
  // portfolio's tail dates makes the security-level ES contributions additive.
  const worse = losses.filter((x) => x > varLoss).length
  const tie = (mass - worse) / losses.filter((x) => x === varLoss).length
  const tail = daily.map((r) => (-r > varLoss ? 1 : -r === varLoss ? tie : 0))
  const contributions = returns.map((asset, i) => ({
    volatility: volatility
      ? (weights[i] * dot(centered(asset), residuals) * 252) / ((daily.length - 1) * volatility)
      : null,
    es: (-values[i] * dot(asset, tail)) / mass,
  }))

  let peak = 0,
    from = 0,
    low = 0,
    drawdown = 0
  const log = [0]
  for (const r of daily) {
    const i = log.length
    log.push(log[i - 1] + Math.log1p(r))
    if (log[i] >= log[peak]) peak = i
    const drop = Math.expm1(log[i] - log[peak])
    if (drop < drawdown) {
      drawdown = drop
      from = peak
      low = i
    }
  }
  const recovery = log.findIndex((x, i) => i > low && x >= log[from] - 1e-12)
  return { nav, daily, volatility, varLoss, es, mass, drawdown, from, low, recovery, contributions }
}

export const percentiles = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95]

// Fixed random stream for comparable scenarios. Sample the portfolio, not
// independent stocks: a historical draw thus preserves cross-sectional dependence.
export function simulate(vol: number, daily?: number[]) {
  let seed = 72841
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296
  const sigma = vol / Math.sqrt(252)
  const paths = new Float64Array(1000).fill(1)
  const points = [percentiles.map(() => 0)]
  for (let day = 1; day <= 126; day++) {
    for (let i = 0; i < paths.length; i++) {
      paths[i] *= daily
        ? 1 + daily[Math.floor(random() * daily.length)]
        : Math.exp(
            sigma * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()) -
              (sigma * sigma) / 2,
          )
    }
    if (day % 7 === 0) {
      const sorted = paths.slice().sort()
      points.push(percentiles.map((p) => sorted[p * 10 - 1] - 1))
    }
  }
  return points
}

export type Exposure = { share?: number; beta?: number }

export function factors(values: number[], inputs: Exposure[], shock: number) {
  const sum = (fn: (e: Exposure) => number) => total(values.map((v, i) => v * fn(inputs[i])))
  return {
    mapped: sum((e) => Number(e.share !== undefined)),
    regional: sum((e) => (e.share ?? 0) / 100),
    sensitive: sum((e) => Number(e.beta !== undefined)),
    impact: sum((e) => ((e.beta ?? 0) * shock) / 100),
  }
}
