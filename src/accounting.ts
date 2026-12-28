import { calendarDate, today, total, type Execution } from './book.ts'

// Independent of book.snapshots, which value securities only. Each point
// attests to the entire interval since its predecessor, including cash.
export type Closing = {
  date: string
  securities: number
  cash: number
  flow: number
  index?: number
  taxes?: number
  fxImpact?: number
}
export type AccountingData = { closings: Closing[] }

export const nav = (p: Closing) => total([p.securities, p.cash])
const money = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e12

export function validAccounting(raw: unknown): raw is AccountingData {
  const rows = (raw as AccountingData)?.closings
  if (!Array.isArray(rows) || rows.length > 5000) return false
  const now = today()
  return rows.every(
    (r, i) =>
      r &&
      calendarDate(r.date) &&
      r.date <= now &&
      (i ? r.date > rows[i - 1].date : r.flow === 0 && r.taxes === undefined && r.fxImpact === undefined) &&
      [r.securities, r.cash, r.flow].every(money) &&
      r.securities >= 0 &&
      nav(r) > 0 &&
      nav(r) > r.flow &&
      (r.index === undefined || (money(r.index) && r.index > 0)) &&
      (r.taxes === undefined || money(r.taxes)) &&
      (r.fxImpact === undefined || money(r.fxImpact)),
  )
}

// Investor-perspective cash flows on ACT/365. Only solve conventional
// sequences (a single sign change), never pick an arbitrary IRR root.
function irr(points: Closing[]) {
  const first = Date.parse(points[0].date)
  const flows = points.map((p, i) => ({
    years: (Date.parse(p.date) - first) / 31_536_000_000,
    amount: i === 0 ? -nav(p) : (i === points.length - 1 ? nav(p) : 0) - p.flow,
  }))
  const split = flows.find((f) => f.amount > 0)!
  if (flows.some((f) => f.years > split.years && f.amount < 0)) return null
  // Anchor discounting at the sign change. Normalize exponents as well
  // to keep the residual finite even on very long intervals.
  const npv = (rate: number) => {
    const anchor = rate >= 0 ? 0 : flows.at(-1)!.years
    return total(flows.map((f) => f.amount * Math.exp(rate * (anchor - f.years))))
  }
  let lo = Math.log(0.0001),
    hi = Math.log(10_000)
  if (npv(lo) < 0 || npv(hi) > 0) return null
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    const residual = npv(mid)
    if (!residual) return 100 * Math.expm1(mid)
    if (residual > 0) lo = mid
    else hi = mid
  }
  return Math.expm1((lo + hi) / 2) * 100
}

// Calendar results require an exact prior close. A trailing partial
// period is explicit; never interpolate a missing month or year's end.
export function periodBounds(period: string) {
  if (!period) return { from: '', to: today() }
  const start = period + (period.length === 4 ? '-01-01' : '-01')
  const end = new Date(start)
  if (period.length === 4) end.setUTCFullYear(end.getUTCFullYear() + 1)
  else end.setUTCMonth(end.getUTCMonth() + 1)
  const previous = (ms: number) => new Date(ms - 86400000).toISOString().slice(0, 10)
  return { from: previous(Date.parse(start)), to: previous(end.getTime()) }
}

const finite = (n: number) => (Number.isFinite(n) ? n : null)
export function performanceOf(data: AccountingData, period = '') {
  if (!validAccounting(data)) return null
  const { from, to } = periodBounds(period)
  const points = data.closings.filter((p) => p.date >= from && p.date <= to)
  if (points.length < 2) return null
  const first = points[0],
    last = points.at(-1)!
  if (period && (first.date !== from || (last.date !== to && data.closings.at(-1) !== last))) return null
  const spans = points.slice(1)
  const netFlows = total(spans.map((p) => p.flow))
  const profit = total([nav(last), -nav(first), -netFlows])
  const logGrowth = total(spans.map((p, i) => Math.log((nav(p) - p.flow) / nav(points[i]))))
  const twr = finite(Math.expm1(logGrowth) * 100)
  const benchmark = first.index && last.index ? finite((last.index / first.index - 1) * 100) : null
  const sum = (key: 'taxes' | 'fxImpact') =>
    spans.every((p) => p[key] !== undefined) ? total(spans.map((p) => p[key]!)) : null
  return {
    first,
    last,
    netFlows,
    profit,
    twr,
    benchmark,
    xirr: irr(points),
    taxes: sum('taxes'),
    fxImpact: sum('fxImpact'),
  }
}

export function ledgerTotals(rows: Execution[]) {
  if (!rows.length) return null
  return {
    sales: total(rows.filter((t) => t.type === 'Vendita').map((t) => t.realized)),
    dividends: total(rows.filter((t) => t.type === 'Dividendo').map((t) => t.cash)),
    fees: total(rows.map((t) => t.fee / (t.currency === 'USD' ? t.fx : 1))),
    cash: total(rows.map((t) => t.cash)),
  }
}
