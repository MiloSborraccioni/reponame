import type { Catalysts } from '../server/catalysts.ts'
import { intradayLimit, listing, type Quote } from './market.ts'
import type { Position } from './book.ts'
import { regularTime } from '../server/minutes.ts'

export type Reading = Catalysts & { quote: Quote | null }
export type Edition = { at: number; readings: Reading[] }
export type Slot = 'morning' | 'evening'
export type BriefingMode = 'off' | 'save' | 'notify'
export type Briefing = {
  at: number
  priorAt?: number
  signals: {
    code: string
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
  briefing?: BriefingMode
  editions?: Partial<Record<Slot, Briefing>>
}

// Display marks have already passed the feed's session and intradayQuote checks.
// Never use archived prices for a priority or local notification.
export function freshForAgenda(s: Position, now: number) {
  const t = s.marketMark?.timestamp
  const code = listing(s)
  return (
    !!code && !!t && t <= now && now - t <= intradayLimit && regularTime(code, t) && regularTime(code, now)
  )
}

export function changes(current: Reading, prior?: Reading) {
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
