// Market research includes non-EUR venues; it never widens the ledger's
// EUR/USD contract or treats a quote in GBX as a price in pounds.
export const exchanges = {
  MI: 'Milano',
  XETRA: 'Xetra',
  F: 'Francoforte',
  PA: 'Parigi',
  AS: 'Amsterdam',
  MC: 'Madrid',
  BR: 'Bruxelles',
  LS: 'Lisbona',
  LSE: 'Londra',
  SW: 'Zurigo',
  VI: 'Vienna',
  ST: 'Stoccolma',
  CO: 'Copenaghen',
  OL: 'Oslo',
  HE: 'Helsinki',
  IR: 'Dublino',
  WAR: 'Varsavia',
  AT: 'Atene',
  PR: 'Praga',
  BUD: 'Budapest',
} as const
export type Exchange = keyof typeof exchanges
// Operating MIC for reconciliation, not the segment MIC required by SIX.
export const marketMic: Record<Exchange, string> = {
  MI: 'XMIL',
  XETRA: 'XETR',
  F: 'XFRA',
  PA: 'XPAR',
  AS: 'XAMS',
  MC: 'XMAD',
  BR: 'XBRU',
  LS: 'XLIS',
  LSE: 'XLON',
  SW: 'XSWX',
  VI: 'XWBO',
  ST: 'XSTO',
  CO: 'XCSE',
  OL: 'XOSL',
  HE: 'XHEL',
  IR: 'XDUB',
  WAR: 'XWAR',
  AT: 'ASEX',
  PR: 'XPRA',
  BUD: 'XBUD',
}
export function isExchange(value: unknown): value is Exchange {
  return typeof value === 'string' && Object.hasOwn(exchanges, value)
}
export const europeanVenues = Object.keys(exchanges) as Exchange[]
export type ReferenceSource = 'EODHD' | 'Eulerpool' | 'SIX' | 'Asta Xetra' | 'NextHistory'
export type EuropeanRow = {
  code: string
  name: string
  isin: string
  currency: string
  segment?: string
  trade?: { price: number; timestamp: number }
  priorTrade?: { price: number; timestamp: number }
  book?: { bid: number; ask: number; timestamp: number }
  reference?: ReferenceSource
  localOnly?: boolean
  conflict?: boolean
  close: number | null
  previous: number | null
  volume: number | null
  open: number | null
  high: number | null
  low: number | null
}
export type EuropeanBoard = {
  exchange: Exchange
  date: string
  prior: string
  requested: string
  rows: EuropeanRow[]
  catalog?: string[]
  issues: string[]
  limited?: boolean
}
