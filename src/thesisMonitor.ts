import { calendarDate, fmt, type Thesis } from './book.ts'
import type { Statements } from './thesisEvidence.ts'

const fields: Record<keyof Thesis, string> = {
  strategy: 'Strategia',
  idea: 'Tesi',
  watch: 'Indicatori',
  invalid: 'Invalidazione',
  state: 'Stato',
  floor: 'Soglia',
  target: 'Obiettivo',
  review: 'Revisione',
}

export function changes(before: Thesis, after: Thesis) {
  return (Object.keys(fields) as (keyof Thesis)[]).flatMap((key) =>
    before[key] === after[key] ? [] : [{ field: fields[key], before: before[key], after: after[key] }],
  )
}

export const metrics = {
  salesYoY: 'Ricavi a/a',
  operatingMargin: 'Margine operativo',
  incomeYoY: 'Utile a/a',
  fcfToIncome: 'FCF/utile',
  fcfMargin: 'FCF/ricavi',
}

// Only an exact, standalone, user-visible rule can fire. Never infer a threshold from prose.
export function parseRule(line: string) {
  const parsed = /^\[Test\] (Esercizio|Trimestre) · (.+) < (-?\d{1,5}(?:,\d{1,2})?)%$/.exec(line)
  const metric = (Object.keys(metrics) as (keyof typeof metrics)[]).find((k) => metrics[k] === parsed?.[2])
  if (!parsed || !metric) return
  return {
    period: parsed[1] === 'Esercizio' ? 'annual' : 'quarter',
    metric,
    threshold: Number(parsed[3].replace(',', '.')),
  } as const
}

export function evaluateRules(invalid: string, reports?: Statements, since?: string) {
  return invalid
    .split('\n')
    .filter((line) => line.startsWith('[Test]'))
    .map((line) => {
      const rule = parseRule(line)
      if (!rule) return { line, status: 'Formato non riconosciuto' }
      const period = reports?.[rule.period]
      const value = period?.[rule.metric]
      if (!reports || reports.conflict || !period || value == null || !Number.isFinite(value))
        return { line, status: 'Non verificabile' }
      const breached = value < rule.threshold - 1e-9
      const timing =
        since && calendarDate(since)
          ? period.date > since
            ? ' · chiusura successiva alla revisione'
            : ' · chiusura non successiva alla revisione'
          : ''
      return {
        line,
        breached,
        status: `${breached ? 'Soglia violata' : 'Soglia rispettata'} · ${fmt(value)}% · ${reports.source} ${period.date}${timing}`,
      }
    })
}

export function monitor(t: Thesis, reports: Statements | undefined, stressed: boolean, since?: string) {
  const rules = evaluateRules(t.invalid, reports, since)
  const annual = reports?.annual,
    quarter = reports?.quarter
  const latest = quarter && (!annual || quarter.date > annual.date) ? quarter : annual
  const text = [t.idea, t.watch, t.invalid].join(' ')
  const pressure = [
    !reports?.conflict &&
      latest?.salesYoY != null &&
      latest.salesYoY < 0 &&
      /ricav|vendite|growth|crescita/i.test(text) &&
      `Ricavi in calo a/a · ${latest.date}`,
    !reports?.conflict &&
      latest?.marginChangePP != null &&
      latest.marginChangePP < 0 &&
      /margin/i.test(text) &&
      `Margine in calo a/a · ${latest.date}`,
    stressed && 'Prezzo superiore al valore nello scenario prudente',
  ].filter(Boolean)
  const status =
    t.state === 'Invalidata'
      ? 'Invalidata nel dossier'
      : rules.some((r) => r.breached)
        ? 'Possibile invalidazione'
        : !t.idea.trim()
          ? 'Tesi da definire'
          : pressure.length
            ? 'Possibile indebolimento'
            : !rules.length || rules.some((r) => r.breached === undefined)
              ? 'Prove insufficienti'
              : 'Test numerici superati'
  return { status, pressure, rules }
}
