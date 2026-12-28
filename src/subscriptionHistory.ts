import { calendarDate } from './book.ts'
import { outcomes, providers, results, type Check, type Provider, type Report } from './subscriptions.ts'

export const historyKey = 'meridian.subscriptionHistory.v1'
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type Sample = Omit<Check, 'at' | 'observedAt'> & { day: string }
export type Summary = Record<Provider, Sample>

const rome = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' })

// Project both incoming reports and stored entries onto a closed schema. Never
// persist precise times, provider messages, or unknown fields from either.
function project(read: (name: Provider) => Sample): Summary {
  const summary = {} as Summary
  for (const name of providers) {
    const { day, state, operation, remaining, limit, daily, used, inputTokens, outputTokens } = read(name)
    if (
      !calendarDate(day) ||
      typeof state !== 'string' ||
      !Object.hasOwn(outcomes, state) ||
      (operation !== undefined &&
        (state !== 'verified' || typeof operation !== 'string' || !Object.hasOwn(results, operation))) ||
      [remaining, limit, daily, used, inputTokens, outputTokens].some(
        (n) => n !== undefined && (!Number.isSafeInteger(n) || n < 0),
      )
    )
      throw new Error('Riepilogo non valido')
    const usage =
      name === 'OpenAI'
        ? { inputTokens, outputTokens }
        : name === 'EODHD'
          ? { used, remaining, limit }
          : { daily, remaining, limit }
    summary[name] = { day, state, operation, ...usage }
  }
  return summary
}

export function summarize(report: Report) {
  return project((name) => ({ ...report[name], day: rome.format(report[name].at) }))
}

export function readHistory(storage: Store): Summary[] | null {
  const raw = storage.getItem(historyKey)
  if (raw === null) return null
  const saved = JSON.parse(raw)
  if (saved?.consent !== true || !Array.isArray(saved.entries) || saved.entries.length > 30)
    throw new Error('Cronologia non valida')
  return saved.entries.map((entry: Summary) => project((name) => entry[name]))
}

export function setRetention(storage: Store, entries: Summary[] | null) {
  if (entries === null) {
    storage.removeItem(historyKey)
    return null
  }
  const safe = entries.slice(0, 30).map((entry) => project((name) => entry[name]))
  storage.setItem(historyKey, JSON.stringify({ consent: true, entries: safe }))
  return safe
}

export function appendHistory(storage: Store, summary: Summary) {
  // A different tab may have revoked consent during an in-flight test.
  const saved = readHistory(storage)
  return saved && setRetention(storage, [summary, ...saved])
}

export function trend(sample: Sample) {
  if (sample.state === 'skipped') return 'skipped'
  if (sample.state !== 'verified') return 'failure'
  if (!sample.operation || sample.operation === 'outside') return 'access'
  return sample.operation === 'passed' ? 'passed' : 'failure'
}
