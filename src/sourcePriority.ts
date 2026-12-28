import { calendarDate } from './book.ts'
import { priorYear } from './financialMetrics.ts'
import { validIsin } from './isin.ts'
import { marketDate, validCode, type Candidate, type Period, type Report } from './market.ts'
import { marketData, MarketError } from './marketData.ts'
import { missingSector, opportunities, type Idea, type Strategy } from './opportunities.ts'
import { modelLimit, reportIdentity, reviewOpportunity, validPeriodDates } from './opportunityReview.ts'
import type { Pair } from './reconciliation.ts'

export const incompleteScreen = new Set(['missing', 'invalid', 'stale', 'duplicate', 'peers'])

// Missing data are a reason to change source; a valid negative result is not.
export function screenPriority(
  rows: Candidate[],
  venue: string,
  day: string,
  checks: Record<string, Report | string>,
  strategy: Strategy = 'core',
) {
  const { ideas, rejected, excluded } = opportunities(rows, venue, day, strategy)
  const gaps = new Set<string>()
  for (const idea of ideas) {
    const check = checks[idea.code]
    if (missingSector(idea.sector) || !idea.isin || !validIsin(idea.isin)) gaps.add(idea.code)
    if (modelLimit(idea)) continue
    if (typeof check === 'string' || (check && reviewOpportunity(idea, check, day).status === 'incomplete'))
      gaps.add(idea.code)
  }
  for (const [code, reason] of rejected) {
    if (validCode(code) && code.endsWith(`.${venue}`) && incompleteScreen.has(reason)) gaps.add(code)
  }
  const empty = excluded.invalid + excluded.stale + excluded.missing + excluded.duplicate === rows.length
  return { codes: [...gaps], empty }
}

function previous(periods: Period[]) {
  const matches = priorYear(periods[0].date, periods)
  if (matches.length === 1 && periods.slice(1).every((p) => p.date < periods[0].date)) return matches[0]
}

export function reportGap(report: Report, day: string) {
  const venue = report.code.split('.')[1]
  if (!reportIdentity(report)) return 'identità non verificabile'
  const current = report.yearly[0]
  const quarter = report.quarterly[0]
  const prior = current && previous(report.yearly)
  if (!current || !prior) return 'esercizi insufficienti o non confrontabili'
  const currency = venue === 'US' ? 'USD' : 'EUR'
  const latest = quarter && quarter.date > current.date ? quarter : current
  const periods = [current, prior]
  if (latest !== current) {
    const comparable = previous(report.quarterly)
    if (!comparable) return 'trimestre non confrontabile'
    periods.push(latest, comparable)
  }
  if (periods.some((p) => p.currency !== currency)) return 'valuta non confrontabile'
  const age = (date: string) => (Date.parse(day) - Date.parse(date)) / 86400000
  if (
    !calendarDate(day) ||
    !calendarDate(report.asOf) ||
    report.asOf > day ||
    periods.some((p) => !validPeriodDates(p, report.asOf)) ||
    age(current.date) > 550 ||
    age(latest.date) > 210
  )
    return 'periodi datati o non confrontabili'
  if (
    periods.some((p) => ![p.revenue, p.income, p.operating].every(Number.isFinite)) ||
    ![current.equity, current.netDebt, current.operatingCash, current.fcf, prior.fcf].every(
      Number.isFinite,
    ) ||
    (current.income !== null && current.income > 0 && !Number.isFinite(report.pe))
  )
    return 'voci di bilancio o multiplo assenti'
}

type Result = { report: Report; note?: string; pair?: Pair; stop?: boolean }

export function canRecover(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted) return false
  if (error instanceof MarketError) return [404, 422, 502, 503, 504].includes(error.status)
  return (
    error instanceof TypeError ||
    (error instanceof Error &&
      (['NetworkError', 'TimeoutError'].includes(error.name) ||
        /network error|failed to fetch|fetch failed|load failed/i.test(error.message)))
  )
}

// Never trade a known identity for an unknown one, or discard useful
// history for a thinner partial response. Keep both originals for comparison.
function retain(first: Report, second: Report, day: string) {
  if (reportIdentity(first) && (!reportIdentity(second) || first.isin !== second.isin)) return true
  if (!reportIdentity(first) && reportIdentity(second) && second.yearly.length) return false
  if (!first.yearly.length) return false
  if (!second.yearly.length || second.yearly[0].date < first.yearly[0].date) return true
  if (!reportGap(second, day)) return false
  const coverage = (r: Report) =>
    r.yearly
      .slice(0, 2)
      .reduce(
        (count, p) =>
          count +
          [p.revenue, p.operating, p.income, p.equity, p.netDebt, p.operatingCash, p.fcf].filter(
            Number.isFinite,
          ).length,
        0,
      )
  return second.yearly.length < Math.min(2, first.yearly.length) || coverage(first) > coverage(second)
}

async function loadReport(code: string, euler: boolean, signal?: AbortSignal) {
  if (!validCode(code)) throw Error('Codice non valido.')
  signal?.throwIfAborted()
  const r = await marketData<Report>({ action: euler ? 'eulerReport' : 'report', code }, signal)
  signal?.throwIfAborted()
  if (
    r?.code !== code ||
    (r.source === 'Eulerpool') !== euler ||
    !Array.isArray(r.yearly) ||
    !Array.isArray(r.quarterly)
  )
    throw new MarketError('Bilancio non riconducibile al titolo.', 422)
  return r
}

// Retry a coverage gap once, never shop for a better economic verdict.
// The alternate statement must stand on its own; don't fill cells across vendors.
export async function researchReport(
  code: string,
  idea: Idea | undefined,
  euler: boolean,
  alternate: boolean,
  day: string,
  signal: AbortSignal,
): Promise<Result> {
  let first: Report | undefined
  try {
    first = await loadReport(code, euler, signal)
    if (!alternate) return { report: first }
    const review = idea && !modelLimit(idea) && reviewOpportunity(idea, first, day)
    if (review ? review.status !== 'incomplete' : !reportGap(first, day)) return { report: first }
  } catch (e) {
    if (!alternate || !canRecover(e, signal)) throw e
  }
  try {
    const other = await loadReport(code, !euler, signal)
    const pair = first ? { base: first, other } : undefined
    if (first && retain(first, other, day)) return { report: first, pair }
    return { report: other, pair }
  } catch (e) {
    if (!first || signal.aborted) throw e
    return {
      report: first,
      note: `Recupero non riuscito: ${(e as Error).message}`,
      stop: !(e instanceof MarketError && [400, 422].includes(e.status)),
    }
  }
}

export async function prioritizedReport(
  code: string,
  services: { market: boolean; eulerpool: boolean },
  signal?: AbortSignal,
): Promise<Result> {
  if (!validCode(code)) throw Error('Codice non valido.')
  const day = marketDate(code, Date.now())
  const load = (euler: boolean) => loadReport(code, euler, signal)
  if (!services.market) {
    if (!services.eulerpool) throw Error('Nessuna fonte disponibile.')
    const report = await load(true)
    const gap = reportGap(report, day)
    return { report, note: gap && `Eulerpool: ${gap}.` }
  }
  let first: Report | undefined
  let reason: string
  try {
    first = await load(false)
    const gap = reportGap(first, day)
    if (!gap || !services.eulerpool) return { report: first, note: gap && `EODHD: ${gap}.` }
    reason = gap
  } catch (e) {
    if (!services.eulerpool || !canRecover(e, signal)) throw e
    reason = 'bilancio non disponibile'
  }
  const note = `EODHD: ${reason}.`
  try {
    const second = await load(true)
    const gap = reportGap(second, day)
    const pair = first ? { base: first, other: second } : undefined
    if (first && first.isin && validIsin(first.isin) && first.isin !== second.isin)
      return {
        report: first,
        pair,
        note: `${note} ISIN discordanti: sostituzione sospesa.`,
      }
    if (first && retain(first, second, day))
      return {
        report: first,
        pair,
        note: `${note} Eulerpool: ${gap ?? 'esercizio meno recente'}. Mantengo EODHD.`,
      }
    return {
      report: second,
      pair,
      note: `${note} ${gap ? `Eulerpool: ${gap}.` : 'Priorità al bilancio Eulerpool.'}`,
    }
  } catch (e) {
    if (signal?.aborted) throw e
    const message = `${note} Eulerpool non disponibile: ${(e as Error).message}`
    if (!first) throw Error(message)
    return { report: first, note: message }
  }
}
