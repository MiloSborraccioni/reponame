import { gunzipSync } from 'node:zlib'
import snapshot from './equities.json' with { type: 'json' }
import { validIsin } from '../src/isin.ts'
import { inArea } from '../src/geography.ts'
import { directoryCode, listingRank, searchKey } from '../src/listingSearch.ts'

const capitals = ['Mega Cap', 'Large Cap', 'Mid Cap', 'Small Cap', 'Micro Cap', 'Nano Cap', '']
const home: Record<string, string> = {
  XMIL: 'Italy',
  XPAR: 'France',
  XAMS: 'Netherlands',
  XETR: 'Germany',
  XMAD: 'Spain',
  XLON: 'United Kingdom',
  XSWX: 'Switzerland',
  XJPX: 'Japan',
  XHKG: 'Hong Kong',
  XNAS: 'United States',
  XNYS: 'United States',
  XCSE: 'Denmark',
  XKRX: 'South Korea',
  XTAI: 'Taiwan',
  XSTO: 'Sweden',
  XTSE: 'Canada',
  XASX: 'Australia',
}
const sectors: Record<string, string> = {
  Financials: 'Finanza',
  'Real Estate': 'Immobiliare',
  'Consumer Discretionary': 'Consumi discrezionali',
  Industrials: 'Industria',
  Materials: 'Materiali',
  'Information Technology': 'Tecnologia',
  'Consumer Staples': 'Beni essenziali',
  'Health Care': 'Salute',
  Utilities: 'Servizi pubblici',
  Energy: 'Energia',
  'Communication Services': 'Comunicazioni',
}

function build() {
  const lines = gunzipSync(Buffer.from(snapshot.data, 'base64')).toString().split('\n')
  // Supplement the snapshot with EUR listings on Milan's Global Equity Market.
  // https://www.borsaitaliana.it/borsa/azioni/global-equity-market/scheda/CH0012221716-BGEM.html
  if (!lines.some((line) => line.startsWith('1ABB.MI\t')))
    lines.push('1ABB.MI\tABB Ltd\tXMIL\tEuronext GEM\tEUR\tCH0012221716\tSwitzerland\tIndustrials\t')
  // https://www.borsaitaliana.it/borsa/azioni/global-equity-market/scheda/CH0038863350-BGEM.html
  if (!lines.some((line) => line.startsWith('1NESN.MI\t')))
    lines.push('1NESN.MI\tNestlé SA\tXMIL\tEuronext GEM\tEUR\tCH0038863350\tSwitzerland\tConsumer Staples\t')
  return lines
    .map((line) => {
      const [symbol, name, mic, market, currency, id, country, sector, cap] = line.split('\t')
      const isin = validIsin(id) ? id : ''
      const ticker = symbol.split('.')[0]
      const priority =
        (Object.hasOwn(home, mic) ? 12 : mic === 'OTCM' ? -10 : 0) +
        (isin ? 6 : 0) -
        capitals.indexOf(cap) * 3 +
        (country && home[mic] === country ? 12 : 0) +
        (symbol === ticker ? 4 : 0) -
        (symbol.endsWith('.IL') ? 12 : 0)
      const item = {
        symbol,
        name,
        mic,
        market,
        currency,
        isin,
        country,
        sector: sectors[sector] ?? sector,
        cap,
      }
      return { key: searchKey(item), priority, item }
    })
    .sort((a, b) => b.priority - a.priority)
}
type Index = ReturnType<typeof build>
export type Equity = Index[number]['item']
let index: Index | undefined
let milan: Equity[] | undefined

// Independent snapshot, including listings whose provider tickers differ.
// Only compare identities: an ISIN match alone cannot establish price units.
export function catalogIsins(mic: string) {
  index ??= build()
  return [...new Set(index.flatMap(({ item }) => (item.mic === mic && item.isin ? [item.isin] : [])))]
}

export function milanDirectory() {
  index ??= build()
  return (milan ??= index
    .map(({ item }) => item)
    .filter((item) => item.mic === 'XMIL' && item.currency === 'EUR' && item.symbol.endsWith('.MI')))
}

// Resolve the application code to exactly one catalog listing. The provider's
// native symbol (e.g. SAP.DE) is not always the screener code (SAP.XETRA).
const catalogs = new Map<string, Map<string, Equity>>()
export function eulerDirectory(venue: string) {
  const cached = catalogs.get(venue)
  if (cached) return cached
  index ??= build()
  const listings = new Map<string, Equity>()
  const seen = new Set<string>()
  for (const { item } of index) {
    const code = directoryCode(item)
    if (!code.endsWith(`.${venue}`)) continue
    if (seen.has(code)) listings.delete(code)
    else if (item.isin) listings.set(code, item)
    seen.add(code)
  }
  catalogs.set(venue, listings)
  return listings
}

// Rank exact symbols before prefixes, and prefixes before words within a company name.
// Keep each listing distinct: identical names do not guarantee an identical share class.
export function searchDirectory(term: string, offset = 0, scope?: string, mic?: string) {
  const rank = listingRank(term)
  const allowed = scope ? new Set(inArea(scope).flatMap((p) => p.mics)) : undefined
  const exchanges = new Map<string, string>()
  const groups: Equity[][] = []
  index ??= build()
  for (const row of index) {
    const { item } = row
    if (allowed) {
      if (!allowed.has(item.mic)) continue
      if (!exchanges.has(item.mic)) exchanges.set(item.mic, item.market)
    }
    if (mic && mic !== item.mic) continue
    const score = rank(row.key)
    if (score >= 0) (groups[score] ??= []).push(item)
  }
  const matches = groups.flat()
  return {
    items: matches.slice(offset, offset + 24),
    total: matches.length,
    size: index.length,
    exchanges: Array.from(exchanges, ([code, name]) => ({
      code,
      name: code === 'XNAS' ? 'Nasdaq' : code === 'XLON' ? 'London Stock Exchange' : name,
    })),
  }
}
