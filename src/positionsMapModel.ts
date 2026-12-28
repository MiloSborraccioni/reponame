import { total, type Position } from './book.ts'
import type { Move } from './session.ts'

export type Period = 'Seduta' | 'Dal carico'

export function mapView(
  rows: readonly Position[],
  moves: ReadonlyMap<string, Pick<Move, 'change'>>,
  preference?: Period,
) {
  // An imported change is not a verified session move. Never mix horizons
  // inside one map, even when only one listing has a valid move.
  const coverage = rows.filter((s) => Number.isFinite(moves.get(s.id)?.change)).length
  const period: Period = coverage ? (preference ?? 'Seduta') : 'Dal carico'
  const change = (s: Position) => {
    const value = period === 'Seduta' ? moves.get(s.id)?.change : s.ret
    return value != null && Number.isFinite(value) ? value : null
  }
  return { coverage, period, change }
}

export function heatLevel(value: number | null, period: Period) {
  if (value === null) return 'missing'
  if (value === 0) return 0
  const [medium, strong] = period === 'Seduta' ? [1, 2.5] : [5, 15]
  return Math.sign(value) * (Math.abs(value) >= strong ? 3 : Math.abs(value) >= medium ? 2 : 1)
}

type Tile = { position: Position; x: number; y: number; width: number; height: number }

export function squarify(rows: readonly Position[], width: number, height: number) {
  const tiles: Tile[] = []
  if (!(width > 0 && height > 0)) return tiles
  const ranked = rows
    .filter((s) => Number.isFinite(s.weight) && s.weight > 0)
    .sort((a, b) => b.weight - a.weight)
  if (!ranked.length) return tiles
  const scale = (width * height) / total(ranked.map((s) => s.weight))
  let x = 0
  let y = 0
  let start = 0
  while (start < ranked.length && x < width && y < height) {
    const column = width - x >= height - y
    const side = column ? height - y : width - x
    const largest = ranked[start].weight * scale
    // Grow a strip on the short side while its worst aspect ratio improves.
    // At a fixed thickness only the largest and smallest tiles can be worst.
    const worst = (area: number, smallest: number) => {
      const thicknessSquared = (area / side) ** 2
      return Math.max(largest / thicknessSquared, thicknessSquared / smallest)
    }
    let area = largest
    let end = start + 1
    while (end < ranked.length) {
      const next = ranked[end].weight * scale
      if (worst(area + next, next) > worst(area, ranked[end - 1].weight * scale)) break
      area += next
      end++
    }

    // Close each strip at the exact boundary to avoid floating-point seams.
    const limit = column ? width - x : height - y
    const thickness = end === ranked.length ? limit : Math.min(area / side, limit)
    let offset = 0
    for (let i = start; i < end; i++) {
      const position = ranked[i]
      const length = i === end - 1 ? side - offset : (position.weight * scale) / thickness
      tiles.push(
        column
          ? { position, x, y: y + offset, width: thickness, height: length }
          : { position, x: x + offset, y, width: length, height: thickness },
      )
      offset += length
    }
    if (column) x += thickness
    else y += thickness
    start = end
  }
  return tiles
}

// Reserve enough space for sign, decimal places and %. Never shorten a
// return to fit: smaller cells show the symbol alone, then just the colour.
export function tileLabels({ width, height }: Pick<Tile, 'width' | 'height'>, symbol: string, text: string) {
  const room = width - 8
  if (height < 21 || room < symbol.length * 9) return 'none'
  return height >= 36 && room >= text.length * 7 ? 'both' : 'symbol'
}
