import { calendarDate, today } from './book.ts'

export type Dcf = {
  cash: number
  growth: number
  discount: number
  terminal: number
  years: number
  date: string
  source: string
}
export function validDcf(m: Dcf) {
  return (
    !!m &&
    Object.keys(m).length === 7 &&
    calendarDate(m.date) &&
    m.date <= today() &&
    typeof m.source === 'string' &&
    !!m.source.trim() &&
    m.source.length <= 180 &&
    [m.cash, m.growth, m.discount, m.terminal].every(Number.isFinite) &&
    m.cash > 0 &&
    m.cash <= 1e7 &&
    Number.isInteger(m.years) &&
    m.years >= 1 &&
    m.years <= 15 &&
    m.growth >= -50 &&
    m.growth <= 60 &&
    m.discount >= 1 &&
    m.discount <= 50 &&
    m.terminal >= -5 &&
    m.terminal <= 6 &&
    m.discount - m.terminal >= 1
  )
}

// Equity cash flows per share, discounted at cost of equity, not WACC.
export function dcf(m: Dcf, price: number) {
  if (!validDcf(m) || !Number.isFinite(price) || price <= 0) return
  function project(growth: number) {
    const ratio = (100 + growth) / (100 + m.discount)
    const flows = Array.from({ length: m.years }, (_, i) => m.cash * ratio ** (i + 1))
    const tail = (flows.at(-1)! * (100 + m.terminal)) / (m.discount - m.terminal)
    const value = flows.reduce((n, x) => n + x, tail)
    return { value, terminalWeight: (tail / value) * 100, gap: (value / price - 1) * 100 }
  }
  let low = -50,
    high = 60
  const bounded = project(low).value <= price && project(high).value >= price
  for (let i = 0; bounded && i < 60; i++) {
    const mid = (low + high) / 2
    if (project(mid).value < price) low = mid
    else high = mid
  }
  const result = project(m.growth)
  if (!Number.isFinite(result.gap)) return
  return { ...result, implied: bounded ? (low + high) / 2 : null }
}
