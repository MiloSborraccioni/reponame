import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { regularTime } from '../src/marketHours.ts'
import type { OfficialPrice } from '../src/official.ts'
import { sessionDates, validPrice } from '../src/session.ts'
import { eulerDirectory } from './directory.ts'

const api = 'https://mfs.deutsche-boerse.com/api/'
const minute = 60_000
const mib = 1024 * 1024
type Venue = 'XETRA' | 'F'
type Print = NonNullable<OfficialPrice['trade']>
type Sample = {
  segment: string
  published: number
  book?: OfficialPrice['book']
  trade?: Print
  zero?: Print
}
type Samples = Map<string, Sample | null>

// MFS identifies instruments by ISIN, currency and venue, not by ticker.
// Don't guess between multiple directory entries with the same identity.
const catalogs = new Map<Venue, Map<string, string>>()
function catalog(venue: Venue) {
  const cached = catalogs.get(venue)
  if (cached) return cached
  const ids = new Map<string, string>()
  for (const [code, item] of eulerDirectory(venue)) {
    if (item.currency === 'EUR' && item.mic === (venue === 'F' ? 'XFRA' : 'XETR'))
      ids.set(item.isin, ids.has(item.isin) ? '' : code)
  }
  catalogs.set(venue, ids)
  return ids
}

// Cache promises too: all callers and symbols share a minute's download.
// Only reduced, directory-matched observations survive decompression.
function cache<T>(capacity: number, ttl: number) {
  const entries = new Map<string, { until: number; result: Promise<T | undefined> }>()
  return (key: string, load: () => Promise<T>) => {
    const hit = entries.get(key)
    if (hit && hit.until > Date.now()) return hit.result
    entries.delete(key)
    if (entries.size >= capacity) entries.delete(entries.keys().next().value!)
    const entry = {
      until: Date.now() + ttl,
      result: load().catch(() => {
        entry.until = Date.now() + 30_000
        return undefined
      }),
    }
    entries.set(key, entry)
    return entry.result
  }
}
const index = cache<Map<number, string>>(4, minute)
const archive = cache<Samples>(16, 60 * minute)

async function* download(path: string, limit: number, signal: AbortSignal) {
  let res = await fetch(api + path, { signal, redirect: 'manual', cache: 'no-store' })
  if (path.startsWith('download/') && [301, 302, 307, 308].includes(res.status)) {
    await res.body?.cancel()
    const name = path.slice('download/'.length)
    const target = res.headers.get('location')
    const bucket = 'https://storage.googleapis.com/mv-cef-prod-europe-west3-private-min-by-min-files'
    if (!target || target.split('?')[0] !== `${bucket}/${name.slice(0, 4)}/${name}`) throw Error()
    res = await fetch(target, { signal, redirect: 'error', cache: 'no-store' })
  }
  if (res.status !== 200 || !res.body || Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel()
    throw Error()
  }
  const reader = res.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      limit -= value.byteLength
      if (limit < 0) throw Error()
      yield value
    }
  } finally {
    await reader.cancel()
  }
}

function files(feed: string) {
  return index(feed, async () => {
    const chunks = []
    for await (const chunk of download(feed, 512 * 1024, AbortSignal.timeout(4000))) chunks.push(chunk)
    const data = JSON.parse(Buffer.concat(chunks).toString())
    if (data.SourcePrefix !== feed || !Array.isArray(data.CurrentFiles)) throw Error()
    const names = new Map<number, string>()
    const pattern = new RegExp(`^${feed}-(\\d{4}-\\d\\d-\\d\\dT\\d\\d)_([0-5]\\d)\\.json\\.gz$`)
    for (const name of data.CurrentFiles) {
      const match = typeof name === 'string' && pattern.exec(name)
      if (!match) continue
      const iso = `${match[1]}:${match[2]}:00.000Z`
      const t = Date.parse(iso)
      if (Number.isFinite(t) && new Date(t).toISOString() === iso) names.set(t, name)
    }
    return names
  })
}

function utc(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value)
    ? Date.parse(value)
    : NaN
}

function collect(venue: Venue, pre: boolean, start: number, rows: Samples) {
  const ids = catalog(venue)
  return (line: string) => {
    if (!line) return
    // A Xetra minute can contain hundreds of MB of depth. Avoid decoding
    // unrelated books, but always check the actual JSON identity below.
    if (pre && !ids.has(/"instrumentIdentificationCode"\s*:\s*"([A-Z0-9]{12})"/.exec(line)?.[1] ?? '')) return
    const row = JSON.parse(line)
    const isin = row.instrumentIdentificationCode
    const segment = pre ? row.venue : row.venueOfExecution
    if (
      !ids.get(isin) ||
      row.rts !== 1 ||
      row.priceCurrency !== 'EUR' ||
      row.priceNotation !== 'MONE' ||
      (venue === 'F' ? segment !== 'FRAA' && segment !== 'FRAB' : segment !== 'XETA' && segment !== 'XETB') ||
      row.tradingSystem !== (venue === 'F' ? 'OTHR' : 'CLOB')
    )
      return
    const published = utc(row.publicationDateAndTime)
    if (!(published >= start && published < start + minute)) return
    const sample = rows.get(isin)
    if (sample === null) return
    if ((sample && sample.segment !== segment) || /\b(CANC|AMND)\b/.test(row.flags)) {
      rows.set(isin, null)
      return
    }
    if (pre) {
      if (sample && sample.published > published) return
      const bid = row.side?.BUYI?.[0]
      const ask = row.side?.SELL?.[0]
      // A newer one-sided or crossed book supersedes the previous snapshot.
      const next: Sample = { segment, published }
      if (
        row.tradingSystemPhase === (venue === 'F' ? 'UAUC' : 'COTR') &&
        validPrice(bid?.price) &&
        validPrice(ask?.price) &&
        bid.price <= ask.price &&
        Number.isFinite(bid.quantity) &&
        bid.quantity > 0 &&
        Number.isFinite(ask.quantity) &&
        ask.quantity > 0
      )
        next.book = { bid: bid.price, ask: ask.price, timestamp: published }
      rows.set(isin, next)
      return
    }
    const timestamp = utc(row.tradingDateAndTime)
    if (!(timestamp >= start && timestamp <= published) || !validPrice(row.price)) return
    const print = { price: row.price, timestamp }
    const next: Sample = sample ?? { segment, published }
    if (row.quantity === 0 && venue === 'XETRA' && row.flags === undefined) {
      if (next.zero) {
        rows.set(isin, null)
        return
      }
      next.zero = print
    } else if (
      Number.isFinite(row.quantity) &&
      row.quantity > 0 &&
      (row.flags === undefined || row.flags === 'ALGO') &&
      (!next.trade || timestamp >= next.trade.timestamp)
    )
      next.trade = print
    else return
    next.published = Math.max(next.published, published)
    rows.set(isin, next)
  }
}

function readMinute(venue: Venue, pre: boolean, start: number, name: string) {
  return archive(name, async () => {
    const rows: Samples = new Map()
    const accept = collect(venue, pre, start, rows)
    const signal = AbortSignal.timeout(pre ? (venue === 'F' ? 4500 : 15_000) : 6000)
    const limit = pre ? (venue === 'F' ? 6 : 32) : 1
    await pipeline(
      download('download/' + name, limit * mib, signal),
      createGunzip({ chunkSize: 128 * 1024 }),
      async (source) => {
        let left = limit * 16 * mib
        let carry = ''
        const decoder = new TextDecoder('utf-8', { fatal: true })
        for await (const chunk of source) {
          left -= chunk.length
          if (left < 0) throw Error()
          const lines = (carry + decoder.decode(chunk, { stream: true })).split('\n')
          carry = lines.pop()!
          if (carry.length > 16_384) throw Error()
          for (const line of lines) accept(line)
        }
        accept(carry + decoder.decode())
      },
      { signal },
    )
    return rows // never expose partial data on timeout, truncation or gzip CRC failure
  })
}

const romeHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome',
  hour: '2-digit',
  hourCycle: 'h23',
})
function closeTime(code: string, date: string) {
  const noon = Date.parse(date + 'T12:00:00Z')
  const midnight = noon - Number(romeHour.format(noon)) * 60 * minute
  return [14, 17.5, 20, 22].map((h) => midnight + h * 60 * minute).find((t) => !regularTime(code, t))!
}

async function observations(venue: Venue, listings: OfficialPrice[], now: number, pre: boolean) {
  const code = listings[0].code
  const { date, prior, live } = sessionDates(code, now)
  if (venue === 'XETRA' && pre && !live) return
  const feed = `${venue === 'F' ? 'DFRA' : 'DETR'}-${pre ? 'pretrade' : 'posttrade'}`
  const names = await files(feed)
  if (!names) return
  const end = Math.min(now, closeTime(code, date))
  const read = (t: number) => readMinute(venue, pre, t, names.get(t)!)
  // Public files are delayed. Never search the full day for a hit.
  const recent = [...names.keys()]
    .filter((t) => t <= end && end - t <= 30 * minute && regularTime(code, t))
    .sort((a, b) => b - a)
    .slice(0, pre ? (venue === 'F' ? 3 : 1) : 2)
  if (pre) {
    let pending = listings
    for (const [i, t] of recent.entries()) {
      if (!pending.length || t !== recent[0] - i * minute) break
      const rows = await read(t)
      if (!rows) break
      pending = pending.filter((listing) => {
        const sample = rows.get(listing.isin)
        if (sample?.book && sample.published <= now) listing.book = sample.book
        // An explicit withdrawal or rejected update must not resurrect an older book.
        return sample === undefined
      })
    }
    return
  }
  // Only the two minutes of the Xetra closing uncrossing, independently
  // for each session. Require complete files and exactly one zero-size print.
  const windows =
    venue === 'XETRA'
      ? [prior, date].map((day) => {
          const close = closeTime(code, day)
          const times = [close + 5 * minute, close + 6 * minute]
          return times.every((t) => t + minute <= now && names.has(t)) ? times : []
        })
      : []
  const [trades, ...auctions] = await Promise.all(
    [recent, ...windows].map((times) => Promise.all(times.map(read))),
  )
  for (const listing of listings) {
    const visible = (files: (Samples | undefined)[]) => {
      const samples = files.map((rows) => rows?.get(listing.isin))
      if (samples.includes(null) || new Set(samples.flatMap((s) => (s ? [s.segment] : []))).size > 1)
        return []
      return samples.filter((s): s is Sample => !!s && s.published <= now)
    }
    const trade = visible(trades).find((s) => s.trade)?.trade
    if (trade) listing.trade = trade
    for (const window of auctions) {
      if (window.includes(undefined)) continue
      const samples = visible(window)
      const prices = samples.flatMap((s) => s.zero ?? [])
      if (prices.length === 1 && !samples.some((s) => s.trade)) (listing.auctions ??= []).push(prices[0])
    }
  }
}

export async function germanPrices(codes: string[], now: number): Promise<OfficialPrice[]> {
  const result: OfficialPrice[] = []
  const tasks = []
  for (const venue of ['XETRA', 'F'] as const) {
    const listings: OfficialPrice[] = []
    for (const code of new Set(codes)) {
      if (!code.endsWith('.' + venue)) continue
      const item = eulerDirectory(venue).get(code)
      if (item && catalog(venue).get(item.isin) === code)
        listings.push({ code, isin: item.isin, source: 'Deutsche Börse' })
    }
    if (!listings.length) continue
    result.push(...listings)
    tasks.push(observations(venue, listings, now, true), observations(venue, listings, now, false))
  }
  await Promise.all(tasks)
  for (const row of result)
    if (!row.trade && !row.book && !row.auctions)
      row.issue = 'Nessuna osservazione disponibile da Deutsche Börse.'
  return result
}
