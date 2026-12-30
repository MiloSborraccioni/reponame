import { calendarDate, total, validFx, type Analysis, type Book } from './book.ts'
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
import { openingTime, regularTime } from './marketHours.ts'
import type { Bar } from './priceHistory.ts'
import { officialSource, type OfficialPrice } from './official.ts'
import { validIsin } from './isin.ts'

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
  if (clock < openingTime(code) || regularTime(code, now)) t -= 86400000
  for (let i = 0; i < 10; i++, t -= 86400000) {
    if (regularTime(code, t + (us ? 15 : 10) * 3600000)) return new Date(t).toISOString().slice(0, 10)
  }
  return ''
}

export type Reference = Pick<Bar, 'date' | 'close'> & {
  source?: 'Eulerpool' | 'Deutsche Börse' | 'SIX'
  isin?: string
  indicative?: number
}
export type SessionData = {
  bars: Record<string, Reference[]>
  ticks: Quote[]
  official?: Record<string, OfficialPrice>
  fx?: FxTick
  closingFx?: { date: string; rate: number }
  ecbFx?: { date: string; value: number }
  issues?: Record<string, string>
  conflicts?: string[]
}

// A ticker without an ISIN in the archive is not permission to combine
// different share classes. Check the union, including sparse refreshes.
export function conflictingIsins(code: string, data: SessionData, local?: string) {
  const identities = new Set(
    [
      local,
      data.official?.[code]?.isin,
      ...(data.bars[code] ?? []).map((r) => r.isin),
      ...data.ticks.filter((q) => q.code === code).map((q) => q.isin),
    ].filter(Boolean),
  )
  return identities.size > 1
}

export function sessionDates(code: string, now: number) {
  const live = regularTime(code, now)
  const date = live ? marketDate(code, now) : lastSession(code, now)
  const prior = lastSession(code, Date.parse(date) - 2 * 3600000)
  return { live, date, prior }
}
export function referenceAt(bars: Reference[], date: string, isin?: string) {
  const hits = bars.filter((b) => b.date === date)
  if (hits.length !== 1) return
  const bar = hits[0]
  if (bar.source && (!bar.isin || (isin && isin !== bar.isin))) return
  return bar
}
export const validPrice = (price: unknown): price is number =>
  typeof price === 'number' && Number.isFinite(price) && price > 0 && price <= 1e12
export type Move = {
  date: string
  price: number
  previous: number
  change: number
  source: string
  closeDate?: string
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
  const observations = new Map<string, OfficialPrice>()
  const lastTrades = new Map<string, { date: string; price: number; timestamp: number }>()
  const tradeComparisons = new Map<string, number>()
  const standalone = new Map<string, Omit<Move, 'previous' | 'change' | 'amount'>>()
  const provisional = new Map<string, { price: number; date: string; change?: number }>()
  const reasons = new Set<string>()
  const conversion = [fx, data.fx]
    .filter((t): t is FxTick => !!t && freshFx(t, now))
    .sort((a, b) => b.timestamp - a.timestamp)
    .at(0)
  // The ECB fixing is a dated reference, not an FX close or a streaming tick.
  const usd = !conversion && (data.closingFx || data.ecbFx) && sessionDates('USD.US', now)
  const dailyFx =
    usd && !usd.live && calendarDate(usd.date)
      ? [
          { date: data.closingFx?.date, rate: data.closingFx?.rate, source: 'chiusura EODHD' },
          { date: data.ecbFx?.date, rate: data.ecbFx?.value, source: 'riferimento BCE' },
        ].find(
          (f): f is { date: string; rate: number; source: string } =>
            f.date === usd.date &&
            typeof f.rate === 'number' &&
            validFx(f.rate) &&
            f.rate >= 0.1 &&
            f.rate <= 10,
        )
      : undefined
  const fxRate = conversion?.rate ?? dailyFx?.rate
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
    if (data.conflicts?.includes(code) || conflictingIsins(code, data, s.isin)) {
      skip('ISIN diverso dal catalogo: verifica il listino')
      continue
    }
    const { live, date, prior } = sessionDates(code, now)
    const observed = data.official?.[code]
    if (
      observed &&
      observed.code === code &&
      s.currency === 'EUR' &&
      (!s.isin || observed.isin === s.isin) &&
      date >= priceFloor(book, s)
    ) {
      // Even the context-only prices must expire when a new session starts.
      const current = (t: number) => t <= now && marketDate(code, t) === date
      const trade =
        observed.trade && validPrice(observed.trade.price) && current(observed.trade.timestamp)
          ? observed.trade
          : undefined
      const depth = observed.book && current(observed.book.timestamp) ? observed.book : undefined
      const priorTrade =
        trade &&
        observed.source === 'Euronext' &&
        validPrice(observed.priorTrade?.price) &&
        marketDate(code, observed.priorTrade!.timestamp) === prior
          ? observed.priorTrade
          : undefined
      if (trade || depth) observations.set(s.id, { ...observed, trade, priorTrade, book: depth })
      // Only compare completed days. These are not official closes or portfolio moves.
      if (!live && trade && priorTrade) tradeComparisons.set(s.id, (trade.price / priorTrade.price - 1) * 100)
    }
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
      skip(
        observations.get(s.id)?.book
          ? 'Denaro e lettera disponibili, nessuno scambio verificato entro 15 min'
          : 'Manca uno scambio entro 15 min',
      )
      continue
    }
    const bars = data.bars[code] ?? []
    const last = referenceAt(bars, date, s.isin)
    const before = referenceAt(bars, prior, s.isin)
    const price = live ? tick.price : last?.close
    const fromQuote = live && !tick.source && validPrice(tick.previous)
    const previous = fromQuote ? tick.previous : before?.close
    if (!calendarDate(date) || date < priceFloor(book, s)) {
      skip('Data precedente alla posizione')
      continue
    }
    if (!validPrice(price)) {
      // An order-book print can support a separately labelled estimate only.
      // Include the short closing auction window, not extended-hours trades.
      const observation = observations.get(s.id)
      const trade = observation?.trade
      if (
        !live &&
        observation?.source === 'Euronext' &&
        officialSource(code) === 'Euronext' &&
        trade?.observedAfterClose === true &&
        validIsin(observation.isin) &&
        Number.isSafeInteger(trade.timestamp) &&
        (regularTime(code, trade.timestamp) || regularTime(code, trade.timestamp - 10 * 60000))
      ) {
        lastTrades.set(s.id, { date, price: trade.price, timestamp: trade.timestamp })
      }
      if (!live && last?.source === 'Eulerpool' && validPrice(last.indicative)) {
        provisional.set(s.id, {
          price: last.indicative,
          date,
          change:
            validPrice(previous) && before?.source === last.source
              ? (last.indicative / previous - 1) * 100
              : undefined,
        })
      }
      skip(
        observations.get(s.id)?.trade
          ? `Scambio disponibile, manca il riferimento di chiusura del ${date}`
          : `Chiusura del ${date} non ancora disponibile`,
      )
      continue
    }
    const auction = !live && last?.source === 'Deutsche Börse'
    const closeDate = !live && !auction ? date : undefined
    const source = auction
      ? 'Asta Xetra senza scambi · Deutsche Börse'
      : `Chiusura ${last?.source ?? 'EODHD'}`
    if (!validPrice(previous) || (!live && before?.source !== last?.source)) {
      standalone.set(s.id, {
        price,
        date,
        source: live ? (tick.source ?? 'EODHD') : source,
        closeDate,
        at: live ? tick.timestamp : undefined,
      })
      skip(`Manca la chiusura precedente del ${prior}`)
      continue
    }
    const rate = s.currency === 'EUR' ? 1 : fxRate
    const traded =
      (book.quantityChangeDate && book.quantityChangeDate >= date) ||
      (s.opened && s.opened >= date) ||
      book.trades.some((t) => t.type !== 'Dividendo' && t.date >= date)
    if (!rate)
      reasons.add(
        live ? 'Cambio EUR/USD entro 15 min mancante' : 'Cambio EUR/USD recente o di chiusura mancante',
      )
    if (traded) reasons.add('Quantità cambiate durante o dopo la seduta')
    const reference = fromQuote ? 'EODHD' : (before?.source ?? 'EODHD')
    moves.set(s.id, {
      date,
      price,
      previous,
      change: (price / previous - 1) * 100,
      source: live ? `${tick.source ?? 'EODHD'} · rif. ${reference}` : source,
      closeDate,
      at: live ? tick.timestamp : undefined,
      amount: rate && !traded ? ((price - previous) * s.quantity) / rate : undefined,
    })
  }
  const values = [...moves.values()]
  for (const id of moves.keys()) tradeComparisons.delete(id)
  const dates = new Set(values.map((v) => v.date))
  const complete =
    values.length > 0 && !gaps.size && dates.size === 1 && values.every((v) => v.amount != null)
  const amount = complete ? total(values.map((v) => v.amount!)) : null
  const base = complete
    ? total(
        stats.rows.map(
          (s) =>
            (s.quantity * moves.get(s.id)!.previous) /
            (s.currency === 'USD' ? (book.demo ? book.fx : fxRate!) : 1),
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
  if (gaps.size)
    reasons.add(`${gaps.size} ${gaps.size === 1 ? 'variazione da verificare' : 'variazioni da verificare'}`)
  if (dates.size > 1) reasons.add('Sedute di date diverse')
  const known = dates.size === 1 ? values.flatMap((v) => (v.amount == null ? [] : [v.amount])) : []
  return {
    moves,
    tradeComparisons,
    gaps,
    observations,
    lastTrades,
    standalone,
    provisional,
    conversion,
    closingFx: dailyFx,
    reasons: [...reasons],
    partial: !complete && known.length ? { amount: total(known), count: known.length } : null,
    amount,
    change: amount != null && base > 0 ? (amount / base) * 100 : null,
    kind,
    date: dates.size === 1 ? values[0].date : '',
  }
}

// Overlay only the session columns. Prices, book value and cost remain those
// of the separately authorised valuation feed.
export function withSession(stats: Analysis, report: ReturnType<typeof sessionReport>): Analysis {
  return {
    ...stats,
    day: report.amount,
    rows: stats.rows.map((s) => {
      const move = report.moves.get(s.id)
      return { ...s, change: move?.change, dayEUR: report.date ? move?.amount : undefined }
    }),
  }
}
