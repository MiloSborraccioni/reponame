import type { Analysis } from './book'
import type ecb from './ecb.json'
import type releases from './news.json'

type Point = { date: string; value: number }
export type Extras = {
  us: { date: string; two: number; ten: number }[]
  tips: Point[]
  eur2: Point[]
  events: { source: 'Fed' | 'BCE'; date: string; projections?: boolean }[]
}

export const daysBetween = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86400000

// Join observations on the trading date, never by index or by carrying a prior close.
export function spread(long: Point[], short: Point[]) {
  const byDate = new Map(short.map((p) => [p.date, p.value]))
  return long.flatMap(({ date, value }) => {
    const other = byDate.get(date)
    return other == null ? [] : [{ date, value: value - other }]
  })
}

// Midrank among earlier observations: a constant history ranks at 50, not 100.
export function percentile(points: Point[]) {
  const last = points.at(-1)
  if (!last || points.length < 2) return null
  const score = points.slice(0, -1).reduce((sum, p) => {
    const delta = last.value - p.value
    return sum + (Math.abs(delta) < 1e-9 ? 0.5 : delta > 0 ? 1 : 0)
  }, 0)
  return Math.round((100 * score) / (points.length - 1))
}

function indicator(name: string, points: Point[], lag: number, unit: '%' | 'pb' | 'fx' = '%') {
  const last = points.at(-1)
  let base = points.at(-lag - 1)
  if (last?.date.length === 7) {
    // An omitted monthly observation must not silently lengthen the comparison.
    const target = new Date(last.date + '-01T00:00Z')
    target.setUTCMonth(target.getUTCMonth() - lag)
    const month = Number.isFinite(+target) ? target.toISOString().slice(0, 7) : null
    base = points.find((p) => p.date === month)
  }
  const delta =
    last && base ? (unit === 'fx' ? last.value / base.value - 1 : last.value - base.value) * 100 : null
  return {
    name,
    last,
    base,
    delta,
    unit,
    percentile: percentile(points),
    first: points[0],
    count: points.length,
  }
}

function inflationRegime(inflation: ReturnType<typeof indicator>) {
  if (!inflation.last) return 'Inflazione non disponibile'
  const gap = inflation.last.value - 2
  const level = gap > 0 ? 'sopra il' : gap < 0 ? 'sotto il' : 'al'
  const d = inflation.delta
  const trend = d == null ? '' : d > 0 ? ', in aumento' : d < 0 ? ', in calo' : ', stabile'
  return `Inflazione ${level} 2%${trend ? trend + ' su 3 mesi' : ''}`
}

export function signals(series: typeof ecb, extras: Extras | null, lag: number) {
  const data = (prefix: string) => series.find((s) => s.key.startsWith(prefix))?.points ?? []
  const eur = data('YC/')
  const fx = data('EXR/D.USD.')
  const policy = data('FM/')
  const inflation = indicator('IPCA euro', data('HICP/'), 3)
  const us = extras?.us.map(({ date, ten }) => ({ date, value: ten })) ?? []
  const two = extras?.us.map(({ date, two }) => ({ date, value: two })) ?? []
  const tips = extras?.tips ?? []
  const breakeven = spread(us, tips)
  const paired = new Set(breakeven.map((p) => p.date))
  const realMove = indicator(
    'TIPS',
    tips.filter((p) => paired.has(p.date)),
    lag,
  ).delta
  const implied = indicator('Break-even USA', breakeven, lag)
  const metrics = [
    inflation,
    indicator('EUR/USD', fx, lag, 'fx'),
    indicator('AAA euro 10A', eur, lag),
    indicator('Euro 10A − 2A', spread(eur, extras?.eur2 ?? []), lag, 'pb'),
    indicator('Treasury 10A', us, lag),
    indicator('USA 10A − 2A', spread(us, two), lag, 'pb'),
    indicator('TIPS 10A', tips, lag),
    implied,
  ].filter((m) => m.last != null)
  return {
    regime: inflationRegime(inflation),
    metrics,
    decomposition:
      realMove != null && implied.delta != null
        ? { real: realMove, inflation: implied.delta, to: implied.last!.date }
        : null,
    policy: indicator('Depositi BCE', policy, 1),
    replay: commonMoves(eur, us, fx, lag),
  }
}

export type Shocks = { euro: number; usa: number; fx: number }

// A replay uses the same start and end dates for all three factors.
function commonMoves(eur: Point[], us: Point[], fx: Point[], lag: number) {
  const usd = new Map(us.map((p) => [p.date, p.value]))
  const rates = new Map(fx.map((p) => [p.date, p.value]))
  const common = eur.filter(({ date }) => usd.has(date) && rates.has(date))
  const last = common.at(-1),
    base = common.at(-lag - 1)
  if (!last || !base) return null
  const shocks: Shocks = {
    euro: (last.value - base.value) * 100,
    usa: (usd.get(last.date)! - usd.get(base.date)!) * 100,
    fx: (rates.get(last.date)! / rates.get(base.date)! - 1) * 100,
  }
  return { from: base.date, to: last.date, shocks }
}

// First-order discount-rate stress. Attribute the interaction to FX so the legs sum exactly.
export function transmission(stats: Analysis, shocks: Shocks, duration: number) {
  const rateEUR = (-duration * shocks.euro) / 10000
  const rateUSD = (-duration * shocks.usa) / 10000
  const fx = (1 + rateUSD) * (1 / (1 + shocks.fx / 100) - 1)
  const rows = stats.rows
    .map(({ symbol, value, currency }) => ({
      symbol,
      impact: value * (currency === 'USD' ? rateUSD + fx : rateEUR),
    }))
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
  const euro = (stats.nav - stats.usd) * rateEUR
  const usa = stats.usd * rateUSD
  const exchange = stats.usd * fx
  return { euro, usa, exchange, impact: euro + usa + exchange, rows }
}

const topics = [
  {
    match: /^monetary policy decisions|issues FOMC statement/i,
    label: 'Tassi',
    weight: 5,
    action: 'Confronta i tassi annunciati con il biennale e verifica il cambio.',
  },
  {
    match: /economic projection|macroeconomic projection|economic outlook/i,
    label: 'Proiezioni',
    weight: 4,
    action: 'Cerca revisioni di crescita e prezzi prima di rivedere i margini.',
  },
  {
    match: /inflation|wage|consumer price/i,
    label: 'Prezzi',
    weight: 4,
    action: 'Verifica se salari e prezzi confermano la tendenza dell’inflazione.',
  },
  {
    match: /minutes|account of the monetary policy/i,
    label: 'Verbali',
    weight: 3,
    action: 'Cerca dissensi sul prossimo intervento e sui rischi per i prezzi.',
  },
]

export function priorities(news: typeof releases, stats: Analysis, now: number) {
  const ranked = news
    .flatMap((item) => {
      const age = (now - Date.parse(item.date)) / 86400000
      const topic = topics.find((t) => t.match.test(item.title))
      if (!topic || !(age >= 0 && age <= 60)) return []
      const weight = stats.nav ? (item.source === 'Fed' ? stats.usd : stats.nav - stats.usd) / stats.nav : 0
      const score = topic.weight + weight - age / 7
      return [{ ...item, title: item.title.replaceAll('&#39;', '’'), topic, score }]
    })
    .sort((a, b) => b.score - a.score)
  return ranked.filter(
    (n, i) =>
      ranked.findIndex((p) => p.link === n.link || (p.topic === n.topic && p.source === n.source)) === i,
  )
}
