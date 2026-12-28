import { validCode } from './market.ts'

type Print = { price: number; timestamp: number }

// A dated observation from the venue, not necessarily a tradable price.
export type OfficialPrice = {
  code: string
  isin: string
  source: 'Euronext' | 'Deutsche Börse'
  trade?: Print
  priorTrade?: Print
  book?: { bid: number; ask: number; timestamp: number }
  auctions?: Print[]
  issue?: string
}

export function officialSource(code: unknown): OfficialPrice['source'] | undefined {
  if (!validCode(code)) return
  if (code.endsWith('.MI')) return 'Euronext'
  if (code.endsWith('.XETRA') || code.endsWith('.F')) return 'Deutsche Börse'
}
