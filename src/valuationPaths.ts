import { scenarios, type Assumptions } from './book.ts'

export type ValuationMeasure = 'value' | 'exit' | 'requiredEPS'

// The model is linear in EPS. With no reported EPS, solve for the EPS that
// makes today's discounted value equal to the quote. Never save a proxy EPS.
export function valuationPaths(model: Assumptions, price: number, measure: ValuationMeasure) {
  const assumptions = measure === 'requiredEPS' ? { ...model, eps: 1 } : model
  const selected = scenarios(assumptions, price)
  if (!selected.length) return []
  const horizons = Array.from({ length: 20 }, (_, i) => scenarios({ ...assumptions, years: i + 1 }, price))
  const paths = selected.map(({ name }, i) => ({
    name,
    points: horizons.map((year) => (measure === 'requiredEPS' ? price / year[i].value : year[i][measure])),
  }))
  return paths.every((path) => path.points.every(Number.isFinite)) ? paths : []
}
