import { crc32 } from 'node:zlib'
import { unzipSync } from 'fflate'
import { eulerDirectory, milanDirectory } from './directory.ts'
import { marketDate, type Quote } from '../src/market.ts'
import type { MilanBoard } from '../src/milan.ts'
import { euronextFiles, onEuronext, type EuronextVenue, type OfficialPrice } from '../src/official.ts'
import { sessionDates } from '../src/session.ts'
import { suggestedMic } from '../src/sixData.ts'

// The combined MiFIR file can be truncated. Fetch the two public archives
// separately without sending symbols, credentials or portfolio data.
const url = 'https://marketdata.euronext.com/data-reporting-service/trades-file/download/EQUITIES'
type Period = 'CURRENT_TRADING_DAY' | 'PREVIOUS_TRADING_DAY'
const maxZip = 24 * 1024 * 1024
const maxCsv = 200 * 1024 * 1024
const file = 'Trades_Equities.csv'

function check(condition: unknown): asserts condition {
  if (!condition) throw Error('File Euronext non disponibile o non valido.')
}

class AbsentDay extends Error {}
async function download(period: Period, now: number, exchange: EuronextVenue) {
  const response = await fetch(`${url}/${period}/${euronextFiles[exchange][0]}`, {
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  })
  if (response.status === 404) throw new AbsentDay()
  check(response.ok && response.body && Number(response.headers.get('content-length')) <= maxZip)
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = response.body.getReader()
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > maxZip) {
      await reader.cancel()
      throw Error()
    }
    chunks.push(value)
  }
  return parseMilanFile(Buffer.concat(chunks, size), now, exchange)
}

// Decode modest chunks rather than materialising hundreds of thousands of
// rows as objects. The exchange publishes a flat, quoted CSV in UTC.
function* lines(csv: Uint8Array) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const step = 128 * 1024
  let carry = ''
  for (let i = 0; i < csv.length; i += step) {
    const text = carry + decoder.decode(csv.subarray(i, i + step), { stream: true })
    const rows = text.split(/\r?\n/)
    carry = rows.pop()!
    check(carry.length <= 4096)
    yield* rows
  }
  carry += decoder.decode()
  if (carry) yield carry
}

export function parseMilanFile(zip: Buffer, now: number, exchange: EuronextVenue = 'MI') {
  // Only the single-file ZIP format published by Euronext. Check size before
  // allocating the output and CRC before trusting a partial download.
  const end = zip.length - 22
  check(
    zip.length <= maxZip &&
      end > 0 &&
      zip.readUInt32LE(end) === 0x06054b50 &&
      zip.readUInt16LE(end + 10) === 1,
  )
  const directory = zip.readUInt32LE(end + 16)
  check(directory + 46 <= end && zip.readUInt32LE(directory) === 0x02014b50)
  const csv = unzipSync(zip, {
    filter: ({ name, originalSize, size }) =>
      name === file && originalSize > 0 && originalSize <= maxCsv && originalSize <= size * 100,
  })[file]
  check(
    csv && csv.length === zip.readUInt32LE(directory + 24) && crc32(csv) === zip.readUInt32LE(directory + 16),
  )
  const rows = lines(csv)
  check(rows.next().value?.includes('Euronext'))
  const header = rows.next().value?.split(',')
  check(header && header.length === 20)
  const column = (name: string) => {
    const i = header.indexOf(name)
    check(i >= 0 && header.lastIndexOf(name) === i)
    return i
  }
  const time = column('TradingDateTime'),
    id = column('MifidInstrumentID')
  const price = column('MifidPrice'),
    quantity = column('MifidQuantity')
  const notation = column('MifidPriceNotation'),
    currency = column('MifidCurrency')
  const mechanism = column('MmtMarketMechanism'),
    negotiation = column('MmtNegotiationIndicator')
  const modification = column('MmtModificationIndicator'),
    benchmark = column('MmtBenchMarkIndicator')
  const contribution = column('MmtContributionToPrice'),
    venue = column('Venue')
  const missing = column('MissingPrice'),
    contingent = column('MmtContingentTransactionIndicator')
  const domestic = new Map<string, string>()
  const gem = new Map<string, string>()
  const listings =
    exchange === 'MI'
      ? milanDirectory().map((item) => [item.symbol, item] as const)
      : eulerDirectory(exchange)
  for (const [code, item] of listings) {
    if (!item.isin) continue
    // Identical rows and a second listing on GEM are not ambiguous.
    const codes = exchange === 'MI' && item.symbol.startsWith('1') ? gem : domestic
    const existing = codes.get(item.isin)
    codes.set(item.isin, existing === undefined || existing === code ? code : '')
  }
  const latest = new Map<string, Quote>()
  const blocked = new Set<string>()
  for (const line of rows) {
    if (!line) continue
    check(line.startsWith('"') && line.endsWith('"'))
    const cells = line.slice(1, -1).split('","')
    check(cells.length === header.length)
    const isin = cells[id]
    const segment = exchange === 'MI' ? cells[venue] : undefined
    if (segment !== undefined && segment !== 'MTAA' && segment !== 'EXGM' && segment !== 'BGEM') continue
    if (exchange !== 'MI' && cells[venue] !== euronextFiles[exchange][1]) continue
    const code = (segment === 'BGEM' ? gem : domestic).get(isin)
    if (!code || cells[currency] !== 'EUR') continue
    // Keep only ordinary order-book trades. Don't guess the effective print
    // for an instrument with a correction/cancellation or ambiguous venue.
    const current = latest.get(code)
    if (cells[modification] !== '-' || (current && current.segment !== segment)) {
      blocked.add(code)
      continue
    }
    if (
      cells[mechanism] !== '1' ||
      cells[notation] !== 'MONE' ||
      cells[missing] ||
      cells[negotiation] !== '-' ||
      cells[benchmark] !== '-' ||
      cells[contribution] !== '-' ||
      cells[contingent] !== '-'
    )
      continue
    const value = Number(cells[price]),
      size = Number(cells[quantity])
    if (!(value > 0 && value <= 1e12 && size > 0 && Number.isFinite(size))) continue
    const utc = cells[time]
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(utc)) continue
    const timestamp = Date.parse(utc)
    if (!(timestamp <= now) || (current && timestamp < current.timestamp)) continue
    if (!new Date(timestamp).toISOString().startsWith(utc.slice(0, 19))) continue
    latest.set(code, { code, isin, segment, source: 'Euronext', price: value, previous: null, timestamp })
  }
  // Before the next opening the actual prior session can be six civil
  // days back. Retain that exact date without extending live freshness.
  const oldest = Date.parse(marketDate('.MI', now)) - 5 * 86400000
  const prior = sessionDates('.' + exchange, now).prior
  for (const [code, quote] of latest) {
    const day = marketDate(code, quote.timestamp)
    if (blocked.has(code) || (Date.parse(day) < oldest && day !== prior)) latest.delete(code)
  }
  return latest
}

type Batch = { prices?: Map<string, Quote>; checkedAt: number; absent?: boolean }
const cache = new Map<string, { date: string; expires: number; result: Promise<Batch> }>()
const overnight = new Map<EuronextVenue, { date: string; at: number; prices: Map<string, Quote> }>()

function trades(period: Period, now: number, date: string, exchange: EuronextVenue): Promise<Batch> {
  const key = exchange + period
  const cached = cache.get(key)
  if (cached && cached.date === date && now < cached.expires) return cached.result
  const entry = {
    date,
    expires: now + (period === 'CURRENT_TRADING_DAY' ? 60_000 : 15 * 60_000),
    result: download(period, now, exchange)
      .then((prices) => ({ prices, checkedAt: Date.now() }))
      .catch((e) => {
        entry.expires = now + 30_000
        return { checkedAt: Date.now(), absent: e instanceof AbsentDay }
      }),
  }
  cache.set(key, entry)
  return entry.result
}

async function milanTrades(now: number, exchange: EuronextVenue = 'MI') {
  const date = marketDate('.MI', now)
  const session = sessionDates('.' + exchange, now)
  // A cache hit across the bell is not a post-market read.
  const currentKey = session.live ? `${date}:live` : date
  const [current, previous] = await Promise.all([
    trades('CURRENT_TRADING_DAY', now, currentKey, exchange),
    trades('PREVIOUS_TRADING_DAY', now, date, exchange),
  ])
  // During the rollover CURRENT can return 404 while PREVIOUS still
  // points to an older session. Keep at most one post-market file per
  // venue in memory. Never fill holes in a replacement file or live session.
  const matches = (q: Quote) => marketDate(q.code, q.timestamp) === session.date
  const currentMatches = current.prices && [...current.prices.values()].some(matches)
  const previousMatches = previous.prices && [...previous.prices.values()].some(matches)
  if (!session.live && session.date === date && current.prices && currentMatches)
    overnight.set(exchange, { date, at: now, prices: current.prices })
  const saved = overnight.get(exchange)
  const useSaved =
    current.absent &&
    !session.live &&
    session.date < date &&
    saved?.date === session.date &&
    now > saved.at &&
    now - saved.at < 18 * 3600000 &&
    previous.prices &&
    !previousMatches
  return {
    savedAt: useSaved ? saved.at : undefined,
    published: currentMatches || previousMatches,
    checkedAt: Math.max(current.checkedAt, previous.checkedAt),
    unavailable: !current.prices && !previous.prices,
    quote(code: string, session?: string) {
      let latest: Quote | undefined
      for (const batch of [useSaved && session === saved.date ? saved : current, previous]) {
        const q = batch.prices?.get(code)
        if (!q || q.timestamp > now || (session !== undefined && marketDate(code, q.timestamp) !== session))
          continue
        if (!latest || q.timestamp > latest.timestamp) latest = q
      }
      return latest
    },
  }
}

// XMIL is the operating MIC, not necessarily the segment required by SIX.
// Resolve it only from actual prints of the requested listing. A change of
// segment between the two sessions makes a closing comparison ambiguous.
export async function milanSegment(code: string, isin: string, now: number) {
  const batch = await milanTrades(now)
  const { date, prior } = sessionDates(code, now)
  const quotes = [batch.quote(code, date), batch.quote(code, prior)].filter((q) => q !== undefined)
  const segment = quotes[0]?.segment
  if (quotes.every((q) => q.isin === isin && q.segment === segment)) return segment
}

export async function milanPrices(codes: string[], now: number): Promise<OfficialPrice[]> {
  const groups = [...new Set(codes.map((code) => code.split('.')[1]).filter(onEuronext))]
  return (await Promise.all(groups.map((exchange) => exchangePrices(exchange, codes, now)))).flat()
}

async function exchangePrices(
  exchange: EuronextVenue,
  codes: string[],
  now: number,
  loaded?: Awaited<ReturnType<typeof milanTrades>>,
): Promise<OfficialPrice[]> {
  const catalog = eulerDirectory(exchange)
  const requested = [...new Set(codes)].filter((code) => catalog.has(code))
  if (!requested.length) return []
  const batch = loaded ?? (await milanTrades(now, exchange))
  return requested.map((code) => {
    const isin = catalog.get(code)!.isin
    const { date, prior } = sessionDates(code, now)
    const quote = batch.quote(code, date)
    const result: OfficialPrice = { code, isin, source: 'Euronext' }
    if (quote?.isin === isin) {
      result.trade = { price: quote.price, timestamp: quote.timestamp }
      if (batch.savedAt)
        result.issue = 'Scambio della seduta da copia in memoria durante la rotazione dei file.'
      const previous = batch.quote(code, prior)
      if (previous?.isin === isin && previous.segment === quote.segment)
        result.priorTrade = { price: previous.price, timestamp: previous.timestamp }
    } else {
      if (batch.published) result.noTradeDate = date
      result.issue = batch.unavailable
        ? 'File Euronext non disponibili'
        : `Nessuno scambio verificato per il ${date}`
    }
    return result
  })
}

export async function tradeBoard(exchange: EuronextVenue, now: number) {
  const catalog = eulerDirectory(exchange)
  const batch = await milanTrades(now, exchange)
  const prices = await exchangePrices(exchange, [...catalog.keys()], now, batch)
  const { date, prior } = sessionDates('.' + exchange, now)
  function segment(code: string, isin: string) {
    if (exchange !== 'MI') return
    const quotes = [batch.quote(code, date), batch.quote(code, prior)].filter((q) => q !== undefined)
    const known = suggestedMic(code, '')
    const mic = known || quotes[0]?.segment
    if (mic && quotes.every((q) => q.isin === isin && q.segment === mic)) return mic
  }
  return {
    exchange,
    date,
    prior,
    requested: date,
    issues: batch.savedAt
      ? ['File in rotazione: scambi della seduta da copia in memoria.']
      : prices.some((p) => p.trade)
        ? []
        : [`Nessuno scambio verificabile per il ${date} nei file Euronext. Non uso altre date.`],
    rows: prices.map((p) => ({
      code: p.code,
      isin: p.isin,
      name: catalog.get(p.code)!.name,
      currency: 'EUR',
      segment: segment(p.code, p.isin),
      trade: p.trade,
      priorTrade: p.priorTrade,
      close: null,
      previous: null,
      open: null,
      low: null,
      high: null,
      volume: null,
    })),
  }
}

export async function milanBoard(prices: boolean): Promise<MilanBoard> {
  const items = milanDirectory()
  if (!prices) return { items, status: 'catalog' }
  const batch = await milanTrades(Date.now())
  const priced = items.map((item) => ({ ...item, quote: batch.quote(item.symbol) }))
  return {
    items: priced,
    checkedAt: batch.checkedAt,
    status: batch.unavailable ? 'unavailable' : priced.some((item) => item.quote) ? 'ok' : 'empty',
  }
}

export async function milanListing(code: string) {
  if (!code.endsWith('.MI')) return
  const item = milanDirectory().find((item) => item.symbol === code)
  if (!item?.isin) return
  const batch = await milanTrades(Date.now())
  return {
    name: item.name,
    isin: item.isin,
    currency: item.currency,
    code,
    quote: batch.quote(code),
    unavailable: batch.unavailable,
  }
}
