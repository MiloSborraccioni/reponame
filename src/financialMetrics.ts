import type { Period } from './market.ts'

export const financialMetrics = {
  revenue: { label: 'Ricavi', field: 'revenue' },
  operating: { label: 'Utile operativo', field: 'operating' },
  income: { label: 'Risultato netto', field: 'income' },
  operatingCash: { label: 'Flusso operativo', field: 'operatingCash' },
  fcf: { label: 'Free cash flow', field: 'fcf' },
  operatingMargin: { label: 'Margine operativo', field: 'operating', base: 'revenue' },
  netMargin: { label: 'Margine netto', field: 'income', base: 'revenue' },
  fcfMargin: { label: 'Margine FCF', field: 'fcf', base: 'revenue' },
  conversion: { label: 'Conversione in cassa', field: 'fcf', base: 'income' },
  assets: { label: 'Attivo', field: 'assets' },
  equity: { label: 'Patrimonio netto', field: 'equity' },
  netDebt: { label: 'Debito netto', field: 'netDebt' },
} as const

export type FinancialMetric = keyof typeof financialMetrics

type Reading = { value: number; warning?: never } | { value: null; warning: string }

function read(period: Period, key: FinancialMetric): Reading {
  const metric = financialMetrics[key]
  const value = period[metric.field]
  if (value === null || !Number.isFinite(value))
    return { value: null, warning: `Dato assente: ${financialMetrics[metric.field].label.toLowerCase()}.` }
  if (!('base' in metric)) return { value }
  const base = period[metric.base]
  if (base === null || !Number.isFinite(base))
    return { value: null, warning: `Dato assente: ${financialMetrics[metric.base].label.toLowerCase()}.` }
  if (base <= 0)
    return {
      value: null,
      warning:
        metric.base === 'income'
          ? 'Conversione non significativa con utile nullo o negativo.'
          : 'Margine non significativo con ricavi nulli o negativi.',
    }
  return finite((value / base) * 100)
}

function finite(value: number): Reading {
  return Number.isFinite(value) ? { value } : { value: null, warning: 'Rapporto fuori scala.' }
}

function currencyOf(p: Period) {
  const code = p.currency.trim()
  return /^[A-Z]{3}$/.test(code) && code !== 'XXX' ? code : null
}

function validEnd(date: string) {
  const end = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(+end) && end.toISOString().slice(0, 10) === date
}

// Periods can be missing. Match fiscal end dates, allowing one week for 52/53-week calendars.
export function priorYear(date: string, periods: readonly Period[]) {
  const end = new Date(date)
  end.setUTCFullYear(end.getUTCFullYear() - 1)
  return periods.filter((p) => validEnd(p.date) && Math.abs(Date.parse(p.date) - +end) <= 7 * 86400000)
}

/** Latest-first statements in, chronological series out. No currency conversion or gap filling. */
export function financialSeries(periods: readonly Period[], key: FinancialMetric) {
  const currency = periods.map(currencyOf).find(Boolean) ?? null
  const mixed = periods.some((p) => currencyOf(p) !== currency)
  const ratio = 'base' in financialMetrics[key]
  const points = periods.map((p) => {
    const date = p.date
    const missing = { date, value: null, previous: null, change: null }
    if (!validEnd(date)) return { ...missing, warning: 'Data di bilancio non valida.' }
    if (!currency || currencyOf(p) !== currency)
      return { ...missing, warning: currencyOf(p) ? 'Valuta diversa.' : 'Valuta non indicata.' }
    const { value, warning } = read(p, key)
    if (value === null) return { ...missing, warning }
    const current = { ...missing, value }
    const matches = priorYear(date, periods)
    if (matches.length !== 1)
      return {
        ...current,
        warning: matches.length ? 'Più periodi di confronto.' : 'Periodo omologo assente.',
      }
    const prior = matches[0]
    if (currencyOf(prior) !== currency)
      return { ...current, warning: 'Valuta dell’anno precedente diversa o assente.' }
    const previous = read(prior, key)
    if (previous.value === null) return { ...current, warning: `Anno precedente: ${previous.warning}` }
    const pair = { ...current, previous: { date: prior.date, value: previous.value } }
    if (!ratio && previous.value <= 0)
      return { ...pair, warning: 'Variazione non significativa: base nulla o negativa.' }
    if (!ratio && value < 0)
      return { ...pair, warning: 'Cambio di segno: variazione percentuale non significativa.' }
    // Identical margins on different amounts can differ by a few floating-point bits.
    const difference = value - previous.value
    const noise = 4 * Number.EPSILON * Math.max(Math.abs(value), Math.abs(previous.value))
    const change = finite(
      Math.abs(difference) <= noise ? 0 : ratio ? difference : (difference / previous.value) * 100,
    )
    return { ...pair, change: change.value, warning: change.warning }
  })
  return { currency, mixed, ratio, points: points.reverse() }
}
