import type ecb from './ecb.json'

export type MacroSeries = (typeof ecb)[number]

// One step per published observation, not per calendar day. In particular the
// deposit series can have years between two consecutive rate changes.
export function historyTrace({ key, points }: MacroSeries) {
  const values = points.map((p) => p.value)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const steps = key.startsWith('FM/')
  const dots = points.map(({ date, value }, i) => ({
    date,
    value,
    i,
    x: points.length === 1 ? 50 : (100 * i) / (points.length - 1),
    y: high === low ? 50 : 10 + (80 * (high - value)) / (high - low),
  }))
  const path = dots.map(({ x, y }, i) => (!i ? `M${x} ${y}` : steps ? `H${x}V${y}` : `L${x} ${y}`)).join('')
  return {
    dots,
    path,
    low: dots[values.indexOf(low)],
    high: dots[values.indexOf(high)],
    ticks: high === low ? [50] : [10, 30, 50, 70, 90],
  }
}

export function nearestObservation(fraction: number, count: number) {
  return Math.round(Math.min(1, Math.max(0, fraction)) * (count - 1))
}

// stats.usd is already expressed in euros. Apply only the inverse FX move
// to that exposure, without revaluing the book or assuming past holdings.
export function usdTranslation(exposure: number, base: number, selected: number) {
  if (base <= 0 || selected <= 0) return null
  return exposure * (base / selected - 1)
}
