import { analyze, stockKey, total, type Book } from './book.ts'
import {
  acceptedPrices,
  directQuote,
  freshFx,
  markedBook,
  type Feed,
  type FxTick,
  type Quote,
} from './market.ts'

// Consent to use the archive for uncovered positions is independent of how
// many of the authorised quotes actually passed identity, date and age checks.
export function quoteCoverage(book: Book, feed: Feed, quotes: Quote[], now: number, tick?: FxTick | null) {
  const hasUsd = book.stocks.some((s) => s.currency === 'USD')
  const fx = hasUsd && feed.forex && tick && freshFx(tick, now) ? tick : undefined
  const fxIssue =
    !hasUsd || fx
      ? ''
      : `EUR/USD ${!feed.forex ? 'non incluso nel flusso' : tick !== undefined ? 'scaduto o non valido' : 'non disponibile'} · posizioni USD escluse dal valore coperto`
  const coverage = markedBook(book, feed.mapping, quotes, now, true, fx)
  const prices = coverage?.prices ?? acceptedPrices(book, feed.mapping, quotes, now)
  const missing = Object.values(feed.mapping).filter((code) => !prices.has(code))
  const marked = coverage && (feed.allowLocal || !coverage.local.length) ? coverage : null
  const mode: 'archive' | 'mixed' | 'current' = !marked
    ? 'archive'
    : marked.local.length
      ? 'mixed'
      : 'current'
  const covered = coverage?.stocks.filter((s) => coverage.marks.has(stockKey(s))) ?? []
  const used = covered.map((s) => prices.get(feed.mapping[stockKey(s)])!)
  const subtotal = coverage ? analyze({ ...coverage, stocks: covered }).nav : null
  // Compare like with like: freeze numerator and denominator at ledger prices.
  const weight = total(
    analyze(book)
      .rows.filter((row) => coverage?.marks.has(row.id))
      .map((row) => row.weight),
  )
  const timestamps = used.map((q) => q.timestamp)
  if (fx && covered.some((s) => s.currency === 'USD')) timestamps.push(fx.timestamp)
  const oldest = timestamps.length ? Math.min(...timestamps) : null
  return {
    marked,
    mode,
    fx,
    fxIssue,
    subtotal,
    missing,
    used,
    prices,
    weight,
    freshCount: used.length,
    priceCount: prices.size,
    sources: [...new Set(used.map((q) => q.source ?? 'EODHD'))],
    directCount: used.filter((q) => directQuote(q, now)).length,
    oldest,
    delayMs: oldest === null ? null : Math.max(0, now - oldest),
  } as const
}
