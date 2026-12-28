import { total, type Position } from './book.ts'

export type Slice = { name: string; weight: number; positions: Position[]; start: number }

// Keep tiny positions in the denominator and make the tail explorable.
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
  if (slices.length > 5) {
    const rest = slices.splice(4)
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

// At x=248 each band is proportional to its weight. The ends fan out
// to equally spaced touch targets so even small exposures are selectable.
export function filament(slice: Slice, index: number, count: number, fraction: number) {
  const edge = slice.start + slice.weight * fraction
  const y = 40 + 1.6 * edge
  const dock = ((index + 0.5) / count) * 240
  const fold = 225 - edge * 1.65
  const lift = Math.sin(Math.PI * fraction) * 24
  return `M0 ${fold} C110 ${fold - 180 + lift} 125 ${y + 72} 248 ${y} C345 ${y - 57} 347 ${dock + lift} 480 ${dock}`
}
