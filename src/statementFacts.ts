import { calendarDate } from './book.ts'
import { financialMetrics } from './financialMetrics.ts'
import { reportIdentity, validPeriodDates } from './opportunityReview.ts'
import { preferEuler } from './sourcePriority.ts'
import { reportingCurrency, type Report } from './market.ts'

// Only like-for-like statement facts. No mixing EBIT with operating income,
// reported net debt with a proxy, or numerator and denominator across vendors.
const keys = ['revenue', 'income', 'assets', 'equity', 'operatingCash', 'fcf'] as const
export const tolerance = 2
type Key = (typeof keys)[number]
type Metric = 'yearly' | 'quarterly'

export function statementFacts(
  reports: Report[],
  frequency: Metric,
  date: string,
  day: string,
  expectedIsin?: string,
) {
  const base = reports[0]
  if (
    !base ||
    !calendarDate(day) ||
    !calendarDate(date) ||
    date > day ||
    !reportIdentity(base) ||
    (expectedIsin && base.isin !== expectedIsin) ||
    reports.some((r) => r.code !== base.code || r.isin !== base.isin || !reportIdentity(r)) ||
    new Set(reports.map((r) => r.source ?? 'EODHD')).size !== reports.length
  )
    return { error: 'Identità o periodo incerti: nessuna scelta automatica tra le fonti.' } as const
  const eu = preferEuler(base.code)
  const currency = reportingCurrency(reports.find((r) => r.statementCode) ?? base)
  const stale = (Date.parse(day) - Date.parse(date)) / 86400000 > (frequency === 'yearly' ? 550 : 210)
  const ordered = [...reports].sort(
    (a, b) => Number((b.source === 'Eulerpool') === eu) - Number((a.source === 'Eulerpool') === eu),
  )
  function read(report: Report, key: Key) {
    const source = report.source ?? 'EODHD'
    const periods = report[frequency].filter((p) => p.date === date)
    const row = periods[0]
    const issue = !row
      ? 'periodo assente'
      : periods.length !== 1
        ? 'duplicato'
        : !calendarDate(report.asOf) || report.asOf > day || !validPeriodDates(row, report.asOf)
          ? 'data incoerente'
          : row.currency !== currency
            ? 'valuta non confrontabile'
            : !Number.isFinite(row[key])
              ? 'voce assente'
              : ''
    return { source, issue, value: issue ? null : row[key], filed: row?.filed }
  }
  const facts = keys.map((key) => {
    const readings = ordered.map((r) => read(r, key))
    const [first, second] = readings
    const a = first.value,
      b = second?.value
    const gap =
      a == null || b == null
        ? null
        : a === b
          ? 0
          : (Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b))) * 100
    const disagreement = gap !== null && gap > tolerance
    const selected = disagreement || stale ? undefined : readings.find((r) => r.value !== null)
    const status = disagreement
      ? 'Discordante'
      : stale
        ? 'Solo storico'
        : !selected
          ? 'Non disponibile'
          : gap !== null
            ? 'Confrontato'
            : (selected.source === 'Eulerpool') === eu
              ? 'Fonte singola'
              : 'Alternativa'
    return { key, label: financialMetrics[key].label, readings, selected, gap, status }
  })
  return { date, currency, stale, facts } as const
}
