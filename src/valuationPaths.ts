import { calendarDate, scenarios, today, type Assumptions } from './book.ts'

export type ValuationMeasure = 'value' | 'exit' | 'requiredEPS'

export function savedScenarios(model: Assumptions | undefined, price: number, day = today()) {
  if (
    !model ||
    !calendarDate(model.date) ||
    model.date > day ||
    typeof model.source !== 'string' ||
    !model.source.trim() ||
    ![model.growth, model.discount].every(Number.isFinite)
  )
    return []
  const paths = scenarios(model, price)
  return paths.every((p) => p.value > 0 && Number.isFinite(p.gap)) ? paths : []
}

// Invert the present value with the same horizon, discount and exit P/E.
export function impliedGrowth(model: Assumptions, price: number, factor = 1) {
  const { eps, multiple, years, discount } = model
  return 100 * ((price / (eps * multiple * factor)) ** (1 / years) * (1 + discount / 100) - 1)
}

export function sensitivity(model: Assumptions, price: number, emptyEPS: boolean) {
  const base = emptyEPS ? { ...model, eps: 1 } : model
  if (!scenarios(base, price).length) return []
  return [5, 0, -5].map((step) => {
    const growth = model.growth + step
    return [0.8, 1, 1.2].map((factor) => {
      const multiple = model.multiple * factor
      const result = scenarios({ ...base, growth, multiple }, price)[1]
      const value = result && (emptyEPS ? price / result.value : result.gap)
      return { growth, multiple, value: Number.isFinite(value) ? value : null }
    })
  })
}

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
