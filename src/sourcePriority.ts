import { calendarDate } from './book.ts'
import { validIsin } from './isin.ts'
import { marketDate, validCode, type Candidate, type Report } from './market.ts'
import { marketData, MarketError } from './marketData.ts'
import { opportunities } from './opportunities.ts'
import { modelLimit, reviewOpportunity } from './opportunityReview.ts'
import type { Pair } from './reconciliation.ts'

// Missing data are a reason to change source; a valid negative result is not.
export function screenPriority(
  rows: Candidate[],
  venue: string,
  day: string,
  checks: Record<string, Report | string>,
) {
  const { ideas, rejected, excluded } = opportunities(rows, venue, day)
  const gaps = new Set<string>()
  for (const idea of ideas) {
    const check = checks[idea.code]
    if (modelLimit(idea)) continue
    if (typeof check === 'string' || (check && reviewOpportunity(idea, check, day).status === 'incomplete'))
      gaps.add(idea.code)
  }
  for (const [code, reason] of rejected) {
    if (
      validCode(code) &&
      code.endsWith(`.${venue}`) &&
      ['missing', 'invalid', 'stale', 'duplicate'].includes(reason)
    )
      gaps.add(code)
  }
  const empty = excluded.invalid + excluded.stale + excluded.missing + excluded.duplicate === rows.length
  return { codes: [...gaps], empty }
}

export function reportGap(report: Report, day: string) {
  const venue = report.code.split('.')[1]
  if (!report.isin || !validIsin(report.isin) || report.exchange !== venue) return 'identità non verificabile'
  const [current, prior] = report.yearly
  const quarter = report.quarterly[0]
  if (!current || !prior) return 'meno di due esercizi disponibili'
  const currency = venue === 'US' ? 'USD' : 'EUR'
  const latest = quarter && quarter.date > current.date ? quarter : current
  const periods = latest === current ? [current, prior] : [current, prior, latest]
  if (periods.some((p) => p.currency !== currency)) return 'valuta non confrontabile'
  const age = (date: string) => (Date.parse(day) - Date.parse(date)) / 86400000
  if (
    !calendarDate(report.asOf) ||
    report.asOf > day ||
    periods.some((p) => !calendarDate(p.date) || p.date > report.asOf) ||
    age(current.date) > 550 ||
    age(latest.date) > 210 ||
    Math.abs(age(prior.date) - age(current.date) - 365) > 8
  )
    return 'periodi datati o non confrontabili'
  if (
    periods.some((p) => ![p.revenue, p.income, p.operating].every(Number.isFinite)) ||
    ![current.equity, current.netDebt, current.operatingCash, current.fcf, prior.fcf].every(
      Number.isFinite,
    ) ||
    (current.income! > 0 && !Number.isFinite(report.pe))
  )
    return 'voci di bilancio o multiplo assenti'
}

type Result = { report: Report; note?: string; pair?: Pair }

// Only for a user-initiated opening of an individual report. The EODHD
// screener and the Eulerpool sample always perform their own independent checks.
export async function prioritizedReport(
  code: string,
  services: { market: boolean; eulerpool: boolean },
  signal?: AbortSignal,
): Promise<Result> {
  if (!validCode(code)) throw Error('Codice non valido.')
  const day = marketDate(code, Date.now())
  async function load(euler: boolean) {
    signal?.throwIfAborted()
    const r = await marketData<Report>({ action: euler ? 'eulerReport' : 'report', code }, signal)
    if (
      r?.code !== code ||
      (r.source === 'Eulerpool') !== euler ||
      !Array.isArray(r.yearly) ||
      !Array.isArray(r.quarterly)
    )
      throw Error('Bilancio non riconducibile al titolo.')
    return r
  }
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
    if (!services.eulerpool || !(e instanceof MarketError) || ![422, 502].includes(e.status)) throw e
    reason = 'bilancio non disponibile'
  }
  const note = `EODHD: ${reason}.`
  try {
    const second = await load(true)
    const gap = reportGap(second, day)
    const pair = first ? { base: first, other: second } : undefined
    if (first && first.isin && validIsin(first.isin) && first.isin !== second.isin)
      return { report: first, pair, note: `${note} ISIN discordanti: sostituzione sospesa.` }
    if (gap && first && first.yearly.length)
      return { report: first, pair, note: `${note} Anche Eulerpool ha dati parziali: ${gap}.` }
    return {
      report: second,
      pair,
      note: `${note} ${gap ? `Eulerpool: ${gap}.` : 'Priorità al bilancio Eulerpool.'}`,
    }
  } catch (e) {
    const message = `${note} Eulerpool non disponibile: ${(e as Error).message}`
    if (!first) throw Error(message)
    return { report: first, note: message }
  }
}
