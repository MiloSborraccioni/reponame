import { calendarDate } from '../src/book.ts'
import { validIsin } from '../src/isin.ts'
import { venues } from '../src/market.ts'
import { sessionDates, validPrice } from '../src/session.ts'
import { marketMic, type Exchange, type EuropeanBoard, type EuropeanRow } from '../src/europe.ts'
import { catalogIsins } from './directory.ts'
import { estimated, loadEod, ProviderError } from './eod.ts'
import { europeDays } from './europeCalendar.ts'
export { europeDays }

type Ticker = Pick<EuropeanRow, 'code' | 'name' | 'currency' | 'isin'>
const ticker = /^[A-Z0-9][A-Z0-9.-]{0,28}$/
function symbols(raw: unknown, exchange: Exchange) {
  if (!Array.isArray(raw) || raw.length > 100000) throw Error()
  const items = new Map<string, Ticker>()
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const r of raw) {
    if (!r || r.Exchange !== exchange || typeof r.Code !== 'string' || !ticker.test(r.Code)) continue
    if (seen.has(r.Code)) duplicates.add(r.Code)
    seen.add(r.Code)
    if (!['Common Stock', 'Preferred Stock'].includes(r.Type)) continue
    const isin = r.Isin ?? r.ISIN
    items.set(r.Code, {
      code: `${r.Code}.${exchange}`,
      name: typeof r.Name === 'string' ? r.Name.slice(0, 160) : r.Code,
      currency: typeof r.Currency === 'string' && /^[A-Z]{3}$/.test(r.Currency) ? r.Currency : '',
      isin: typeof isin === 'string' && validIsin(isin) ? isin : '',
    })
  }
  for (const code of duplicates) items.delete(code)
  if (!items.size) throw Error()
  return items
}

export async function europeSymbols(exchange: Exchange) {
  if (exchange === 'MI') throw new ProviderError(404)
  return loadEod(`exchange-symbol-list/${exchange}`, {}, 3600000, (raw) => symbols(raw, exchange))
}

// The bulk API can silently roll a holiday back, or return no rows at all.
// Never promote that older print to the requested session.
function prices(raw: unknown, exchange: Exchange, requested: string) {
  if (!Array.isArray(raw) || raw.length > 100000) throw Error()
  const rows = new Map<string, Record<string, unknown> | null>()
  let date = ''
  for (const r of raw) {
    if (
      !r ||
      r.exchange_short_name !== exchange ||
      typeof r.code !== 'string' ||
      !ticker.test(r.code) ||
      !calendarDate(r.date) ||
      r.date > requested ||
      r.date < date ||
      [0, 6].includes(new Date(r.date).getUTCDay())
    )
      continue
    if (r.date > date) {
      date = r.date
      rows.clear()
    }
    rows.set(r.code, rows.has(r.code) || estimated(r) || r.final === false ? null : r)
  }
  if (!date || Date.parse(requested) - Date.parse(date) > 7 * 86400000) throw Error()
  return { date, rows }
}

function values(meta: Ticker, row?: Record<string, unknown> | null) {
  if (
    !row ||
    !meta.currency ||
    (row.currency != null && row.currency !== meta.currency) ||
    (row.isin != null && row.isin !== meta.isin)
  )
    return null
  const amount = (v: unknown) => (validPrice(v) ? v : null)
  const { open, high, low, close, volume } = row
  if (!validPrice(close)) return null
  const rangeOk =
    validPrice(low) &&
    validPrice(high) &&
    low <= close &&
    high >= close &&
    (!validPrice(open) || (open >= low && open <= high))
  return {
    close,
    open: amount(open),
    high: rangeOk ? high : null,
    low: rangeOk ? low : null,
    volume: typeof volume === 'number' && Number.isFinite(volume) && volume >= 0 ? volume : null,
  }
}

const recent = new Map<Exchange, { expires: number; board: EuropeanBoard }>()
export function cachedPair(code: string, isin: string | undefined, now: number) {
  if (!isin) return
  const hit = recent.get(code.split('.')[1] as Exchange)
  if (!hit || hit.expires <= now) return
  const { board } = hit
  const { date, prior, live } = sessionDates(code, now)
  if (board.date !== (live ? prior : date) || (!live && board.prior !== prior)) return
  const item = board.rows.find((r) => r.code === code && r.currency === 'EUR' && r.isin === isin)
  if (!item || !validPrice(item.close) || (!live && !validPrice(item.previous))) return
  return [
    { date: board.prior, close: item.previous, isin },
    { date: board.date, close: item.close, isin },
  ]
}

export async function europeBoard(exchange: Exchange, now: number): Promise<EuropeanBoard> {
  const { date: requested, prior } = await europeDays(exchange, now)
  const cached = recent.get(exchange)
  if (cached && cached.expires > now && cached.board.requested === requested && cached.board.prior === prior)
    return cached.board
  const items = await europeSymbols(exchange)
  const issues: string[] = []
  const day = (date: string) =>
    loadEod(`eod-bulk-last-day/${exchange}`, { date }, 15 * 60000, (raw) => prices(raw, exchange, date))
  const latest = await day(requested)
  let limited = false
  let before
  if (latest.date === requested) {
    try {
      const previous = await day(prior)
      if (previous.date === prior) before = previous
      else
        issues.push(
          `Richiesta la chiusura del ${prior}, ricevuta quella del ${previous.date}: confronto escluso.`,
        )
    } catch (e) {
      limited = e instanceof ProviderError && [401, 402, 403, 429].includes(e.status)
      issues.push(e instanceof ProviderError ? e.message : `Nessun confronto disponibile per il ${prior}.`)
    }
  } else issues.push('Ultima seduta attesa assente. Dati di archivio esclusi dai confronti.')
  const rows: EuropeanRow[] = []
  for (const [code, meta] of items) {
    const current = values(meta, latest.rows.get(code))
    const previous = values(meta, before?.rows.get(code))
    rows.push({
      ...meta,
      previous: previous?.close ?? null,
      ...(current ?? { close: null, open: null, high: null, low: null, volume: null }),
    })
  }
  const board = {
    exchange,
    requested,
    rows,
    date: latest.date,
    prior,
    issues,
    limited,
    catalog: catalogIsins(marketMic[exchange]),
  }
  if (before && Object.hasOwn(venues, exchange)) recent.set(exchange, { expires: now + 15 * 60000, board })
  return board
}
