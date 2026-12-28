import { validIsin } from './isin.ts'
import { intradayLimit, marketDate } from './market.ts'
import { regularTime } from './marketHours.ts'

// Security, venue and price currency together identify a SIX listing.
export const sixVenues = {
  XETR: 'Xetra',
  XFRA: 'Francoforte',
  MTAA: 'Milano · Euronext Milan',
  BGEM: 'Milano · Global Equity Market',
  EXGM: 'Milano · Growth',
  XPAR: 'Parigi',
  XAMS: 'Amsterdam',
  XBRU: 'Bruxelles',
  XMAD: 'Madrid',
  XLIS: 'Lisbona',
  XNAS: 'Nasdaq',
  XNYS: 'NYSE',
}

export type SixMic = keyof typeof sixVenues
export type SixListing = { isin: string; mic: SixMic; currency: 'EUR' | 'USD' }
export type SixPrice = { value: number; timestamp: number }
export type SixSnapshot = SixListing & {
  quality: string
  last: SixPrice | null
  bid: SixPrice | null
  ask: SixPrice | null
  retrieved: number
  partial: boolean
}
export type SixHistory = SixListing & {
  bars: { date: string; close: number; volume: number | null }[]
  partial: boolean
  retrieved: number
}

export function sixCurrency(mic: SixMic) {
  return mic === 'XNAS' || mic === 'XNYS' ? 'USD' : 'EUR'
}
export function sixListing(isin: string, mic: string, currency: string): SixListing | undefined {
  if (!validIsin(isin) || !Object.hasOwn(sixVenues, mic)) return
  const venue = mic as SixMic
  const expected = sixCurrency(venue)
  if (expected === currency) return { isin, mic: venue, currency: expected }
}

const venueCodes: Record<SixMic, string> = {
  XETR: 'XETRA',
  XFRA: 'F',
  MTAA: 'MI',
  BGEM: 'MI',
  EXGM: 'MI',
  XAMS: 'AS',
  XPAR: 'PA',
  XBRU: 'BR',
  XMAD: 'MC',
  XLIS: 'LS',
  XNAS: 'US',
  XNYS: 'US',
}

// Never silently replace a secondary venue with the issuer's home market.
export function suggestedMic(code: string, exchange: string, market?: string): SixMic | '' {
  if (Object.hasOwn(sixVenues, exchange)) return exchange as SixMic
  if (code.endsWith('.MI')) {
    if (market === 'Euronext GEM' || ['1NESN.MI', '1ABB.MI'].includes(code)) return 'BGEM'
    if (code === 'PRY.MI') return 'MTAA'
    return ''
  }
  if (exchange === 'NASDAQ') return 'XNAS'
  if (exchange === 'NYSE') return 'XNYS'
  const matches = (Object.keys(venueCodes) as SixMic[]).filter((mic) => code.endsWith('.' + venueCodes[mic]))
  return matches.length === 1 ? matches[0] : ''
}

export function sessionCode(mic: SixMic) {
  return '.' + venueCodes[mic]
}

export function recentSixTrade(data: SixSnapshot, now: number) {
  const t = data.last?.timestamp
  const code = sessionCode(data.mic)
  return (
    !!t &&
    ['REAL_TIME', 'DELAYED'].includes(data.quality) &&
    t <= now &&
    now - t <= intradayLimit &&
    marketDate(code, now) === marketDate(code, t) &&
    regularTime(code, t) &&
    regularTime(code, now)
  )
}
