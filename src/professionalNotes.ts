import type { estimates } from '../server/estimates'
import type { Note } from './analystNote'
import { dateLabel } from './book'
import type { Grid } from './lsegData'

const number = new Intl.NumberFormat('it-IT', { maximumSignificantDigits: 4 }).format
const numeric = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
export const metricNames = { EPS: 'EPS', SALES: 'Ricavi', EBITDA: 'EBITDA' }

function dispersion(
  context: string,
  label: string,
  mean: unknown,
  count: unknown,
  deviation: unknown,
): Note | null {
  if (!numeric(mean) || !numeric(count) || count < 1) return null
  if (count === 1)
    return {
      context,
      title: `${label}: una sola stima`,
      positives: [],
      risks: ['La media riflette un solo contributo, non un consenso ampio.'],
      watch: 'Verificare se altre stime confermano questo valore.',
    }
  if (!numeric(deviation) || deviation < 0 || !mean) return null
  const spread = (deviation / Math.abs(mean)) * 100
  if (!numeric(spread)) return null
  return {
    context,
    title: `${label}: dispersione su ${count} stime`,
    positives: [],
    risks: [`La deviazione standard è pari al ${number(spread)}% della media in valore assoluto.`],
    watch:
      'Confrontare media e mediana al prossimo aggiornamento. Una media vicina a zero amplifica il rapporto.',
  }
}

export function consensusNote({ id, rows }: Awaited<ReturnType<typeof estimates>>): Note | null {
  const context = `FactSet · ${id}`
  const usable = rows.filter((r) => r.currency && numeric(r.mean) && r.estimateCount !== 0)
  // FactSet orders FY1 before FY2, EPS before sales and EBITDA. Compare only revisions of the same row.
  const row = usable.find((r) => r.revision30?.changePct || r.revision90?.changePct)
  if (!row) {
    for (const r of usable) {
      const note = dispersion(
        context,
        `${metricNames[r.metric]} FY${r.relativePeriod}`,
        r.mean,
        r.estimateCount,
        r.standardDeviation,
      )
      if (note) return note
    }
    return null
  }
  const label = `${metricNames[row.metric]} FY${row.relativePeriod}`
  const positives: string[] = []
  const risks: string[] = []
  for (const [days, revision] of [
    [30, row.revision30],
    [90, row.revision90],
  ] as const) {
    if (!revision?.changePct) continue
    const up = revision.changePct > 0
    const evidence = up ? positives : risks
    evidence.push(`Revisione a ${days} giorni: ${up ? '+' : ''}${number(revision.changePct)}%.`)
  }
  const trend =
    positives.length && risks.length
      ? 'revisioni di segno opposto'
      : positives.length
        ? 'media rivista al rialzo'
        : 'media rivista al ribasso'
  if (row.estimateCount === 1) risks.push('La media attuale si basa su una sola stima.')
  if (row.metric === 'EPS' && row.mean !== null && row.mean < 0)
    risks.push('L’EPS medio indica una perdita attesa.')
  return {
    context,
    title: `${label}: ${trend}`,
    positives,
    risks,
    watch: `Verificare se la mediana segue la media per l’esercizio al ${dateLabel(row.fiscalEndDate)} e se cambia il numero di stime.`,
  }
}

export function lsegNote({ dataset, isin, rows }: Grid): Note | null {
  if (!rows.length) return null
  const context = `LSEG · ${isin}`
  if ((dataset === 'FY1' || dataset === 'FY2') && rows.length === 1) {
    const [, date, currency, mean, , deviation, count] = rows[0]
    if (typeof date !== 'string' || !currency) return null
    return dispersion(`${context} · ${dateLabel(date)}`, `EPS ${dataset}`, mean, count, deviation)
  }
  if (dataset !== 'fundamentals') return null
  const [latest, previous] = rows.toSorted((a, b) => String(b[0]).localeCompare(String(a[0])))
  const [date, currency, sales, income, cash] = latest
  if (typeof date !== 'string' || date === previous?.[0] || !currency || !numeric(income) || !numeric(cash))
    return null
  const margin = numeric(sales) && sales > 0 ? (income / sales) * 100 : null
  const result = numeric(margin)
    ? `Margine netto: ${number(margin)}%.`
    : `Risultato netto: ${number(income)} ${currency}.`
  const positives = income > 0 ? [result] : []
  const risks = income > 0 ? [] : [result]
  const evidence = cash > 0 ? positives : risks
  evidence.push(`Cassa libera: ${number(cash)} ${currency}.`)
  const title =
    income > 0
      ? cash > 0
        ? 'Utile e cassa libera positivi'
        : 'Utile senza cassa libera positiva'
      : cash > 0
        ? 'Cassa libera positiva anche in assenza di utili'
        : 'Né utile né cassa libera positiva'
  return {
    context: `${context} · ${dateLabel(date)}`,
    title,
    positives,
    risks,
    watch: 'Verificare nel rendiconto quanto incidono capitale circolante e investimenti sulla cassa libera.',
  }
}
