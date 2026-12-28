import { calendarDate, total, type Analysis, type Book } from './book.ts'
import {
  freshFx,
  intradayQuote,
  marketDate,
  matchesPosition,
  priceFloor,
  type FxTick,
  type Quote,
  type QuoteMap,
} from './market.ts'
import { regularTime } from './marketHours.ts'
import type { Bar } from './priceHistory.ts'

// A close is a reference, never a live price. Do not silently skip a missing
// trading day, or use a preliminary daily candle while the venue is open.
export function lastSession(code: string, now: number) {
  const us = code.endsWith('.US')
  const date = marketDate(code, now)
  const clock = new Date(now).toLocaleTimeString('sv-SE', {
    timeZone: us ? 'America/New_York' : 'Europe/Rome',
    hourCycle: 'h23',
  })
  let t = Date.parse(date)
  if (clock < (us ? '09:30' : '09:00') || regularTime(code, now)) t -= 86400000
  for (let i = 0; i < 10; i++, t -= 86400000) {
    if (regularTime(code, t + (us ? 15 : 10) * 3600000)) return new Date(t).toISOString().slice(0, 10)
  }
  return ''
}

export type Reference = Pick<Bar, 'date' | 'close'>
export type SessionData = { bars: Record<string, Reference[]>; ticks: Quote[] }
export type Move = {
  date: string
  price: number
  previous: number
  change: number
  source: string
  at?: number
  amount?: number
}

export function sessionReport(
  book: Book,
  stats: Analysis,
  mapping: QuoteMap,
  data: SessionData,
  now: number,
  fx?: FxTick,
) {
  const moves = new Map<string, Move>()
  const gaps = new Map<string, string>()
  for (const s of stats.rows) {
    if (book.demo && s.change != null) {
      moves.set(s.id, {
        date: book.asOf,
        price: s.price,
        previous: s.price / (1 + s.change / 100),
        change: s.change,
        source: 'Simulazione',
        amount: s.dayEUR,
      })
      continue
    }
    const code = mapping[s.id]
    const skip = (reason: string) => gaps.set(s.id, reason)
    if (!code) {
      skip('Verifica il codice del listino')
      continue
    }
    const live = regularTime(code, now)
    const date = live ? marketDate(code, now) : lastSession(code, now)
    const tick = data.ticks
      .filter(
        (q) =>
          q.code === code &&
          intradayQuote(q, now) &&
          matchesPosition(q, s) &&
          marketDate(code, q.timestamp) === date,
      )
      .sort((a, b) => b.timestamp - a.timestamp)[0]
    if (live && !tick) {
      skip('Manca uno scambio entro 15 min')
      continue
    }
    const bars = data.bars[code] ?? []
    const pick = (day: string) => {
      const hits = bars.filter((b) => b.date === day)
      return hits.length === 1 ? hits[0].close : null
    }
    const price = live ? tick.price : pick(date)
    // 22:00 UTC of the preceding day is after both markets' closes.
    const prior = lastSession(code, Date.parse(date) - 2 * 3600000)
    const previous = live && !tick.source && tick.previous != null ? tick.previous : pick(prior)
    if (!calendarDate(date) || date < priceFloor(book, s)) {
      skip('Data precedente alla posizione')
      continue
    }
    if (!price || !Number.isFinite(price) || price <= 0 || price > 1e12) {
      skip('Chiusura non ancora disponibile')
      continue
    }
    if (!previous || !Number.isFinite(previous) || previous <= 0 || previous > 1e12) {
      skip('Manca la chiusura precedente')
      continue
    }
    const rate = s.currency === 'EUR' ? 1 : fx && freshFx(fx, now) ? fx.rate : undefined
    const traded =
      (book.quantityChangeDate && book.quantityChangeDate >= date) ||
      (s.opened && s.opened >= date) ||
      book.trades.some((t) => t.type !== 'Dividendo' && t.date >= date)
    moves.set(s.id, {
      date,
      price,
      previous,
      change: (price / previous - 1) * 100,
      source: live ? (tick.source ?? 'EODHD') : 'Chiusura EODHD',
      at: live ? tick.timestamp : undefined,
      amount: rate && !traded ? ((price - previous) * s.quantity) / rate : undefined,
    })
  }
  const values = [...moves.values()]
  const dates = new Set(values.map((v) => v.date))
  const complete =
    values.length > 0 && !gaps.size && dates.size === 1 && values.every((v) => v.amount != null)
  const amount = complete ? total(values.map((v) => v.amount!)) : null
  const base = complete
    ? total(
        stats.rows.map(
          (s) =>
            (s.quantity * moves.get(s.id)!.previous) /
            (s.currency === 'USD' ? (book.demo ? book.fx : fx!.rate) : 1),
        ),
      )
    : 0
  const kind = book.demo
    ? 'Simulazione'
    : !values.length
      ? 'Seduta'
      : values.every((v) => v.at)
        ? 'Intraday'
        : values.some((v) => v.at)
          ? 'Intraday e chiusure'
          : 'Chiusura'
  return {
    moves,
    gaps,
    amount,
    change: amount != null && base > 0 ? (amount / base) * 100 : null,
    kind,
    date: dates.size === 1 ? values[0].date : '',
  }
}
