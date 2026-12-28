import { calendarDate, today, type Book, type Position } from './book.ts'
import { validIsin } from './isin.ts'
import { marketDate, validCode } from './market.ts'
import { reportCode, type Reading, type Statements } from './thesisEvidence.ts'
import { evaluateRules, metrics, parseRule } from './thesisMonitor.ts'

export type StatementObservation = {
  key: string
  captured: string
  source: Statements['source']
  asOf: string
  partial: boolean
  annual: Reading | null
  quarter: Reading | null
  rules: { line: string; breached: boolean | null }[]
}
export type StatementHistory = Record<string, StatementObservation[]>

// The provider combines US venues, so also keep the ledger exchange in the identity.
export function statementKey(s: Position) {
  const code = reportCode(s)
  return code ? `${code}|${s.isin}|${s.exchange}` : ''
}
function validKey(key: string) {
  const parts = key.split('|')
  return parts.length === 3 && validCode(parts[0]) && validIsin(parts[1]) && /^[A-Z]{1,12}$/.test(parts[2])
}

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  )
}
const ratios = [...Object.keys(metrics), 'marginChangePP']
const dayMs = 86400000
function validReading(row: unknown, captured: string, asOf: string, annual: boolean): row is Reading | null {
  if (row === null) return true
  if (
    !exact(row, ['date', 'previous', ...ratios]) ||
    !calendarDate(row.date) ||
    row.date > asOf ||
    Date.parse(captured) - Date.parse(row.date) > (annual ? 550 : 210) * dayMs ||
    !ratios.some((k) => row[k] !== null) ||
    !ratios.every((k) => {
      const n = row[k]
      return n === null || (typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e7)
    })
  )
    return false
  if (row.previous === null)
    return row.salesYoY === null && row.marginChangePP === null && row.incomeYoY === null
  const previous = new Date(row.date)
  previous.setUTCFullYear(previous.getUTCFullYear() - 1)
  return calendarDate(row.previous) && Math.abs(Date.parse(row.previous) - Number(previous)) <= 7 * dayMs
}

function validObservation(data: unknown, key: string, day: string): data is StatementObservation {
  if (!exact(data, ['key', 'captured', 'source', 'asOf', 'partial', 'annual', 'quarter', 'rules']))
    return false
  const { source, captured, asOf, annual, quarter, rules } = data
  if (
    data.key !== key ||
    !calendarDate(captured) ||
    captured > day ||
    !calendarDate(asOf) ||
    asOf > captured ||
    typeof data.partial !== 'boolean' ||
    (source !== 'EODHD' && source !== 'Eulerpool') ||
    (!annual && !quarter) ||
    !validReading(annual, captured, asOf, true) ||
    !validReading(quarter, captured, asOf, false) ||
    !Array.isArray(rules) ||
    rules.length > 100
  )
    return false
  const seen = new Set<string>()
  const periods = { annual, quarter }
  return rules.every((r) => {
    if (!exact(r, ['line', 'breached']) || typeof r.line !== 'string' || seen.has(r.line)) return false
    seen.add(r.line)
    const parsed = parseRule(r.line)
    if (!parsed) return false
    const actual = periods[parsed.period]?.[parsed.metric]
    return r.breached === (actual == null ? null : actual < parsed.threshold - 1e-9)
  })
}

export function validStatementHistory(value: unknown, day = today()): value is StatementHistory {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value).every(
    ([key, list]) =>
      validKey(key) &&
      Array.isArray(list) &&
      list.length > 0 &&
      list.length <= 12 &&
      list.every((row, i) => validObservation(row, key, day) && (!i || row.captured < list[i - 1].captured)),
  )
}

// A saved observation is not a fresh lookup. Recheck each period's age as of
// today, without substituting an older observation or joining different sources.
export function archivedStatements(book: Book, s: Position, day = today()): Statements | undefined {
  const key = statementKey(s)
  const saved = key && !book.demo && book.statementHistory?.[key]?.[0]
  if (!saved || !validObservation(saved, key, day)) return
  const { source, asOf, captured } = saved
  const annual = saved.annual && validReading(saved.annual, day, asOf, true) ? saved.annual : undefined
  const quarter = saved.quarter && validReading(saved.quarter, day, asOf, false) ? saved.quarter : undefined
  if (!annual && !quarter) return
  const gaps = [`Verifica salvata il ${captured}, non aggiornata in questa sessione.`]
  if (saved.partial || !annual || !quarter) gaps.push('Copertura di bilancio parziale.')
  return { source, asOf, annual, quarter, gaps }
}

// Deliberately exclude all unstructured text (including vendor notes and thesis prose).
function reading(row?: Reading) {
  if (!row) return null
  const { date, previous, salesYoY, operatingMargin, marginChangePP, incomeYoY, fcfMargin, fcfToIncome } = row
  return { date, previous, salesYoY, operatingMargin, marginChangePP, incomeYoY, fcfMargin, fcfToIncome }
}
export function statementSnapshot(
  s: Position,
  reports: Statements,
  invalid: string,
  captured = marketDate(reportCode(s), Date.now()),
) {
  const key = statementKey(s)
  if (!key || reports.conflict) return
  const rules = evaluateRules(
    [...new Set(invalid.split('\n').filter((line) => parseRule(line)))].join('\n'),
    reports,
  ).map(({ line, breached }) => ({ line, breached: breached ?? null }))
  const data: StatementObservation = {
    key,
    captured,
    source: reports.source,
    asOf: reports.asOf,
    partial: reports.gaps.length > 0,
    annual: reading(reports.annual),
    quarter: reading(reports.quarter),
    rules,
  }
  if (validObservation(data, key, today())) return data
}

export function recordStatement(
  history: StatementHistory | undefined,
  position: Position,
  observation: StatementObservation,
): StatementHistory {
  const key = statementKey(position)
  if (!key || !validObservation(observation, key, today())) return history ?? {}
  const other = (history?.[key] ?? []).filter((item) => item.captured !== observation.captured)
  const list = [observation, ...other].sort((a, b) => b.captured.localeCompare(a.captured)).slice(0, 12)
  return { ...history, [key]: list }
}

export function statementDelta(before: StatementObservation, after: StatementObservation) {
  if (before.key !== after.key || before.source !== after.source || before.captured > after.captured)
    return []
  return (['annual', 'quarter'] as const).flatMap((period) => {
    const a = before[period],
      b = after[period]
    if (!a || !b || a.date > b.date) return []
    return (Object.keys(metrics) as (keyof typeof metrics)[]).flatMap((k) => {
      const prior = a[k],
        current = b[k]
      if (prior == null || current == null) return []
      return [{ period, metric: metrics[k], from: a.date, to: b.date, delta: current - prior }]
    })
  })
}
