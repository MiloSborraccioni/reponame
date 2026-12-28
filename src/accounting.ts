import { closedSummary } from './activity.ts'
import {
  calendarDate,
  fmt,
  stockKey,
  today,
  total,
  validFx,
  type Book,
  type Execution,
  type Stock,
} from './book.ts'

// Independent of book.snapshots, which value securities only. Each point
// attests to the entire interval since its predecessor, including cash.
export type Closing = {
  date: string
  securities: number
  // EUR balance, or the aggregate EUR equivalent for pre-split records.
  cash: number
  cashUsd?: number
  // USD per EUR on this closing date, shared by cash and the US index.
  cashFx?: number
  flow: number
  // The pre-existing custom series has no documented regional identity.
  index?: number
  europeTR?: number
  usTR?: number
  taxes?: number
  fxImpact?: number
}
export type DividendForecast = {
  date: string
  symbol: string
  name: string
  currency: Stock['currency']
  netEUR: number
}
export type AccountingData = { closings: Closing[]; forecasts?: DividendForecast[] }

export const usdEquivalent = (p: Closing) => (p.cashUsd ? p.cashUsd / p.cashFx! : 0)
export const liquidity = (p: Closing) => total([p.cash, usdEquivalent(p)])
export const nav = (p: Closing) => total([p.securities, p.cash, usdEquivalent(p)])
const money = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e12
const validLevel = (n?: number) => n === undefined || (money(n) && n > 0)

export function usLevelEUR({ usTR, cashFx }: Pick<Closing, 'usTR' | 'cashFx'>) {
  if (usTR === undefined || !validLevel(usTR) || cashFx === undefined || !validFx(cashFx)) return null
  const level = usTR / cashFx
  return Number.isFinite(level) && level > 0 ? level : null
}

export function validAccounting(raw: unknown): raw is AccountingData {
  const rows = (raw as AccountingData)?.closings
  if (!Array.isArray(rows) || rows.length > 5000) return false
  const forecasts = (raw as AccountingData).forecasts
  if (forecasts !== undefined) {
    if (!Array.isArray(forecasts) || forecasts.length > 2000) return false
    const seen = new Set<string>()
    for (const f of forecasts) {
      if (
        !f ||
        !calendarDate(f.date) ||
        typeof f.symbol !== 'string' ||
        !/^[A-Z0-9.-]{1,16}:[A-Z0-9.-]{1,16}$/.test(f.symbol) ||
        typeof f.name !== 'string' ||
        !f.name.trim() ||
        f.name.length > 100 ||
        !['EUR', 'USD'].includes(f.currency) ||
        !money(f.netEUR) ||
        f.netEUR <= 0
      )
        return false
      const key = f.date + f.symbol
      if (seen.has(key)) return false
      seen.add(key)
    }
  }
  const now = today()
  return rows.every(
    (r, i) =>
      r &&
      calendarDate(r.date) &&
      r.date <= now &&
      (i ? r.date > rows[i - 1].date : r.flow === 0 && r.taxes === undefined && r.fxImpact === undefined) &&
      [r.securities, r.cash, r.flow].every(money) &&
      (r.cashUsd === undefined
        ? r.cashFx === undefined || r.usTR !== undefined
        : money(r.cashUsd) &&
          (r.cashFx === undefined ? r.cashUsd === 0 : validFx(r.cashFx)) &&
          money(usdEquivalent(r))) &&
      r.securities >= 0 &&
      nav(r) > 0 &&
      nav(r) > r.flow &&
      validLevel(r.index) &&
      validLevel(r.europeTR) &&
      (r.usTR === undefined || usLevelEUR(r) !== null) &&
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
const growth = (start?: number | null, end?: number | null) =>
  start && end ? finite((end / start - 1) * 100) : null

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
  const benchmark = growth(first.index, last.index)
  const europe = growth(first.europeTR, last.europeTR)
  const usDollar = growth(first.usTR, last.usTR)
  // Convert both levels before taking their ratio. Changes in the
  // exchange rate compound with, rather than add to, index returns.
  const usEuro = growth(usLevelEUR(first), usLevelEUR(last))
  const excess = (base: number | null) => (twr != null && base != null ? finite(twr - base) : null)
  const sum = (key: 'taxes' | 'fxImpact') =>
    spans.every((p) => p[key] !== undefined) ? total(spans.map((p) => p[key]!)) : null
  return {
    first,
    last,
    netFlows,
    profit,
    twr,
    benchmark,
    europe,
    europeExcess: excess(europe),
    usDollar,
    usEuro,
    usExcess: excess(usEuro),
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

// The journal covers calendar dates, even when the NAV series starts later
// or stops mid-month. A reported lot result is never a cash movement.
export function accountingJournal(book: Book, period = '') {
  if (book.demo) return null
  const trades = book.trades.filter((t) => t.date.startsWith(period))
  const lots = (book.activity?.closed ?? [])
    .filter((lot) => lot.closed.startsWith(period))
    .sort((a, b) => b.closed.localeCompare(a.closed))
  const byListing = new Map<string, typeof lots>()
  for (const lot of lots) {
    const key = JSON.stringify([lot.symbol, lot.name, lot.currency])
    if (!byListing.has(key)) byListing.set(key, [])
    byListing.get(key)!.push(lot)
  }
  return {
    trades,
    totals: ledgerTotals(trades),
    lots,
    photos: lots.length ? closedSummary(lots) : null,
    photoGroups: [...byListing]
      .map(([key, rows]) => ({ key, listing: rows[0], count: rows.length, net: closedSummary(rows).net }))
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net)),
  }
}

// Compare what the two records actually say, not whether the original lot
// is still held. Trades and CSV replacements may have changed the book.
export function compareHoldings(book: Book) {
  if (book.demo || !book.activity) return []
  const originals = new Map(book.activity.open.map((lot) => [lot.symbol, lot]))
  const current = new Map(book.stocks.map((s) => [stockKey(s), s]))
  return [...new Set([...originals.keys(), ...current.keys()])].map((symbol) => {
    const photo = originals.get(symbol)
    const stock = current.get(symbol)
    const differences: string[] = []
    if (!photo) differences.push('Solo in portafoglio')
    else if (!stock) differences.push('Solo in foto')
    else {
      if (photo.name !== stock.name) differences.push('Nome')
      if (photo.currency !== stock.currency) differences.push('Valuta')
      if (photo.qty !== stock.quantity) differences.push('Quantità')
      if (photo.cost !== stock.cost) differences.push('Carico')
      if (photo.opened !== stock.opened) differences.push(stock.opened ? 'Apertura' : 'Apertura assente')
    }
    return { symbol, photo, stock, differences }
  })
}

// A snapshot can corroborate the securities component on the same day,
// never the cash, flows or full NAV. Old archives can have repeated dates.
export function compareSecurities(book: Book, period = '') {
  if (book.demo) return []
  const values = new Map<string, number[]>()
  for (const { date, value } of book.snapshots) {
    if (!values.has(date)) values.set(date, [])
    values.get(date)!.push(value)
  }
  const closes = new Map(book.accounting?.closings.map((p) => [p.date, p.securities]))
  return [...new Set([...values.keys(), ...closes.keys()])]
    .filter((date) => date.startsWith(period))
    .sort()
    .reverse()
    .map((date) => {
      const [value, duplicate] = values.get(date) ?? []
      const securities = closes.get(date)
      const status =
        duplicate != null
          ? 'Rilevazioni multiple'
          : value == null
            ? 'Solo chiusura'
            : securities == null
              ? 'Solo rilevazione'
              : fmt(value) === fmt(securities)
                ? 'Titoli allineati'
                : 'Valori diversi'
      return { date, value: duplicate == null ? value : undefined, securities, status }
    })
}

// Forecasts are manually estimated total net payments. Grouped by year,
// never promoted to journal events or matched to a specific ex-date.
export function dividendPlan(data: AccountingData, trades: Execution[], year: string) {
  const expected = (data.forecasts ?? []).filter((f) => f.date.startsWith(year + '-'))
  const paid = trades.filter((t) => t.type === 'Dividendo' && t.date.startsWith(year + '-'))
  const sum = (ns: number[]) => (ns.length ? total(ns) : null)
  return {
    expected: sum(expected.map((f) => f.netEUR)),
    paid: sum(paid.map((t) => t.cash)),
    entries: [
      ...expected.map((f) => ({ ...f, estimate: true, value: f.netEUR })),
      ...paid.map((t) => ({ ...t, estimate: false, value: t.cash })),
    ].sort((a, b) => a.date.localeCompare(b.date)),
  }
}

// Current sector is an annotated lookup, not a trade-time fact. Never
// match on a bare ticker, a changed issuer or a later reopening.
type Sale = Pick<Execution, 'symbol' | 'name' | 'currency' | 'realized' | 'date'> & { tactical?: boolean }
export function realizedGroups(stocks: Stock[], sales: Sale[], bySector: boolean) {
  const listings = new Map<string, Stock | undefined>()
  for (const s of stocks) {
    const id = stockKey(s)
    listings.set(id, listings.has(id) ? undefined : s)
  }
  type Group = { key: string; sector?: string; symbol: string; name: string; currency: string; sales: Sale[] }
  const groups = new Map<string, Group>()
  for (const t of sales) {
    const stock = listings.get(t.symbol)
    const sector =
      stock &&
      stock.name === t.name &&
      stock.currency === t.currency &&
      (!stock.opened || stock.opened < t.date)
        ? stock.sector
        : undefined
    const key = bySector ? JSON.stringify([sector]) : JSON.stringify([t.symbol, t.name, t.currency, sector])
    const group = groups.get(key) ?? {
      key,
      sector,
      symbol: t.symbol,
      name: t.name,
      currency: t.currency,
      sales: [],
    }
    group.sales.push(t)
    groups.set(key, group)
  }
  return [...groups.values()]
    .map(({ sales, ...info }) => {
      const strategy = (value?: boolean) =>
        total(
          sales
            .filter((t) => (typeof t.tactical === 'boolean' ? t.tactical === value : value === undefined))
            .map((t) => t.realized),
        )
      return {
        ...info,
        net: total(sales.map((t) => t.realized)),
        tactical: strategy(true),
        strategic: strategy(false),
        other: strategy(),
      }
    })
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
}
