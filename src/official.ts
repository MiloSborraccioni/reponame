import { validCode } from './market.ts'

type Print = { price: number; timestamp: number; observedAfterClose?: boolean }

// A dated observation from the venue, not necessarily a tradable price.
export type OfficialPrice = {
  code: string
  isin: string
  source: 'Euronext' | 'Deutsche Börse'
  trade?: Print
  // A replacement file for this session has no eligible print for this code.
  noTradeDate?: string
  priorTrade?: Print
  book?: { bid: number; ask: number; timestamp: number }
  auctions?: Print[]
  issue?: string
}

export const euronextFiles = {
  MI: ['MIL', 'XMIL'],
  PA: ['PAR', 'XPAR'],
  AS: ['AMS', 'XAMS'],
  BR: ['BRU', 'XBRU'],
  LS: ['LIS', 'XLIS'],
} as const
export type EuronextVenue = keyof typeof euronextFiles
export const onEuronext = (venue: string): venue is EuronextVenue => Object.hasOwn(euronextFiles, venue)
export function officialSource(code: unknown): OfficialPrice['source'] | undefined {
  if (!validCode(code)) return
  if (onEuronext(code.split('.')[1])) return 'Euronext'
  if (code.endsWith('.XETRA') || code.endsWith('.F')) return 'Deutsche Börse'
}
