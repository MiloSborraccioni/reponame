import { calendarDate } from './book.ts'
import { listingFilter } from './listingSearch.ts'
import { validCode, type Candidate } from './market.ts'

export const rules = {
  days: 5,
  minPE: 4,
  valuePE: 16,
  maxPE: 35,
  minPeers: 5,
  minWeek: -2,
  momentum: 2,
  maxWeek: 8,
  income: 3,
  maxYield: 8,
}

type Observation = Candidate & { pe: number; week: number }
export type Strategy = 'core' | 'quality' | 'garp' | 'compounder' | 'special' | 'tactical'
export type Idea = Observation & {
  strategy?: Strategy
  momentum: boolean
  income: boolean
  benchmark: { median: number; peers: number } | null
}

export function missingSector(sector: string) {
  return ['', '-', '—', 'n/a', 'n.d.', 'unknown', 'other', 'null', 'none'].includes(
    sector.trim().toLowerCase(),
  )
}

function sectorBenchmark(stock: Observation, sample: Observation[]) {
  const sector = stock.sector.trim().toLowerCase()
  if (missingSector(sector)) return null
  const values = sample
    .filter(
      (s) =>
        s !== stock &&
        s.recoveredBy === stock.recoveredBy &&
        s.date === stock.date &&
        s.sector.trim().toLowerCase() === sector,
    )
    .map((s) => s.pe)
    .sort((a, b) => a - b)
  const peers = values.length
  if (peers < rules.minPeers) return null
  const mid = Math.floor(peers / 2)
  const median = peers % 2 ? values[mid] : values[mid - 1] / 2 + values[mid] / 2
  return { median, peers }
}

export function missingMetrics({ eps, week, yieldPct }: Candidate) {
  const gaps = []
  if (!Number.isFinite(eps)) gaps.push('utile per azione (EPS)')
  if (week === null || !Number.isFinite(week) || week <= -100) gaps.push('variazione a cinque sedute')
  if (yieldPct !== null && (!Number.isFinite(yieldPct) || yieldPct < 0 || yieldPct > 100))
    gaps.push('rendimento da dividendo')
  return gaps
}

// One exclusion per row, in the order checked. Never choose between conflicting quotes.
export function opportunities(rows: Candidate[], venue: string, asOf: string, strategy: Strategy = 'core') {
  const excluded = {
    invalid: 0,
    duplicate: 0,
    stale: 0,
    missing: 0,
    valuation: 0,
    extremes: 0,
    weak: 0,
    peers: 0,
    expensive: 0,
  }
  const sample: Observation[] = []
  const ideas: Idea[] = []
  const rejected = new Map<string, keyof typeof excluded>()
  function reject(stock: Candidate, reason: keyof typeof excluded) {
    excluded[reason]++
    if (stock?.code) rejected.set(stock.code, reason)
  }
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
      reject(row, 'invalid')
      continue
    }
    if (counts.get(row.code) !== 1) {
      reject(row, 'duplicate')
      continue
    }
    if (Date.parse(asOf) - Date.parse(row.date) > rules.days * 86400000) {
      reject(row, 'stale')
      continue
    }
    const { eps, week } = row
    if (eps === null || week === null || missingMetrics(row).length) {
      reject(row, 'missing')
      continue
    }
    const pe = row.price / eps
    if (eps <= 0 || !Number.isFinite(pe) || pe <= 0) {
      reject(row, 'valuation')
      continue
    }
    sample.push({ ...row, pe, week })
  }
  // Benchmark against the validated sample, not just winners or the user's filtered subset.
  for (const stock of sample) {
    const { pe, week, yieldPct } = stock
    if (pe < rules.minPE || pe > rules.maxPE) {
      reject(stock, 'valuation')
      continue
    }
    if (week < rules.minWeek || week > rules.maxWeek || (yieldPct !== null && yieldPct > rules.maxYield)) {
      reject(stock, 'extremes')
      continue
    }
    const momentum = week >= rules.momentum
    const income = yieldPct !== null && yieldPct >= rules.income
    const relative = pe > rules.valuePE
    if (
      (strategy === 'core' && !momentum && (!income || relative)) ||
      (strategy === 'tactical' && week < 3)
    ) {
      reject(stock, 'weak')
      continue
    }
    const benchmark = sectorBenchmark(stock, sample)
    if ((relative || strategy === 'garp') && !benchmark) {
      reject(stock, 'peers')
      continue
    }
    if (relative && benchmark && pe > benchmark.median) {
      reject(stock, 'expensive')
      continue
    }
    ideas.push({ ...stock, momentum, income, benchmark, strategy })
  }
  ideas.sort(
    (a, b) =>
      Number(b.momentum && b.income) - Number(a.momentum && a.income) ||
      a.pe - b.pe ||
      b.date.localeCompare(a.date) ||
      a.code.localeCompare(b.code),
  )
  return { ideas, excluded, rejected }
}

export const noFilters = { search: '', maxPE: '', minYield: '' }
function decimal(value: string) {
  return /^\d+(?:[.,]\d+)?$/.test(value.trim()) ? Number(value.trim().replace(',', '.')) : NaN
}

export function shortlist(ideas: Idea[], filters = noFilters) {
  const matchesListing = listingFilter(filters.search)
  const maxPE = filters.maxPE.trim() ? decimal(filters.maxPE) : rules.maxPE
  const minYield = filters.minYield.trim() ? decimal(filters.minYield) : null
  const invalid = !Number.isFinite(maxPE) || maxPE <= 0 || (minYield !== null && !Number.isFinite(minYield))
  const matches = invalid
    ? []
    : ideas.filter(
        (idea) =>
          matchesListing(idea) &&
          idea.pe <= maxPE &&
          (minYield === null || (idea.yieldPct !== null && idea.yieldPct >= minYield)),
      )
  return { picks: matches, matched: matches.length, invalid }
}
