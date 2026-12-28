import { calendarDate } from '../src/book.ts'
import type { Exchange } from '../src/europe.ts'
import { venues } from '../src/market.ts'
import { lastSession } from '../src/session.ts'
import { loadEod } from './eod.ts'

// EODHD v2 uses calendar IDs, NOT the symbols API's exchange suffixes.
// For portfolio markets keep the same calendar as Seduta (including
// Milan's full closure on 24 December 2026, not a shortened session).
const calendars: Partial<Record<Exchange, string>> = {
  LSE: 'LSE',
  SW: 'XSWX',
  VI: 'XWBO',
  ST: 'XSTO',
  CO: 'XCSE',
  OL: 'XOSL',
  HE: 'XHEL',
  IR: 'XDUB',
  WAR: 'XWAR',
  AT: 'ASEX',
  PR: 'XPRA',
  BUD: 'XBUD',
}
const day = 86_400_000
const time = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/

function calendar(raw: unknown, code: string) {
  const data = (
    raw as {
      data?: {
        Code: string
        Timezone: string
        TradingHours: { Close: string }
        ExchangeHolidays: Record<string, { Type: string; EarlyClose?: string }>
      }
    }
  )?.data
  if (
    !data ||
    data.Code !== code ||
    !data.Timezone ||
    !time.test(data.TradingHours?.Close) ||
    !data.ExchangeHolidays ||
    typeof data.ExchangeHolidays !== 'object'
  )
    throw Error()
  const holidays = new Map<string, string | null>()
  for (const [date, event] of Object.entries(data.ExchangeHolidays)) {
    if (!calendarDate(date)) throw Error()
    if (event.Type === 'EarlyClose' && event.EarlyClose && time.test(event.EarlyClose))
      holidays.set(date, event.EarlyClose)
    else if (event.Type === 'Bank' || event.Type === 'Official') holidays.set(date, null)
    else throw Error()
  }
  return { holidays, zone: data.Timezone, close: data.TradingHours.Close }
}

// Work in the venue's civil date. Subtract days only from a date at UTC
// midnight; subtracting 24h from a local clock would miss DST boundaries.
export async function europeDays(exchange: Exchange, now: number) {
  if (Object.hasOwn(venues, exchange)) {
    const code = '.' + exchange
    const date = lastSession(code, now)
    const prior = lastSession(code, Date.parse(date) - 2 * 3600_000)
    if (!date || !prior) throw Error()
    return { date, prior }
  }
  const code = calendars[exchange]
  if (!code) throw Error()
  const { holidays, zone, close } = await loadEod(`v2/exchange-details/${code}`, {}, 3600_000, (r) =>
    calendar(r, code),
  )
  const today = new Date(now).toLocaleDateString('sv-SE', { timeZone: zone })
  const clock = new Date(now).toLocaleTimeString('sv-SE', { timeZone: zone, hourCycle: 'h23' })
  const dates: string[] = []
  for (let i = 0; i < 20 && dates.length < 2; i++) {
    const dt = new Date(Date.parse(today) - i * day)
    if ([0, 6].includes(dt.getUTCDay())) continue
    const date = dt.toISOString().slice(0, 10)
    const end = holidays.has(date) ? holidays.get(date) : close
    if (end && (i > 0 || clock >= end)) dates.push(date)
  }
  if (dates.length !== 2) throw Error()
  return { date: dates[0], prior: dates[1] }
}
