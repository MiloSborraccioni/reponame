import { gunzipSync } from 'node:zlib'
import snapshot from './equities.json' with { type: 'json' }
import { validIsin } from '../src/isin.ts'
import { inArea } from '../src/geography.ts'
import { fold, milanAliases, searchTerm } from '../src/listingSearch.ts'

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
const brands = new Map([
  ['GOOGLE', 'ALPHABET'],
  ['FACEBOOK', 'META PLATFORMS'],
  ['TSMC', 'TAIWAN SEMICONDUCTOR'],
])
const venues: Record<string, string> = {
  XMIL: milanAliases,
  XPAR: 'Euronext Parigi',
  XAMS: 'Euronext Amsterdam',
  XBRU: 'Euronext Bruxelles',
  XLIS: 'Euronext Lisbona',
  XNYS: 'NYSE',
  XLON: 'Londra',
  XSWX: 'Zurigo',
  XFRA: 'Francoforte',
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
  // Milan's Global Equity Market is missing this EUR listing from the snapshot.
  // https://www.borsaitaliana.it/borsa/azioni/global-equity-market/scheda/CH0012221716-BGEM.html
  if (!lines.some((line) => line.startsWith('1ABB.MI\t')))
    lines.push('1ABB.MI\tABB Ltd\tXMIL\tEuronext GEM\tEUR\tCH0012221716\tSwitzerland\tIndustrials\t')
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
      return {
        title: fold(name),
        code: fold(symbol),
        ticker: fold(ticker),
        venue: fold(`${market} ${mic} ${currency} ${venues[mic] ?? ''}`),
        priority,
        item: { symbol, name, mic, market, currency, isin, country, sector: sectors[sector] ?? sector, cap },
      }
    })
    .sort((a, b) => b.priority - a.priority)
}
type Index = ReturnType<typeof build>
export type Equity = Index[number]['item']
let index: Index | undefined
let milan: Equity[] | undefined

export function milanDirectory() {
  index ??= build()
  return (milan ??= index
    .map(({ item }) => item)
    .filter((item) => item.mic === 'XMIL' && item.currency === 'EUR' && item.symbol.endsWith('.MI')))
}

// Rank exact symbols before prefixes, and prefixes before words within a company name.
// Keep each listing distinct: identical names do not guarantee an identical share class.
export function searchDirectory(term: string, offset = 0, scope?: string, mic?: string) {
  const raw = searchTerm(term)
  const allowed = scope ? new Set(inArea(scope).flatMap((p) => p.mics)) : undefined
  const exchanges = new Map<string, string>()
  const query = brands.get(raw) ?? raw
  const words = query.split(' ')
  const groups: Equity[][] = Array.from({ length: 6 }, () => [])
  index ??= build()
  for (const row of index) {
    const { code, title, ticker, item } = row
    if (allowed) {
      if (!allowed.has(item.mic)) continue
      if (!exchanges.has(item.mic)) exchanges.set(item.mic, item.market)
      if (mic && mic !== item.mic) continue
    }
    if (!raw || code === raw || item.isin === raw) groups[0].push(item)
    else if (ticker === raw || title === query) groups[1].push(item)
    else if (query.length > 1) {
      if (title.startsWith(query)) groups[2].push(item)
      else if (code.startsWith(query)) groups[3].push(item)
      else if (title.includes(query) || item.isin.startsWith(query)) groups[4].push(item)
      else if (
        words.length > 1 &&
        words.some((word) => title.includes(word) || code.startsWith(word) || item.isin === word) &&
        words.every((word) =>
          word === 'MI'
            ? item.mic === 'XMIL'
            : title.includes(word) || code.includes(word) || item.isin === word || row.venue.includes(word),
        )
      )
        groups[5].push(item)
    }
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
