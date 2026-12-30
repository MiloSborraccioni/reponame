import { fmt, total } from './book.ts'
import { annualGrowth, financialSeries, type FinancialMetric } from './financialMetrics.ts'
import type { Period } from './market.ts'
import type { sectorModel } from './opportunityReview.ts'
import type { risk } from './riskLabModel.ts'

export type Datum = { label: string; value: string }
type Model = ReturnType<typeof sectorModel>

export function metric(rows: Period[], key: FinancialMetric) {
  return financialSeries([rows[0]], key, rows).points[0]
}

const finite = (n: number | null): n is number => Number.isFinite(n)
const usable = (n: number | null): n is number => finite(n) && Math.abs(n) < 1e7
const positive = (n: number | null): n is number => finite(n) && n > 0
const ratio = (n: number | null, d: number | null, scale = 100) =>
  finite(n) && positive(d) ? (n / d) * scale : null

export function averageReturn([current, prior]: Period[], key: 'assets' | 'equity') {
  if (!prior || !positive(current[key]) || !positive(prior[key])) return null
  return ratio(current.income, current[key] / 2 + prior[key] / 2)
}

function reading(name: string, value: number | null, unit = '%') {
  return usable(value) ? `${name} ${fmt(value)}${unit}` : ''
}

function add(details: Datum[], label: string, ...items: string[]) {
  const value = items.filter(Boolean).join('; ')
  if (value) details.push({ label, value })
}

// Dispersion of margins in percentage points, not of currency amounts. Every
// year in the stated window must contribute, even when the result was negative.
function dispersion(periods: Period[], key: 'netMargin' | 'fcfMargin') {
  const xs = financialSeries(periods, key).points.map((p) => p.value)
  if (!xs.every(usable)) return null
  const mean = total(xs) / xs.length
  return Math.sqrt(total(xs.map((x) => (x - mean) ** 2)) / xs.length)
}

function quality(details: Datum[], years: Period[], model: Model) {
  const a = years[0]
  add(
    details,
    `Esercizio ${a.date}`,
    reading('ROA su attivo medio', averageReturn(years, 'assets')),
    reading('margine netto', metric(years, 'netMargin').value),
    reading('Δ margine netto a/a', metric(years, 'netMargin').change, ' pp'),
    reading('patrimonio a/a', metric(years, 'equity').change),
    reading('attivo a/a', metric(years, 'assets').change),
    model ? reading('Δ patrimonio/attivo a/a', metric(years, 'equityRatio').change, ' pp') : '',
    model === 'property' ? reading('debito netto/attivo (non LTV)', ratio(a.netDebt, a.assets)) : '',
  )
  if (!model)
    add(
      details,
      `Cassa e leva ${a.date}`,
      reading('cassa operativa/ricavi', metric(years, 'operatingCashMargin').value),
      reading('cassa operativa/utile', ratio(a.operatingCash, a.income)),
      reading('FCF a/a', metric(years, 'fcf').change),
      reading('FCF CAGR 3 anni', annualGrowth(years, 'fcf', 3)),
      reading('debito netto/FCF', ratio(a.netDebt, a.fcf, 1), '×'),
      reading('Δ debito netto/patrimonio a/a', metric(years, 'leverage').change, ' pp'),
    )
  if (years.length < 3) return
  const earnings = years.map((p) => p.income)
  const cash = years.map((p) => p.fcf)
  add(
    details,
    `Persistenza ${years.at(-1)!.date} → ${a.date}`,
    earnings.every(finite) ? `utili positivi ${earnings.filter(positive).length}/${years.length}` : '',
    reading('σ margine netto', dispersion(years, 'netMargin'), ' pp'),
    model ? '' : reading('σ FCF/ricavi', dispersion(years, 'fcfMargin'), ' pp'),
    !model && earnings.every(positive) && cash.every(finite)
      ? reading('FCF cumulato/utili cumulati', ratio(total(cash), total(earnings)))
      : '',
  )
}

// The latest year and quarter already have headline growth rates. Interleave
// the older comparisons so a tight prompt still shows both time scales.
export function statementDetails(years: Period[], quarters: Period[][], model: Model) {
  const details: Datum[] = []
  if (years.length) quality(details, years, model)
  for (let i = 0; i < Math.max(years.length, quarters.length); i++) {
    const q = quarters[i]
    if (q)
      add(
        details,
        `Trimestre ${q[0].date}`,
        i ? reading('ricavi a/a', metric(q, 'revenue').change) : '',
        i ? reading('utile a/a', metric(q, 'income').change) : '',
        reading('margine netto', metric(q, 'netMargin').value),
        model
          ? reading('patrimonio/attivo', metric(q, 'equityRatio').value)
          : reading('margine operativo', metric(q, 'operatingMargin').value),
      )
    if (i && years[i]) {
      const rows = years.slice(i)
      add(
        details,
        `Esercizio ${rows[0].date}`,
        reading('ricavi a/a', metric(rows, 'revenue').change),
        reading('utile a/a', metric(rows, 'income').change),
        reading('margine netto', metric(rows, 'netMargin').value),
        reading('ROE su capitale medio', averageReturn(rows, 'equity')),
        model
          ? reading('patrimonio/attivo', metric(rows, 'equityRatio').value)
          : reading('FCF/ricavi', metric(rows, 'fcfMargin').value),
      )
    }
  }
  return details
}

export function marketDetails(dates: string[], prices: number[], stats: ReturnType<typeof risk>) {
  const details: Datum[] = []
  const last = prices.at(-1)!
  const worst = Math.min(...stats.daily)
  const i = stats.daily.indexOf(worst)
  add(
    details,
    `Rischio storico (${stats.daily.length} intervalli)`,
    reading(`peggior rendimento ${dates[i]} → ${dates[i + 1]}`, 100 * worst),
    reading('rendimento medio nel 5% peggiore', -100 * stats.es),
    stats.drawdown < 0
      ? `calo massimo ${dates[stats.from]} → ${dates[stats.low]}, ${stats.recovery < 0 ? 'non recuperato' : `recupero ${dates[stats.recovery]}`}`
      : '',
  )
  add(
    details,
    `Scarto al ${dates.at(-1)}`,
    reading('dal massimo del periodo', 100 * (last / Math.max(...prices) - 1)),
    ...[50, 200].map((n) =>
      prices.length >= n
        ? reading(`dalla media di ${n} chiusure`, 100 * (last / (total(prices.slice(-n)) / n) - 1))
        : '',
    ),
  )
  return details
}
