import { calendarDate, total, type Analysis, type Book } from './book.ts'
import { savedScenarios } from './valuationPaths.ts'
import { validIsin } from './isin.ts'

// A dated observation is not a live price. A valid identifier is not proof of feed coverage.
export function readiness(book: Book, stats: Analysis, day: string) {
  const coverage = (test: (s: Analysis['rows'][number]) => boolean) => {
    const missing = stats.rows.filter((s) => !test(s))
    const complete = stats.rows.length - missing.length
    return {
      missing,
      complete,
      weight: complete ? Math.max(0, 100 - total(missing.map((s) => s.weight))) : 0,
    }
  }
  const dated = (date?: string) => calendarDate(date) && date <= day
  return {
    identity: coverage((s) => !!s.isin && validIsin(s.isin)),
    daily: coverage((s) => Number.isFinite(s.dayEUR)),
    theses: coverage((s) => {
      const t = book.theses[s.id]
      return !!(t?.idea?.trim() && t.invalid?.trim() && calendarDate(t.review))
    }),
    models: coverage((s) => !!savedScenarios(book.models?.[s.id], s.price, day).length),
    fxAge: dated(book.fxDate) ? (Date.parse(day) - Date.parse(book.fxDate)) / 86400000 : null,
  }
}
