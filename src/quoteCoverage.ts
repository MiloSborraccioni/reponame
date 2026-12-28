import { analyze, stockKey, type Book } from './book.ts'
import { markedBook, type Feed, type Quote } from './market.ts'

// Consent to use the archive for uncovered positions is independent of how
// many of the authorised quotes actually passed identity, date and age checks.
export function quoteCoverage(book: Book, feed: Feed, quotes: Quote[], now: number) {
  const coverage = markedBook(book, feed.mapping, quotes, now, true)
  const accepted = new Set(Array.from(coverage?.marks.keys() ?? [], (id) => feed.mapping[id]))
  const missing = Object.values(feed.mapping).filter((code) => !accepted.has(code))
  const marked = coverage && (feed.allowLocal || !coverage.local.length) ? coverage : null
  const subtotal =
    coverage && coverage.local.length
      ? analyze({ ...coverage, stocks: coverage.stocks.filter((s) => coverage.marks.has(stockKey(s))) }).nav
      : null
  return { marked, subtotal, missing, used: quotes.filter((q) => accepted.has(q.code)) }
}
