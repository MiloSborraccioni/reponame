import type { estimates } from '../server/estimates'
import type { Note } from './analystNote'
import { dateLabel } from './book'
import type { Grid } from './lsegData'

const number = new Intl.NumberFormat('it-IT', { maximumSignificantDigits: 4 }).format
const numeric = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
export const metricNames = { EPS: 'EPS', SALES: 'Ricavi', EBITDA: 'EBITDA' }

function snapshot(mean: number, median: unknown, unit: string) {
  const comparison = numeric(median) ? `, mediana ${number(median)} ${unit}` : ''
  return `Media ${number(mean)} ${unit}${comparison}.`
}

function estimateChecks(label: string, mean: number, unit: string) {
  return {
    growth: label.startsWith('EPS')
      ? mean <= 0
        ? 'Con EPS non positivo il P/E non è significativo. Controlla margine operativo e cassa prima di ipotizzare il ritorno all’utile.'
        : `Per sostenere ${number(mean)} ${unit} per azione, quanto devono crescere ricavi e margini a numero di azioni invariato? Verificalo sul bilancio omologo.`
      : `Confronta ${label} con il consuntivo omologo a cambi e perimetro costanti. Controlla se la variazione si riflette anche nella cassa libera.`,
    tactical: `Prima dei risultati annota la media di ${label} e il numero di stime. Al comunicato confronta solo dati dello stesso esercizio e nella stessa valuta.`,
  }
}

function dispersion(
  context: string,
  label: string,
  mean: unknown,
  median: unknown,
  unit: string,
  count: unknown,
  deviation: unknown,
): Note | null {
  if (!numeric(mean) || !numeric(count) || count < 1) return null
  if (count === 1)
    return {
      context,
      title: `${label}: una sola stima`,
      summary: snapshot(mean, median, unit),
      positives: [],
      risks: [],
      limit: 'Un solo contributo non permette di misurare il disaccordo tra analisti.',
      watch: 'Verifica se altre stime confermano questo valore.',
    }
  if (!numeric(deviation) || deviation < 0 || !mean) return null
  const spread = (deviation / Math.abs(mean)) * 100
  if (!numeric(spread)) return null
  return {
    context,
    title: `${label}: dispersione su ${count} stime`,
    summary: `${snapshot(mean, median, unit)} Deviazione standard: ${number(deviation)} ${unit}.`,
    positives: [],
    risks: [`La deviazione standard è pari al ${number(spread)}% della media in valore assoluto.`],
    limit:
      'Una media vicina a zero amplifica il rapporto. La dispersione non misura la probabilità di errore.',
    watch: 'Controlla se le stime si avvicinano anche a parità di numero di contributi.',
    checks: estimateChecks(label, mean, unit),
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
        r.median,
        `${r.metric === 'EPS' ? '' : 'mln '}${r.currency}`,
        r.estimateCount,
        r.standardDeviation,
      )
      if (note) return note
    }
    return null
  }
  const label = `${metricNames[row.metric]} FY${row.relativePeriod}`
  const unit = `${row.metric === 'EPS' ? '' : 'mln '}${row.currency}`
  const positives: string[] = []
  const risks: string[] = []
  for (const [days, revision] of [
    [30, row.revision30],
    [90, row.revision90],
  ] as const) {
    if (!revision?.changePct) continue
    const up = revision.changePct > 0
    const evidence = up ? positives : risks
    evidence.push(
      `Revisione a ${days} giorni: ${up ? '+' : ''}${number(revision.changePct)}% rispetto a ${number(revision.mean)} ${unit} del ${dateLabel(revision.estimateDate)}.`,
    )
  }
  const trend =
    positives.length && risks.length
      ? 'revisioni di segno opposto'
      : positives.length
        ? 'media rivista al rialzo'
        : 'media rivista al ribasso'
  if (row.estimateCount === 1) risks.push('La media attuale si basa su una sola stima.')
  const mean = row.mean!
  if (row.metric === 'EPS' && mean < 0) risks.push('L’EPS medio indica una perdita attesa.')
  return {
    context,
    title: `${label}: ${trend}`,
    summary: `${snapshot(mean, row.median, unit)} ${row.estimateCount === null ? 'Numero di stime non disponibile.' : `Stime attuali: ${row.estimateCount}.`}`,
    limit:
      'La media può cambiare anche se cambiano gli analisti. Le revisioni non sono risultati pubblicati.',
    positives,
    risks,
    watch: `Per l’esercizio al ${dateLabel(row.fiscalEndDate)} controlla se la mediana segue la media e se cambia il numero di stime.`,
    checks: estimateChecks(label, mean, unit),
  }
}

export function lsegNote({ dataset, isin, rows }: Grid): Note | null {
  if (!rows.length) return null
  const context = `LSEG · ${isin}`
  if ((dataset === 'FY1' || dataset === 'FY2') && rows.length === 1) {
    const [, date, currency, mean, median, deviation, count] = rows[0]
    if (typeof date !== 'string' || typeof currency !== 'string' || !currency) return null
    return dispersion(
      `${context} · ${dateLabel(date)}`,
      `EPS ${dataset}`,
      mean,
      median,
      currency,
      count,
      deviation,
    )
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
  const conversion = income > 0 ? 100 * (cash / income) : null
  return {
    context: `${context} · ${dateLabel(date)}`,
    title,
    summary: numeric(conversion)
      ? `Per 100 ${currency} di utile, la cassa libera è ${number(conversion)} ${currency}.`
      : `Risultato netto: ${number(income)} ${currency}. Con utile nullo o negativo, il rapporto cassa/utile non è significativo.`,
    limit: 'Un solo esercizio non distingue investimenti ricorrenti e movimenti temporanei del circolante.',
    positives,
    risks,
    watch: 'Verifica nel rendiconto quanto incidono capitale circolante e investimenti sulla cassa libera.',
    checks: {
      growth: `Controlla se il fatturato genera cassa anche dopo gli investimenti. Confronta il flusso libero di ${number(cash)} ${currency} con l’esercizio omologo.`,
      tactical: `La chiusura del ${dateLabel(date)} non è la data del comunicato. Verifica quando i dati erano pubblici prima di confrontarli con il prezzo.`,
    },
  }
}
