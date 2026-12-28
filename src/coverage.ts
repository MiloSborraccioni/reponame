import type { ListingMatch, Quote } from './market.ts'

// A successful empty result is different from a request that failed.
export type Coverage = {
  code: string
  checkedAt: number
  listing: ListingMatch | null
  quote: Quote | null
  // Independent of the six EODHD checks, even when EODHD returns no matches.
  milan?: ListingMatch & { quote?: Quote; unavailable: boolean }
  history: { count: number; last: string | null } | null
  report: { name: string; quarterly: number; yearly: number; statementCode?: string } | null
  news: number | null
  earnings: number | null
  issues: Partial<Record<'listing' | 'quote' | 'history' | 'report' | 'news' | 'earnings', string>>
}
