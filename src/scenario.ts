import { stress, total, type Analysis, type Position } from './book.ts'

// Revalue the selected position or its entire sector in EUR, holding FX and quantities fixed.
export function scenario(stats: Analysis, selected: Position, move: number, sector: boolean) {
  const affected = sector ? stats.rows.filter((s) => s.sector === selected.sector) : [selected]
  const exposure = total(affected.map((s) => s.value))
  const impact = total(stress(affected, 'Tutti', move, 0).map((s) => s.impact))
  const nav = stats.nav + impact
  return {
    impact,
    nav,
    change: (impact / stats.nav) * 100,
    before: (exposure / stats.nav) * 100,
    after: ((exposure + impact) / nav) * 100,
    count: affected.length,
  }
}
