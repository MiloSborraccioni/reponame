import { total, type Execution, type Position } from './book.ts'

export type Driver = 'Tutti' | 'Positivi' | 'Negativi'
export function contributions(rows: Position[], day: boolean) {
  const change = (s: Position) => (day ? s.dayEUR : s.pl)
  const positive = rows.filter((s) => (change(s) ?? 0) > 0)
  const negative = rows.filter((s) => (change(s) ?? 0) < 0)
  const sum = (list: Position[]) => total(list.map((s) => change(s)!))
  const gains = sum(positive)
  const losses = sum(negative)
  return {
    groups: { Tutti: rows, Positivi: positive, Negativi: negative },
    missing: rows.filter((s) => change(s) == null).length,
    gains,
    losses,
    share: gains === losses ? 0 : (100 * gains) / (gains - losses),
  }
}

export function cashMonths(trades: Execution[], metric: 'cash' | 'realized' = 'cash') {
  const months = new Map<string, number>()
  for (const t of trades) {
    const month = t.date.slice(0, 7)
    months.set(month, (months.get(month) ?? 0) + t[metric])
  }
  return [...months].sort(([a], [b]) => b.localeCompare(a))
}
