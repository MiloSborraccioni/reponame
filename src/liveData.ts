import { maxTickers, quoteDate, validCode, type Quote } from './market.ts'

export type Region = 'eu' | 'us'
export const regionOf = (code: string): Region => (code.endsWith('.US') ? 'us' : 'eu')
export const wireSymbol = (code: string) => (regionOf(code) === 'us' ? code.slice(0, -3) : code)
export type LiveEvent =
  | { kind: 'ready'; region: Region }
  | { kind: 'error'; region: Region; message: string }
  | { kind: 'ticks'; quotes: Quote[] }
  | { kind: 'pulse' | 'renew' }

export function allowedCodes(codes: unknown): codes is string[] {
  return (
    Array.isArray(codes) &&
    codes.length > 0 &&
    codes.length <= maxTickers &&
    codes.every(validCode) &&
    new Set(codes).size === codes.length
  )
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
  if (quoteDate(q, now)) return q
}

export function recentTicks(codes: string[], latest: Quote[], now: number) {
  const byCode = new Map<string, Quote>()
  for (const q of latest) {
    if (q?.source !== 'Cboe' || !codes.includes(q.code) || !quoteDate(q, now)) continue
    if ((byCode.get(q.code)?.timestamp ?? 0) <= q.timestamp) byCode.set(q.code, q)
  }
  return [...byCode.values()]
}
