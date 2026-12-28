export type Bar = {
  date: string
  adjusted: number
  close: number | null
  volume: number | null
}
export type ChartBar = Bar | { date: string; close: number; volume: number | null; adjusted?: never }

export type Usage = { used: number; limit: number; date: string | null }

// Anchor month ends on the last valid calendar day (31 March → 28/29 February).
export function monthsBefore(date: string, count: number) {
  const d = new Date(date + 'T00:00:00Z')
  const day = d.getUTCDate()
  d.setUTCMonth(d.getUTCMonth() - count + 1, 0)
  d.setUTCDate(Math.min(day, d.getUTCDate()))
  return d.toISOString().slice(0, 10)
}

// Align on actual sessions only. Never forward-fill a closed market or compare
// nominal prices across currencies. Volume baselines use the original venue.
export function trace(
  history: ChartBar[],
  benchmark: ChartBar[] | undefined,
  months: number,
  basis: 'adjusted' | 'close' = 'adjusted',
) {
  if (!history.length) return []
  const value = (bar: ChartBar) => bar[basis] ?? NaN
  const valid = (bar: ChartBar) => Number.isFinite(value(bar)) && value(bar) > 0
  if (!history.every(valid) || (benchmark && !benchmark.every(valid))) return []
  const peers = benchmark && new Map(benchmark.map((bar) => [bar.date, value(bar)]))
  const start = monthsBefore(history.at(-1)!.date, months)
  const sessions = history
    .map((bar, index) => ({ bar, index, other: peers?.get(bar.date) }))
    .filter(({ bar, other }) => bar.date >= start && (!peers || other !== undefined))
  let high = 0
  let loss = 0
  return sessions.map(({ bar, index, other }) => {
    const level = value(bar)
    const change = 100 * (level / value(sessions[0].bar) - 1)
    const comparison = other === undefined ? null : 100 * (other / sessions[0].other! - 1)
    high = Math.max(high, level)
    const drawdown = 100 * (level / high - 1)
    loss = Math.min(loss, drawdown)
    const previous = history.slice(Math.max(0, index - 20), index)
    const average =
      previous.length === 20 && previous.every((b) => b.volume !== null)
        ? previous.reduce((sum, b) => sum + b.volume!, 0) / 20
        : null
    return {
      ...bar,
      level,
      change,
      comparison,
      drawdown,
      loss,
      relativeVolume: average && bar.volume !== null ? bar.volume / average : null,
    }
  })
}
