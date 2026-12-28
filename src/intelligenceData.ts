import type { Catalysts } from '../server/catalysts.ts'
import { marketDate, quoteDate, type Quote } from './market.ts'

export type Reading = Catalysts & { quote: Quote | null }
export type Edition = { at: number; readings: Reading[] }
export type Monitor = { codes: string[]; latest?: Edition; prior?: Edition }

export const dailyMove = (q: Quote) =>
  q.previous && q.previous > 0 ? 100 * (q.price / q.previous - 1) : null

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

// One checkpoint per listing, direction/event and local trading date.
export function alerts(edition: Edition) {
  const keys: string[] = []
  for (const { code, quote, earnings } of edition.readings) {
    const day = marketDate(code, edition.at)
    if (quote && quote.timestamp <= edition.at && quoteDate(quote, edition.at) === day) {
      const move = dailyMove(quote)
      if (move !== null && Math.abs(move) >= 3) keys.push(`${day}:${code}:${move > 0 ? 'up' : 'down'}`)
    }
    for (const item of earnings?.items ?? []) {
      if (item.reportDate === day) keys.push(`${day}:${code}:${item.actual === null ? 'due' : 'out'}`)
    }
  }
  return [...new Set(keys)]
}
