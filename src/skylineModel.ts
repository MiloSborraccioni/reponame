import type { Position } from './book.ts'

export type SkylineMetric = 'weight' | 'pl'
export const districtSize = 12

export function skylineLayout(rows: Position[], metric: SkylineMetric, selected?: string) {
  const size = (s: Position) => Math.abs(s[metric])
  const ranked = [...rows].sort((a, b) => size(b) - size(a))
  const index = Math.max(
    0,
    ranked.findIndex((s) => s.id === selected),
  )
  const start = index - (index % districtSize)
  const district = ranked.slice(start, start + districtSize)
  const peak = district.length && size(district[0])

  // Fill each diagonal from the centre out. Paint distant lots first so
  // nearer roofs occlude the feet, never the crowns, of the tallest towers.
  const towers = district.map((stock, i) => {
    const row = i < 5 ? 0 : i < 9 ? 1 : 2
    const first = [0, 5, 9][row]
    const count = district.length < 5 ? district.length : 5 - row
    const j = i - first
    const distance = count % 2 ? Math.ceil(j / 2) : Math.floor(j / 2) + 0.5
    const column = j % 2 ? -distance : distance
    return {
      stock,
      x: 210 + column * 76,
      y: 198 + row * 22,
      height: peak ? (size(stock) / peak) * 143 : 0,
    }
  })
  return { ranked, index, start, towers }
}
