import { total, type Position } from './book.ts'

export type Slice = { name: string; weight: number; positions: Position[]; start: number }

// Keep tiny positions in the denominator. The last slice opens the full list,
// rather than suggesting the nine largest positions represent the whole book.
export function capitalSlices(rows: Position[], sectors: boolean): Slice[] {
  const groups = new Map<string, Position[]>()
  for (const row of rows) {
    if (!(row.weight > 0)) continue
    const key = sectors ? row.sector || 'Non classificato' : row.id
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key, group)
  }
  const slices = [...groups]
    .map(([key, positions]) => ({
      name: sectors ? key : positions[0].symbol,
      positions,
      weight: total(positions.map((s) => s.weight)),
    }))
    .sort((a, b) => b.weight - a.weight)
  if (slices.length > 10) {
    const rest = slices.splice(9)
    slices.push({
      name: `Altri ${rest.length}`,
      weight: total(rest.map((s) => s.weight)),
      positions: rest.flatMap((s) => s.positions),
    })
  }
  let start = 0
  return slices.map((s) => {
    const slice = { ...s, start }
    start += s.weight
    return slice
  })
}

export function segment(start: number, weight: number) {
  const gap = Math.min(0.36, weight * 0.06)
  const point = (n: number, r: number) => {
    const a = (n / 100) * Math.PI * 2 - 1.95
    return `${(Math.cos(a) * r).toFixed(4)} ${(Math.sin(a) * r).toFixed(4)}`
  }
  const from = start + gap / 2,
    to = start + weight - gap / 2
  const arc = weight - gap > 50 ? 1 : 0
  return `M${point(from, 111)} A111 111 0 ${arc} 1 ${point(to, 111)} L${point(to, 61)} A61 61 0 ${arc} 0 ${point(from, 61)}Z`
}
