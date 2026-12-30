import type { Catalysts } from '../server/catalysts.ts'
import { intradayLimit, listing, type Quote } from './market.ts'
import type { Position } from './book.ts'
import { regularTime } from './marketHours.ts'

export type Reading = Catalysts & { quote: Quote | null }
export type Edition = { at: number; readings: Reading[] }
export type Slot = 'morning' | 'evening'
export type BriefingMode = 'off' | 'save' | 'notify'
export type Briefing = {
  at: number
  priorAt?: number
  signals: {
    code: string
    at?: number
    priorAt?: number
    price: number | null
    minute?: number
    articles: number | null
    reports: number | null
    headline?: string
    reportDate?: string
    change: ReturnType<typeof changes>
  }[]
}
export type Monitor = {
  codes: string[]
  latest?: Edition
  prior?: Edition
  archive?: Record<string, { latest: Edition; prior?: Edition }>
  materialAlerts?: boolean
  briefing?: BriefingMode
  editions?: Partial<Record<Slot, Briefing>>
}

export function nextCodes(m: Monitor) {
  const last = m.latest?.readings.at(-1)?.code
  const offset = last && m.codes.length ? (m.codes.indexOf(last) + 1) % m.codes.length : 0
  return m.codes.slice(offset, offset + 3)
}

export function readingsFor(m: Monitor, code: string) {
  return m.latest?.readings.some((r) => r.code === code)
    ? { latest: m.latest, prior: m.prior }
    : m.archive?.[m.codes[Math.floor(m.codes.indexOf(code) / 3) * 3]]
}

export function developments(current: Reading, prior: Reading | undefined, at: number) {
  if (prior?.code !== current.code) return { revisions: [], headlines: [] }
  const revisions = (current.earnings?.items ?? []).flatMap((e) => {
    if (!e.periodEnd || !e.currency || e.estimate === null || e.actual !== null || !e.upcoming) return []
    const match = (r: typeof e) =>
      r.periodEnd === e.periodEnd && r.currency === e.currency && r.reportDate === e.reportDate
    const old = prior.earnings?.items.filter(match)
    if (old?.length !== 1 || current.earnings?.items.filter(match).length !== 1) return []
    const before = old[0]
    if (before.actual !== null || before.estimate === null || before.estimate === e.estimate) return []
    const delta =
      before.estimate === 0 ? null : (100 * (e.estimate - before.estimate)) / Math.abs(before.estimate)
    return [{ period: e.periodEnd, currency: e.currency, from: before.estimate, to: e.estimate, delta }]
  })
  const headlines = (current.news?.items ?? []).filter(
    (n) =>
      prior.news &&
      !prior.news.items.some((p) => p.link === n.link) &&
      Date.parse(n.date) <= at &&
      at - Date.parse(n.date) < 86400000 &&
      /\b(profit warning|guidance (cut|raised|lowered)|cuts? (outlook|guidance)|restatement|insolvency|bankruptcy|takeover bid|offerta pubblica di acquisto|taglia le stime|avviso sugli utili|insolvenza)\b/i.test(
        n.title,
      ),
  )
  return { revisions, headlines }
}

// Display marks have already passed the feed's session and intradayQuote checks.
// Never use archived prices for a priority or local notification.
export function freshForAgenda(s: Position, now: number) {
  if (s.marketMark?.lastTradeDate) return false
  const t = s.marketMark?.timestamp
  const code = listing(s)
  return (
    !!code && !!t && t <= now && now - t <= intradayLimit && regularTime(code, t) && regularTime(code, now)
  )
}

export function changes(current: Reading, prior?: Reading) {
  if (prior?.code !== current.code) prior = undefined
  const quote = current.quote
  const before = prior?.quote
  const delta =
    quote && before && quote.timestamp > before.timestamp ? 100 * (quote.price / before.price - 1) : null
  const headlines =
    prior?.news && current.news
      ? current.news.items.filter((item) => !prior.news!.items.some((old) => old.link === item.link)).length
      : null
  const results =
    prior?.earnings && current.earnings
      ? current.earnings.items.filter(
          (item) =>
            item.actual !== null &&
            prior.earnings!.items.some(
              (old) =>
                old.periodEnd === item.periodEnd && old.reportDate === item.reportDate && old.actual === null,
            ),
        ).length
      : null
  return { delta, headlines, results }
}
