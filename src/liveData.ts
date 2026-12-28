import { freshFx, maxTickers, quoteDate, validCode, type Quote, type FxTick } from './market.ts'
import { regularTime } from './marketHours.ts'
export { freshFx, type FxTick }

export type Region = 'eu' | 'us'
export const regionOf = (code: string): Region => (code.endsWith('.US') ? 'us' : 'eu')
export type Channel = Region | 'forex'
export const channelOf = (code: string): Channel => (code === 'EURUSD' ? 'forex' : regionOf(code))
export const wireSymbol = (code: string) => (regionOf(code) === 'us' ? code.slice(0, -3) : code)
export type LiveEvent =
  | { kind: 'ready'; region: Channel }
  | { kind: 'error'; region: Channel; message: string }
  | { kind: 'fx'; tick: FxTick }
  | { kind: 'ticks'; quotes: Quote[] }
  | { kind: 'pulse' | 'renew' }

export function allowedCodes(codes: unknown, live = false): codes is string[] {
  return (
    Array.isArray(codes) &&
    codes.length > 0 &&
    codes.length <= maxTickers &&
    codes.every((code) => validCode(code) || (live && code === 'EURUSD')) &&
    new Set(codes).size === codes.length
  )
}

// Indicative conversion only, not an executable price or a ledger rate.
export function euroDollar({ s, a, b, t }: Record<string, unknown>, now: number) {
  if (
    s !== 'EURUSD' ||
    typeof t !== 'number' ||
    typeof a !== 'number' ||
    typeof b !== 'number' ||
    b <= 0 ||
    b > a
  )
    return
  const tick = { rate: (a + b) / 2, timestamp: t }
  if (freshFx(tick, now)) return tick
}

// Membership in the correct channel is essential: a plain US symbol is not
// interchangeable with the same company's secondary European listing.
export function tradeFor(
  symbols: Map<string, string>,
  raw: Record<string, unknown>,
  now: number,
): Quote | undefined {
  const code = typeof raw.s === 'string' && symbols.get(raw.s)
  if (
    !code ||
    typeof raw.p !== 'number' ||
    typeof raw.t !== 'number' ||
    !Number.isSafeInteger(raw.t) ||
    (raw.ms !== 'open' && !(raw.ms === 'extended-hours' && regionOf(code) === 'us'))
  )
    return
  const q: Quote = { code, price: raw.p, timestamp: raw.t, session: raw.ms, source: 'Cboe', previous: null }
  if (quoteDate(q, now)) return sessionTick(q)
}

// A provider flag cannot open a closed venue. Keep the print read-only.
function sessionTick(q: Quote): Quote {
  return q.session === 'open' && !regularTime(q.code, q.timestamp) ? { ...q, session: 'extended-hours' } : q
}

export function recentTicks(codes: string[], latest: Quote[], now: number) {
  const byCode = new Map<string, Quote>()
  for (const q of latest) {
    if (q?.source !== 'Cboe' || !codes.includes(q.code) || !quoteDate(q, now)) continue
    if ((byCode.get(q.code)?.timestamp ?? 0) <= q.timestamp) byCode.set(q.code, sessionTick(q))
  }
  return [...byCode.values()]
}
