import type { Equity } from '../server/directory.ts'
import type { Stock } from './book.ts'
import { byMic } from './geography.ts'
import { validCode } from './market.ts'

export const fold = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

// A search alias identifies a venue, not a provider code. In particular, a .US
// candidate with no MIC cannot establish that it trades on Nasdaq or the NYSE.
const venues = new Map<string, string[]>()
for (const mic of byMic.keys()) venues.set(mic, [mic])
for (const [mic, aliases] of Object.entries({
  XMIL: ['MI', 'IM', 'BIT', 'MTAA', 'MTA', 'MIL', 'MILAN', 'MILANO', 'BORSA ITALIANA'],
  XPAR: ['PA', 'FP', 'EPA', 'PARIS', 'PARIGI'],
  XAMS: ['AS', 'NA', 'AMS', 'AMSTERDAM'],
  XBRU: ['BR', 'BB', 'EBR', 'BRUSSELS', 'BRUXELLES'],
  XLIS: ['LS', 'PL', 'ELI', 'LISBON', 'LISBONA'],
  XMAD: ['MC', 'SM', 'BME', 'MADRID', 'BOLSA DE MADRID'],
  XETR: ['DE', 'GY', 'ETR', 'XETRA'],
  XFRA: ['F', 'FRA', 'FRANKFURT', 'FRANCOFORTE', 'FRANKFURT STOCK EXCHANGE'],
  XLON: ['L', 'LN', 'LSE', 'LON', 'LONDON', 'LONDRA', 'LONDON STOCK EXCHANGE'],
  XSWX: ['SW', 'SWX', 'VTX', 'SIX', 'SIX SWISS EXCHANGE', 'ZURICH', 'ZURIGO'],
  XNYS: ['NYSE', 'NEW YORK STOCK EXCHANGE'],
  XNAS: ['NASDAQ'],
  XJPX: ['TSE', 'TYO', 'TOKYO', 'TOKYO STOCK EXCHANGE'],
  XHKG: ['HK', 'HKG', 'HKEX', 'HONG KONG'],
  XTSE: ['TSX', 'TORONTO'],
})) {
  for (const alias of aliases) venues.set(alias, [mic])
}
const euronext = ['XMIL', 'XAMS', 'XPAR', 'XBRU', 'XLIS', 'XDUB', 'XOSL', 'ASEX']
for (const [alias, mics] of [...venues]) {
  if (euronext.includes(mics[0])) venues.set(`EURONEXT ${alias}`, mics)
}
venues.set('EURONEXT', euronext)
for (const alias of ['US', 'USA', 'STATI UNITI']) venues.set(alias, ['US', ...byMic.get('XNYS')!.mics])

const brands = new Map([
  ['GOOGLE', 'ALPHABET'],
  ['FACEBOOK', 'META PLATFORMS'],
  ['TSMC', 'TAIWAN SEMICONDUCTOR'],
])
// Remove only complete trailing designations, never letters inside a name or ticker.
const legal =
  /(?: (?:S ?P ?A|S ?A|S ?C ?A|N ?V|A ?G|S ?E|P ?L ?C|INC|INCORPORATED|CORP|CORPORATION|LTD|LIMITED|PUBLIC LIMITED COMPANY|AKTIENGESELLSCHAFT|SOCIETA PER AZIONI|SOCIETE ANONYME|SOCIETE EUROPEENNE|SOCIETE EN COMMANDITE PAR ACTIONS))+$/u
const compact = (text: string) => text.replaceAll(' ', '')

type Listing = {
  symbol: string
  name: string
  mic: string
  currency: string
  isin?: string
}

// Build once for the server snapshot; local filters only index the visible dataset.
export function searchKey({ symbol, name, mic, currency, isin }: Listing) {
  const title = fold(name)
  const ticker = mic === 'XNYS' ? symbol : symbol.split('.')[0]
  return {
    symbol,
    mic,
    currency,
    isin,
    title,
    name: compact(title.replace(legal, '')),
    code: fold(symbol),
    ticker: fold(ticker),
  }
}

function parseQuery(text: string, raw: string) {
  let mics: string[] | undefined
  let strict = false
  const currency = raw.match(/ (EUR|USD|CHF|GBP)$/)?.[1]
  if (currency) raw = raw.slice(0, -4)

  // A qualified symbol must actually exist on that venue. Do not reinterpret
  // NASDAQ:RACE or AAPL.MI as a name or as part of a different ticker.
  const parts = text.split(':')
  if (parts.length === 2) {
    const [left, right] = parts.map(fold)
    const prefix = venues.has(left)
    mics = venues.get(prefix ? left : right)
    raw = prefix ? right : left
    strict = !!mics
    mics ??= []
  } else {
    const words = raw.replace(/ EQUITY$/, '').split(' ')
    // Longest phrase first. Short suffixes like DE and L are not prefixes:
    // De'Longhi and L'Oréal are names, MC.PA and F.US are complete tickers.
    for (let n = Math.min(4, words.length - 1); n > 0; n--) {
      const suffix = words.slice(-n).join(' ')
      const prefix = words.slice(0, n).join(' ')
      const first = prefix.length > 2 && !venues.has(suffix)
      const alias = first ? prefix : suffix
      const venue = venues.get(alias)
      // Nasdaq, Inc. and Euronext N.V. are also listed company names.
      if (!venue || (first && raw.replace(legal, '') === prefix)) continue
      mics = venue
      raw = (first ? words.slice(n) : words.slice(0, -n)).join(' ')
      strict = !first && /^[\w./-]+\.\w+$/u.test(text.trim())
      break
    }
  }
  return { raw, mics, currency, strict }
}

// Lower ranks win. Neither identical names nor a shared ISIN collapse listings.
export function listingRank(text: string) {
  const literal = text.trim().toUpperCase()
  const original = fold(text)
  const { raw, mics, currency, strict } = parseQuery(text, original)
  const base = raw.replace(legal, '')
  const issuer =
    base.replace(/^(?:GRUPPO|GROUP) | (?:GROUP|GRUPPO|HOLDINGS?)$/g, '').replace(legal, '') || base
  const query = brands.get(issuer) ?? issuer
  const exact = compact(base)
  const key = compact(query)
  const words = query.split(' ')
  return (row: ReturnType<typeof searchKey>, sector?: string) => {
    // Literal snapshot data can itself resemble a venue: .F is also Fukuoka,
    // and Nasdaq, Inc. is an issuer. A venue:ticker query stays strict.
    if (row.symbol === literal) return 0
    if (!strict && row.title === original) return 1
    if ((mics && !mics.includes(row.mic)) || (currency && row.currency !== currency)) return -1
    if (!raw) return strict ? -1 : 0
    if (row.code === raw || row.isin === raw) return 0
    if (row.ticker === raw) return 1
    if (strict) return -1
    if (row.name === exact || row.title === raw) return 1
    if (row.name === key) return 2
    if (key.length < 2) return -1
    if (row.title.startsWith(`${query} `)) return 3
    if (row.title.includes(` ${query}`)) return 4
    if (row.name.startsWith(key)) return 5
    if (!mics && row.ticker.startsWith(raw)) return 6
    if (row.isin?.startsWith(raw)) return 6
    if (!mics && key.length >= 4 && row.name.includes(key)) return 7
    if (words.length > 1 && words.every((word) => word.length > 1 && row.title.includes(word))) return 8
    if (sector && ` ${fold(sector)}`.includes(` ${raw}`)) return 8
    return -1
  }
}

type LocalListing = Equity | Stock

function localRank(text: string) {
  const rank = listingRank(text)
  return (item: LocalListing) => {
    const row = 'mic' in item ? item : { ...item, mic: venues.get(item.exchange)?.[0] ?? item.exchange }
    return rank(searchKey(row), item.sector)
  }
}

export function milanFilter(text: string) {
  const rank = localRank(text)
  return (item: Equity) => rank(item) >= 0
}

// Keep the order of bookmarks/positions for ties, and preserve each share class.
export function localMatches<T extends LocalListing>(items: T[], text: string) {
  const rank = localRank(text)
  return items
    .map((item) => ({ item, score: rank(item) }))
    .filter(({ score }) => score >= 0)
    .sort((a, b) => a.score - b.score)
    .map(({ item }) => item)
}

export function listingFilter(text: string) {
  const rank = listingRank(text)
  return ({ code, name, sector }: { code: string; name: string; sector: string }) => {
    const venue = code.split('.')[1]
    const mic = venues.get(venue)?.[0] ?? venue
    const currency = venue === 'US' ? 'USD' : 'EUR'
    return rank(searchKey({ symbol: code, name, mic, currency }), sector) >= 0
  }
}

// A directory match proposes a code, not a guarantee of provider coverage.
const suffixes: Record<string, [string, string]> = {
  XMIL: ['.MI', 'MI'],
  XPAR: ['.PA', 'PA'],
  XAMS: ['.AS', 'AS'],
  XMAD: ['.MC', 'MC'],
  XBRU: ['.BR', 'BR'],
  XLIS: ['.LS', 'LS'],
  XFRA: ['.F', 'F'],
  XETR: ['.DE', 'XETRA'],
  XNAS: ['', 'US'],
  XNYS: ['', 'US'],
}

export function directoryCode({ symbol, mic, currency }: Equity) {
  if (!Object.hasOwn(suffixes, mic)) return ''
  const [suffix, venue] = suffixes[mic]
  if (!symbol.endsWith(suffix) || currency !== (venue === 'US' ? 'USD' : 'EUR')) return ''
  const code = `${symbol.slice(0, symbol.length - suffix.length)}.${venue}`
  return validCode(code) ? code : ''
}
