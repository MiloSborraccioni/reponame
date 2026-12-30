import { total, type Position } from './book.ts'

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
