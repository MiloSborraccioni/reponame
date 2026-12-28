import { calendarDate } from './book.ts'
import { validCode, type Candidate } from './market.ts'

export const limit = 3
export const rules = {
  days: 5,
  minPE: 4,
  maxPE: 16,
  minWeek: -2,
  momentum: 2,
  maxWeek: 8,
  income: 3,
  maxYield: 8,
}

export type Idea = Candidate & {
  pe: number
  week: number
  momentum: boolean
  income: boolean
}

// One exclusion per row, in the order checked. Never choose between conflicting quotes.
export function opportunities(rows: Candidate[], venue: string, asOf: string) {
  const excluded = { invalid: 0, duplicate: 0, stale: 0, missing: 0, valuation: 0, extremes: 0, weak: 0 }
  const ideas: Idea[] = []
  const counts = new Map<string, number>()
  for (const row of rows) {
    if (validCode(row?.code)) counts.set(row.code, (counts.get(row.code) ?? 0) + 1)
  }
  for (const row of rows) {
    if (
      !validCode(row?.code) ||
      !row.code.endsWith(`.${venue}`) ||
      typeof row.name !== 'string' ||
      !row.name.trim() ||
      typeof row.sector !== 'string' ||
      !Number.isFinite(row.price) ||
      row.price <= 0 ||
      row.price > 1e12 ||
      !Number.isFinite(row.cap) ||
      row.cap <= 0 ||
      !calendarDate(asOf) ||
      !calendarDate(row.date) ||
      row.date > asOf ||
      [0, 6].includes(new Date(row.date).getUTCDay())
    ) {
      excluded.invalid++
      continue
    }
    if (counts.get(row.code) !== 1) {
      excluded.duplicate++
      continue
    }
    if (Date.parse(asOf) - Date.parse(row.date) > rules.days * 86400000) {
      excluded.stale++
      continue
    }
    const { eps, week, yieldPct } = row
    if (
      eps === null ||
      !Number.isFinite(eps) ||
      week === null ||
      !Number.isFinite(week) ||
      week <= -100 ||
      (yieldPct !== null && (!Number.isFinite(yieldPct) || yieldPct < 0 || yieldPct > 100))
    ) {
      excluded.missing++
      continue
    }
    const pe = row.price / eps
    if (eps <= 0 || pe < rules.minPE || pe > rules.maxPE) {
      excluded.valuation++
      continue
    }
    if (week < rules.minWeek || week > rules.maxWeek || (yieldPct !== null && yieldPct > rules.maxYield)) {
      excluded.extremes++
      continue
    }
    const momentum = week >= rules.momentum
    const income = yieldPct !== null && yieldPct >= rules.income
    if (!momentum && !income) {
      excluded.weak++
      continue
    }
    ideas.push({ ...row, pe, week, momentum, income })
  }
  ideas.sort(
    (a, b) =>
      Number(b.momentum && b.income) - Number(a.momentum && a.income) ||
      a.pe - b.pe ||
      b.date.localeCompare(a.date) ||
      a.code.localeCompare(b.code),
  )
  return { ideas, excluded }
}

export const noFilters = { search: '', maxPE: '', minYield: '' }
function decimal(value: string) {
  return /^\d+(?:[.,]\d+)?$/.test(value.trim()) ? Number(value.trim().replace(',', '.')) : NaN
}

export function shortlist(ideas: Idea[], filters = noFilters) {
  const query = filters.search.trim().toLowerCase()
  const maxPE = filters.maxPE.trim() ? decimal(filters.maxPE) : rules.maxPE
  const minYield = filters.minYield.trim() ? decimal(filters.minYield) : null
  const invalid = !Number.isFinite(maxPE) || maxPE <= 0 || (minYield !== null && !Number.isFinite(minYield))
  const matches = invalid
    ? []
    : ideas.filter(
        (idea) =>
          [idea.code, idea.name, idea.sector].join(' ').toLowerCase().includes(query) &&
          idea.pe <= maxPE &&
          (minYield === null || (idea.yieldPct !== null && idea.yieldPct >= minYield)),
      )
  return { picks: matches.slice(0, limit), matched: matches.length, invalid }
}
