import { crc32 } from 'node:zlib'
import { unzipSync } from 'fflate'
import { milanDirectory } from './directory.ts'
import type { Quote } from '../src/market.ts'
import type { MilanBoard } from '../src/milan.ts'

// MiFIR delayed post-trade publication. One public file, no user identifiers,
// provider credentials, symbols or portfolio values in the request.
const url =
  'https://marketdata.euronext.com/data-reporting-service/trades-file/download/EQUITIES/SINCE_PREVIOUS_TRADING_DAY/MIL'
const maxZip = 24 * 1024 * 1024
const maxCsv = 200 * 1024 * 1024
const file = 'Trades_Equities.csv'

function check(condition: unknown): asserts condition {
  if (!condition) throw Error('File Euronext non disponibile o non valido.')
}

async function download() {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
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
  return parseMilanFile(Buffer.concat(chunks, size), Date.now())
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
  const codes = new Map<string, string>()
  for (const item of milanDirectory()) {
    if (item.isin) codes.set(item.isin, codes.has(item.isin) ? '' : item.symbol)
  }
  const latest = new Map<string, Quote>()
  const blocked = new Set<string>()
  for (const line of rows) {
    if (!line) continue
    check(line.startsWith('"') && line.endsWith('"'))
    const cells = line.slice(1, -1).split('","')
    check(cells.length === header.length)
    const isin = cells[id]
    const code = codes.get(isin)
    const segment = cells[venue]
    if (
      !code ||
      (segment !== 'MTAA' && segment !== 'EXGM' && segment !== 'BGEM') ||
      (segment === 'BGEM') !== code.startsWith('1') ||
      cells[currency] !== 'EUR'
    )
      continue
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
    if (!(timestamp <= now && now - timestamp <= 5 * 86400000) || (current && timestamp < current.timestamp))
      continue
    if (!new Date(timestamp).toISOString().startsWith(utc.slice(0, 19))) continue
    latest.set(code, { code, isin, segment, source: 'Euronext', price: value, previous: null, timestamp })
  }
  for (const code of blocked) latest.delete(code)
  return latest
}

type Batch = { prices: Map<string, Quote>; checkedAt: number; unavailable: boolean }
let cache: Promise<Batch> | undefined
let expires = 0
function trades() {
  if (!cache || Date.now() >= expires) {
    expires = Date.now() + 15 * 60000
    cache = download()
      .then((prices) => ({ prices, checkedAt: Date.now(), unavailable: false }))
      .catch(() => {
        expires = Date.now() + 60000
        return { prices: new Map<string, Quote>(), checkedAt: Date.now(), unavailable: true }
      })
  }
  return cache
}

function recent(batch: Batch, code: string) {
  const quote = batch.prices.get(code)
  return quote && Date.now() - quote.timestamp <= 5 * 86400000 ? quote : undefined
}

export async function milanBoard(prices: boolean): Promise<MilanBoard> {
  const items = milanDirectory()
  if (!prices) return { items, status: 'catalog' }
  const batch = await trades()
  const priced = items.map((item) => ({ ...item, quote: recent(batch, item.symbol) }))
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
  const batch = await trades()
  return {
    name: item.name,
    isin: item.isin,
    currency: item.currency,
    code,
    quote: recent(batch, code),
    unavailable: batch.unavailable,
  }
}
