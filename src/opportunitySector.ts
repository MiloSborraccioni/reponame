export type SectorModel = 'bank' | 'life' | 'insurance' | 'property'
export type AssumptionFields = Record<string, string>

export const decimalInput = (text = '') =>
  /^-?\d+(?:[.,]\d+)?$/.test(text.trim()) ? Number(text.replace(',', '.')) : NaN

// Every value is supplied locally. Blank inputs are not estimates or zeroes.
const fields = {
  price: ['Prezzo di confronto', 0.0001, 1e9],
  years: ['Anni interi', 2, 15],
  discount: ['Sconto annuo %', 0, 100],
  payout: ['Distribuzione %', 0, 100],
  book: ['Patrimonio per azione', 0.0001, 1e9],
  pb: ['Prezzo/patrimonio finale ×', 0.01, 50],
  roe: ['ROE netto annuo %', -80, 100],
  premium: ['Premi di competenza / patrimonio %', 0.01, 1000],
  other: ['Altri risultati ante imposte / patrimonio %', -80, 100],
  tax: ['Aliquota sugli utili %', 0, 100],
  haircut: ['Riduzione fondi propri %', 0, 100],
  scr: ['Aumento requisito SCR %', 0, 500],
  ffo: ['FFO per azione', 0.0001, 1e9],
  ffoGrowth: ['Crescita FFO annua %', -80, 100],
  multiple: ['Prezzo/FFO finale ×', 0.01, 100],
  nav: ['NAV per azione', 0.0001, 1e9],
  navGrowth: ['Crescita NAV annua netta %', -80, 100],
  navDiscount: ['Sconto finale sul NAV %', -100, 90],
} as const

export function sectorInputs(model: SectorModel) {
  const keys: (keyof typeof fields)[] = ['price', 'years', 'discount', 'payout']
  if (model === 'property') keys.push('ffo', 'ffoGrowth', 'multiple', 'nav', 'navGrowth', 'navDiscount')
  else {
    keys.push('book', 'pb')
    if (model === 'insurance') keys.push('premium', 'other', 'tax')
    else keys.push('roe')
    if (model !== 'bank') keys.push('haircut', 'scr')
  }
  return keys.map((key) => {
    const [label, min, max] = fields[key]
    return { key, label, min, max }
  })
}

export type SectorYear = {
  year: number
  basis: number
  earnings: number
  dividend: number
  distributionsPV: number
  value: number
  gap: number
  navValue?: number
  navGap?: number
}

// A row is a hypothetical exit at the end of that year. Distributions are
// discounted once at their own payment dates and not also retained in equity.
export function sectorProjection(model: SectorModel, form: AssumptionFields, checks: string[]) {
  const parameters = sectorInputs(model)
  if (parameters.some(({ key }) => !form[key]?.trim()))
    return { error: 'Completa le ipotesi per calcolare gli scenari.' } as const
  const values: Partial<Record<keyof typeof fields, number>> = {}
  for (const { key, label, min, max } of parameters) {
    const x = decimalInput(form[key])
    if (!Number.isFinite(x) || x < min || x > max || (key === 'years' && !Number.isInteger(x)))
      return { error: `${label}: inserisci un valore tra ${min} e ${max}.` } as const
    values[key] = x
  }
  const { price, years, discount, payout } = values as Record<keyof typeof fields, number>
  const insurer = model === 'insurance' || model === 'life'
  const solvency = decimalInput(checks[0])
  const combined = decimalInput(checks[1])
  if (insurer && (!Number.isFinite(solvency) || solvency < 0 || solvency > 10000))
    return { error: 'Inserisci il rapporto Solvency II tra 0 e 10.000% nella verifica manuale.' } as const
  if (model === 'insurance' && (!Number.isFinite(combined) || combined < 0 || combined > 500))
    return { error: 'Inserisci il combined ratio tra 0 e 500% nella verifica manuale.' } as const
  const capital = insurer ? (solvency * (100 - values.haircut!)) / (100 + values.scr!) : undefined
  const property = model === 'property'
  const paths = [-1, 0, 1].map((step, index) => {
    const name = ['Prudente', 'Base', 'Espansivo'][index]
    const multiple = (property ? values.multiple! : values.pb!) * (1 + step * 0.1)
    let roe = property ? undefined : values.roe! + step * 2
    let underwriting: number | undefined
    if (model === 'insurance') {
      const ratio = Math.max(0, combined - step * 2)
      underwriting = (values.premium! * (100 - ratio)) / 100
      const pretax = values.other! + underwriting
      roe = pretax - (Math.max(0, pretax) * values.tax!) / 100
    }
    let basis = property ? values.nav! : values.book!
    let cash = 0
    const history: SectorYear[] = []
    for (let year = 1; year <= years; year++) {
      const earnings = property
        ? values.ffo! * (1 + (values.ffoGrowth! + step * 2) / 100) ** year
        : (basis * roe!) / 100
      const dividend = (Math.max(0, earnings) * payout) / 100
      if (property) basis *= 1 + (values.navGrowth! + step * 2) / 100
      else basis += earnings - dividend
      if (basis <= 0) break
      const factor = (1 + discount / 100) ** year
      cash += dividend / factor
      const value = cash + ((property ? earnings : basis) * multiple) / factor
      const navValue = property ? cash + (basis * (1 - values.navDiscount! / 100)) / factor : undefined
      const gap = (n: number) => ((n - price) / price) * 100
      history.push({
        year,
        basis,
        earnings,
        dividend,
        distributionsPV: cash,
        value,
        gap: gap(value),
        ...(navValue !== undefined && { navValue, navGap: gap(navValue) }),
      })
    }
    return { name, multiple, roe, underwriting, history }
  })
  if (
    paths.some(
      (p) =>
        p.history.length !== years ||
        p.history.some(
          (row) =>
            Object.values(row).some((n) => !Number.isFinite(n)) ||
            row.value > 1e12 ||
            (row.navValue ?? 0) > 1e12,
        ),
    )
  )
    return { error: 'Patrimonio esaurito o risultato fuori scala. Rivedi le ipotesi.' } as const
  return { paths, capital, years } as const
}
