import { calendarDate, scenarios, stress, total, type Analysis, type Book, type Position } from './book.ts'

// analyze() orders by value. Start with the largest holding and, if possible,
// its largest sector peer. Keep manual choices stable across quote refreshes.
export function peerSelection(rows: Position[], ids: string[]) {
  const available = new Map(rows.map((s) => [s.id, s]))
  const selected: Position[] = []
  for (const id of ids) {
    const s = available.get(id)
    if (s) selected.push(s)
    available.delete(id)
    if (selected.length === 4) break
  }
  if (!selected.length && rows.length) {
    selected.push(rows[0])
    available.delete(rows[0].id)
  }
  if (selected.length === 1 && available.size) {
    const rest = [...available.values()]
    selected.push(rest.find((s) => s.sector === selected[0].sector) ?? rest[0])
  }
  return selected
}

function limit(raw: string | undefined, price: number) {
  if (typeof raw !== 'string' || !/^(?:\d+[.,]?\d*|[.,]\d+)$/.test(raw.trim())) return null
  const value = Number(raw.replace(',', '.'))
  const gap = 100 * (value / price - 1)
  return value > 0 && Number.isFinite(gap) ? { value, gap } : null
}

export function peerResearch(book: Book, s: Position, day: string) {
  const thesis = book.theses[s.id]
  const floor = limit(thesis?.floor, s.price)
  const target = limit(thesis?.target, s.price)
  const reversed = floor && target && floor.value >= target.value
  const ratio = floor && target && floor.gap < 0 && target.gap > 0 ? target.gap / -floor.gap : null
  const model = book.models?.[s.id]
  let valuation = null
  if (
    model &&
    calendarDate(model.date) &&
    model.date <= day &&
    typeof model.source === 'string' &&
    model.source.trim() &&
    [model.growth, model.discount].every(Number.isFinite)
  ) {
    const paths = scenarios(model, s.price)
    if (paths.length && paths.every((p) => p.value > 0 && Number.isFinite(p.gap))) {
      const [low, base, high] = paths
      // Invert the base case, holding exit P/E and discount fixed.
      const growth =
        100 * ((s.price / (model.eps * model.multiple)) ** (1 / model.years) * (1 + model.discount / 100) - 1)
      if (Number.isFinite(growth)) valuation = { model, low, base, high, growth }
    }
  }
  return {
    thesis,
    floor: reversed ? null : floor,
    target: reversed ? null : target,
    ratio: Number.isFinite(ratio) ? ratio : null,
    valuation,
  }
}

// Each contribution is in percentage points of the *whole* starting book.
// Price first, then retranslate USD at the shocked rate (including the cross term).
export function peerShock(stats: Analysis, selected: Position[], move: number, dollar: number) {
  const points = (eur: number) => (stats.nav ? (100 * eur) / stats.nav : 0)
  const impacts = new Map(stress(stats.rows, 'Tutti', move, dollar).map((s) => [s.id, s.impact]))
  const rows = selected.map((s) => {
    const impact = impacts.get(s.id)!
    const price = (s.value * move) / 100
    const sector = total(stats.rows.filter((r) => r.sector === s.sector).map((r) => r.weight))
    impacts.delete(s.id)
    return { s, sector, impact, points: points(impact), pricePoints: points(price) }
  })
  const contribution = total(rows.map((r) => r.impact))
  const other = total([...impacts.values()])
  const usd = total(selected.filter((s) => s.currency === 'USD').map((s) => s.value))
  const fx = (usd * (1 + move / 100) * dollar) / 100
  return {
    rows,
    usdWeight: points(usd),
    fx,
    group: { impact: contribution, points: points(contribution) },
    rest: { impact: other, points: points(other) },
    whole: { impact: contribution + other, points: points(contribution + other) },
  }
}
