import { crc32 } from 'node:zlib'
import { unzipSync } from 'fflate'
import { milanDirectory } from './directory.ts'
import { marketDate, type Quote } from '../src/market.ts'
import type { MilanBoard } from '../src/milan.ts'
import type { OfficialPrice } from '../src/official.ts'
import { sessionDates } from '../src/session.ts'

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

async function download(period: Period, now: number) {
  const response = await fetch(`${url}/${period}/MIL`, {
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  })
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
  return parseMilanFile(Buffer.concat(chunks, size), now)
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

export function parseMilanFile(zip: Buffer, now: number) {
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
  for (const item of milanDirectory()) {
    if (!item.isin) continue
    // Identical rows and a second listing on GEM are not ambiguous.
    const codes = item.symbol.startsWith('1') ? gem : domestic
    const existing = codes.get(item.isin)
    codes.set(item.isin, existing === undefined || existing === item.symbol ? item.symbol : '')
  }
  const latest = new Map<string, Quote>()
  const blocked = new Set<string>()
  for (const line of rows) {
    if (!line) continue
    check(line.startsWith('"') && line.endsWith('"'))
    const cells = line.slice(1, -1).split('","')
    check(cells.length === header.length)
    const isin = cells[id]
    const segment = cells[venue]
    if (segment !== 'MTAA' && segment !== 'EXGM' && segment !== 'BGEM') continue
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
  // Five Rome calendar days, not 120 hours: the previous session on
  // 28 December can still be 23 December even after the closing bell.
  const oldest = Date.parse(marketDate('.MI', now)) - 5 * 86400000
  for (const [code, quote] of latest) {
    if (blocked.has(code) || Date.parse(marketDate(code, quote.timestamp)) < oldest) latest.delete(code)
  }
  return latest
}

type Batch = { prices?: Map<string, Quote>; checkedAt: number }
const cache = new Map<Period, { date: string; expires: number; result: Promise<Batch> }>()

function trades(period: Period, now: number, date: string): Promise<Batch> {
  const cached = cache.get(period)
  if (cached && cached.date === date && now < cached.expires) return cached.result
  const entry = {
    date,
    expires: now + (period === 'CURRENT_TRADING_DAY' ? 60_000 : 15 * 60_000),
    result: download(period, now)
      .then((prices) => ({ prices, checkedAt: Date.now() }))
      .catch(() => {
        entry.expires = now + 30_000
        return { checkedAt: Date.now() }
      }),
  }
  cache.set(period, entry)
  return entry.result
}

async function milanTrades(now: number) {
  const date = marketDate('.MI', now)
  const [current, previous] = await Promise.all([
    trades('CURRENT_TRADING_DAY', now, date),
    trades('PREVIOUS_TRADING_DAY', now, date),
  ])
  return {
    checkedAt: Math.max(current.checkedAt, previous.checkedAt),
    unavailable: !current.prices && !previous.prices,
    quote(code: string, session?: string) {
      let latest: Quote | undefined
      for (const batch of [current, previous]) {
        const q = batch.prices?.get(code)
        if (!q || q.timestamp > now || (session !== undefined && marketDate(code, q.timestamp) !== session))
          continue
        if (!latest || q.timestamp > latest.timestamp) latest = q
      }
      return latest
    },
  }
}

export async function milanPrices(codes: string[], now: number): Promise<OfficialPrice[]> {
  const catalog = new Map(milanDirectory().map((item) => [item.symbol, item.isin]))
  const requested = [...new Set(codes)].filter((code) => catalog.get(code))
  if (!requested.length) return []
  const batch = await milanTrades(now)
  return requested.map((code) => {
    const isin = catalog.get(code)!
    const { date, prior } = sessionDates(code, now)
    const quote = batch.quote(code, date)
    const result: OfficialPrice = { code, isin, source: 'Euronext' }
    if (quote?.isin === isin) {
      result.trade = { price: quote.price, timestamp: quote.timestamp }
      const previous = batch.quote(code, prior)
      if (previous?.isin === isin && previous.segment === quote.segment)
        result.priorTrade = { price: previous.price, timestamp: previous.timestamp }
    } else
      result.issue = batch.unavailable
        ? 'File Euronext non disponibili'
        : `Nessuno scambio verificato per il ${date}`
    return result
  })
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
