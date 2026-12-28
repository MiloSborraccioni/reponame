import { calendarDate } from './book.ts'
import { validIsin } from './isin.ts'
import { reportingCurrency, validCode, type Report } from './market.ts'
import { statementFacts, tolerance } from './statementFacts.ts'

// Never compare EBIT to operating income or a vendor's net debt to our proxy.
const fields = [
  ['revenue', 'Ricavi'],
  ['income', 'Utile netto'],
  ['equity', 'Patrimonio netto'],
  ['operatingCash', 'Cassa operativa'],
  ['fcf', 'Cassa libera'],
] as const
export { tolerance }
export type Pair = { base: Report; other: Report }

export function counterpart(report: Report, pair?: Pair) {
  if (!pair) return
  return pair.base.source === report.source ? pair.other : pair.base
}

export function conflict(report: Report, pair: Pair | undefined, day: string) {
  const other = counterpart(report, pair)
  if (!other) return
  const result = reconcile(report, other, day)
  if (result.reason) return result.reason
  if (result.conflicts.length)
    return `Scarto oltre il ${tolerance}% tra EODHD ed Eulerpool: ${result.conflicts.map((v) => v.label.toLowerCase()).join(', ')}. Verifica il bilancio originale.`
  // An aligned annual report must not hide conflicting newer interim figures.
  for (const frequency of ['yearly', 'quarterly'] as const) {
    const date = report[frequency][0]?.date
    if (!date || date !== other[frequency][0]?.date) continue
    const map = statementFacts([report, other], frequency, date, day)
    const conflicts = map.facts?.filter((f) => f.gap !== null && f.gap > tolerance)
    if (!map.stale && conflicts?.length)
      return `Scarto oltre il ${tolerance}% tra EODHD ed Eulerpool · ${frequency === 'quarterly' ? 'trimestre' : 'esercizio'} ${date}: ${conflicts.map((f) => f.label).join(', ')}. Verifica il bilancio originale.`
  }
}

export function reconcile(a: Report, b: Report, day: string) {
  const [eod, euler] = a.source === 'Eulerpool' ? [b, a] : [a, b]
  if (euler.source !== 'Eulerpool' || eod.source || !validCode(eod.code) || euler.code !== eod.code)
    return { reason: 'Società, listino o fonti non confrontabili.' } as const
  if (!eod.isin || !validIsin(eod.isin) || !euler.isin || !validIsin(euler.isin))
    return { reason: 'Manca un ISIN valido per verificare l’identità su entrambe le fonti.' } as const
  const venue = eod.code.split('.')[1]
  if (euler.isin !== eod.isin || eod.exchange !== venue || euler.exchange !== venue)
    return { reason: 'ISIN o sede discordanti o non verificabili.' } as const
  if (!calendarDate(day) || [eod, euler].some((r) => !calendarDate(r.asOf) || r.asOf > day))
    return { reason: 'Data delle fonti non verificabile.' } as const
  const date = euler.yearly
    .map((p) => p.date)
    .filter((d) => calendarDate(d) && eod.yearly.some((p) => p.date === d))
    .sort()
    .at(-1)
  if (!date) return { reason: 'Nessun esercizio con la stessa data di chiusura.' } as const
  const periods = [eod, euler].map((r) => r.yearly.filter((p) => p.date === date))
  if (periods.some((list) => list.length !== 1))
    return { reason: 'Esercizio duplicato: confronto sospeso.' } as const
  const [[left], [right]] = periods
  const currency = reportingCurrency(eod)
  if (left.currency !== currency || right.currency !== currency)
    return { reason: `Per il confronto servono due bilanci in ${currency}.` } as const
  if (
    [eod, euler].some((r) => date > r.asOf) ||
    [left, right].some((p) => p.filed !== null && (!calendarDate(p.filed) || p.filed < date || p.filed > day))
  )
    return { reason: 'Chiusura o data di deposito non verificabile.' } as const
  const values = fields.map(([field, label]) => {
    const first = left[field],
      second = right[field]
    if (first === null || second === null || !Number.isFinite(first) || !Number.isFinite(second))
      return { label, first, second, gap: null }
    const scale = Math.max(Math.abs(first), Math.abs(second))
    const gap = scale === 0 ? 0 : (Math.abs(first - second) / scale) * 100
    return { label, first, second, gap }
  })
  const comparable = values.filter((v) => v.gap !== null).length
  if (!comparable) return { reason: 'Nessuna voce confrontabile nell’esercizio comune.' } as const
  return {
    date,
    currency,
    values,
    latest: eod.yearly[0]?.date === date && euler.yearly[0]?.date === date,
    comparable,
    conflicts: values.filter((v) => v.gap !== null && v.gap > tolerance),
  } as const
}
