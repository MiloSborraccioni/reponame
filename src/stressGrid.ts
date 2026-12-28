import { stress, total, type Position } from './book.ts'

// Use the same summation order as the per-position table, including at rounding boundaries.
export function stressImpact(rows: Position[], sector: string, shock: number, usd: number) {
  const positions = stress(rows, sector, shock, usd).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
  return total(positions.map((s) => s.impact))
}

// Screen coordinates are percentages of the plot, with a stronger dollar at the top.
export function stressPoint(x: number, y: number) {
  const clamp = (n: number) => Math.min(100, Math.max(0, n))
  return { shock: Math.round(clamp(x) * 1.2) - 60, usd: 30 - Math.round(clamp(y) * 0.6) }
}

export function stressGrid(rows: Position[], sector: string) {
  const min = stressImpact(rows, sector, -60, -30)
  const max = stressImpact(rows, sector, 60, 30)
  if (min === max) return null

  // The price × FX model is linear along either axis when the other is fixed.
  // Solve along the stronger axis (u), so even a single-currency book is well conditioned.
  const topLeft = stressImpact(rows, sector, -60, 30)
  const bottomRight = stressImpact(rows, sector, 60, -30)
  const low = Math.min(topLeft, bottomRight)
  const high = Math.max(topLeft, bottomRight)
  function point(u: number, v: number) {
    const [x, y] = topLeft > bottomRight ? [v, u] : [u, v]
    return [100 * x, 100 * (1 - y)]
  }

  function contour(level: number) {
    // Clip the curve to its true intersections with the four edges.
    const start = level > high ? (level - high) / (max - high) : 0
    const end = level < low ? (level - min) / (low - min) : 1
    function solve(v: number) {
      const a = min + (low - min) * v
      const b = high + (max - high) * v
      return (level - a) / (b - a)
    }
    const line = Array.from({ length: 25 }, (_, i) => {
      const v = start + ((end - start) * i) / 24
      return point(solve(v), v)
    })
    // Close the fill toward the corresponding gain/loss corner, never across the curve.
    const edges =
      level < 0
        ? [point(0, end), point(0, 0), point(solve(start), 0)]
        : [point(solve(end), 1), point(1, 1), point(1, start)]
    return { level, line, edges }
  }

  const step = Math.max(-min, max) / 24
  const bands = []
  for (let i = 1; i < 24; i++) {
    if (-i * step > min) bands.push(contour(-i * step))
    if (i * step < max) bands.push(contour(i * step))
  }
  return { zero: contour(0).line, bands, step }
}
