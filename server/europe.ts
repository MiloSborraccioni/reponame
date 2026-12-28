import { calendarDate } from '../src/book.ts'
import { validIsin } from '../src/isin.ts'
import { marketDate, venues } from '../src/market.ts'
import { lastSession, sessionDates, validPrice } from '../src/session.ts'
import type { Exchange, EuropeanBoard, EuropeanRow } from '../src/europe.ts'
import { estimated, loadEod, ProviderError } from './eod.ts'
import { milanDirectory } from './directory.ts'

function requestDate(exchange: Exchange, now: number) {
  if (Object.hasOwn(venues, exchange)) return lastSession(`.${exchange}`, now)
  // Outside the portfolio calendar, request a completed civil day only.
  const day = marketDate('', now)
  return new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10)
}

type Ticker = Pick<EuropeanRow, 'code' | 'name' | 'currency' | 'isin'>
const ticker = /^[A-Z0-9][A-Z0-9.-]{0,28}$/
function symbols(raw: unknown, exchange: Exchange) {
  if (!Array.isArray(raw) || raw.length > 100000) throw Error()
  const items = new Map<string, Ticker>()
  const duplicates = new Set<string>()
  for (const r of raw) {
    if (!r || r.Exchange !== exchange || typeof r.Code !== 'string' || !ticker.test(r.Code)) continue
    if (items.has(r.Code)) duplicates.add(r.Code)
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

// EODHD silently rolls a holiday back. Use only the most recent returned
// date; never join different sessions just to fill a missing symbol.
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
  const requested = requestDate(exchange, now)
  const cached = recent.get(exchange)
  if (cached && cached.expires > now && cached.board.requested === requested) return cached.board
  let items: Map<string, Ticker>
  const issues: string[] = []
  try {
    items = await loadEod(`exchange-symbol-list/${exchange}`, {}, 3600000, (raw) => symbols(raw, exchange))
  } catch (e) {
    if (exchange !== 'MI' || (e instanceof ProviderError && e.status !== 404)) throw e
    // The published EODHD exchange list does not guarantee Milan.
    items = new Map(
      milanDirectory().map((item) => [
        item.symbol.split('.')[0],
        { code: item.symbol, name: item.name, isin: item.isin, currency: item.currency },
      ]),
    )
    issues.push('Anagrafica locale di Milano. Il catalogo EODHD non ha confermato la sede.')
  }
  const day = (date: string) =>
    loadEod(`eod-bulk-last-day/${exchange}`, { date }, 15 * 60000, (raw) => prices(raw, exchange, date))
  const latest = await day(requested)
  const priorDate = new Date(Date.parse(latest.date) - 86400000).toISOString().slice(0, 10)
  const before = await day(priorDate).catch((e) => {
    issues.push(
      e instanceof ProviderError ? e.message : 'Nessun confronto disponibile per la seduta precedente.',
    )
    return null
  })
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
  const board = { exchange, requested, rows, date: latest.date, prior: before?.date ?? '', issues }
  if (before && Object.hasOwn(venues, exchange)) recent.set(exchange, { expires: now + 15 * 60000, board })
  return board
}
