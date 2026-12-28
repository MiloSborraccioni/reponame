import { calendarDate } from '../src/book.ts'
import { isExchange, type Exchange } from '../src/europe.ts'
import { validIsin } from '../src/isin.ts'
import { marketDate, type Period } from '../src/market.ts'
import { monthsBefore, type ChartBar } from '../src/priceHistory.ts'
import { validPrice } from '../src/session.ts'
import { error, json } from './access.ts'
import { eodToken } from './credentials.ts'
import { estimated, loadEod, parseReport, ProviderError } from './eod.ts'
import { europeDays, europeSymbols } from './europe.ts'

type Listing = { exchange: Exchange; code: string; isin: string; currency: string }
export type EuropeResearchData = Listing & { warnings: string[] } & (
    | { kind: 'history'; through: string; basis: 'adjusted' | 'close'; bars: ChartBar[] }
    | { kind: 'statements'; asOf: string; yearly: Period[] }
  )

const validUnit = (unit: string) => /^[A-Z]{3}$/.test(unit) && unit !== 'XXX'
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

// Unlike portfolio history, this series may be quoted in e.g. SEK or GBX.
// The single-symbol endpoint normally omits identifiers; reject any contradictions.
function history(raw: unknown, listing: Listing, ticker: string, from: string, through: string) {
  if (!Array.isArray(raw) || raw.length > 5000) throw Error()
  const { code, exchange, currency, isin } = listing
  const sessions = new Map<string, ChartBar | null>()
  for (const r of raw) {
    if (!object(r) || !calendarDate(r.date)) continue
    const { date, volume } = r
    if (date < from || date > through || [0, 6].includes(new Date(date).getUTCDay())) continue
    const duplicate = sessions.has(date)
    sessions.set(date, null)
    if (
      duplicate ||
      estimated(r) ||
      r.final === false ||
      [r.code, r.Code, r.symbol].some((v) => v != null && v !== code && v !== ticker) ||
      [r.exchange, r.Exchange, r.exchange_short_name].some((v) => v != null && v !== exchange) ||
      [r.currency, r.Currency, r.CurrencyCode, r.currency_code, r.currency_symbol].some(
        (v) => v != null && v !== currency,
      ) ||
      [r.isin, r.Isin, r.ISIN].some((v) => v != null && v !== isin)
    )
      continue
    const bar = {
      date,
      volume: typeof volume === 'number' && Number.isSafeInteger(volume) && volume >= 0 ? volume : null,
    }
    const close = validPrice(r.close) ? r.close : null
    if (validPrice(r.adjusted_close)) sessions.set(date, { ...bar, close, adjusted: r.adjusted_close })
    else if (close !== null) sessions.set(date, { ...bar, close })
  }
  const all = [...sessions.values()].filter((b) => b !== null).sort((a, b) => a.date.localeCompare(b.date))
  const adjusted = all.filter((b) => b.adjusted !== undefined)
  const basis = adjusted.length >= 2 ? 'adjusted' : 'close'
  const bars = basis === 'adjusted' ? adjusted : all.filter((b) => b.close !== null)
  if (bars.length < 2) return error('Meno di due chiusure EODHD verificabili per questa quotazione.', 422)
  const warnings: string[] = []
  if (bars.length < raw.length)
    warnings.push('Alcune osservazioni non verificabili o incomplete sono escluse.')
  if (bars.at(-1)!.date !== through) warnings.push(`Manca la chiusura attesa del ${through}.`)
  return json({ ...listing, kind: 'history', through, basis, bars, warnings } satisfies EuropeResearchData)
}

function statements(raw: unknown, listing: Listing, ticker: string, today: string) {
  if (!object(raw)) throw Error()
  const g = raw.General
  if (
    !object(g) ||
    g.Code !== ticker ||
    g.Exchange !== listing.exchange ||
    g.ISIN !== listing.isin ||
    [g.isin, g.Isin].some((id) => id != null && id !== listing.isin) ||
    g.CurrencyCode !== listing.currency ||
    (g.Type != null && g.Type !== 'Common Stock' && g.Type !== 'Preferred Stock') ||
    estimated(raw) ||
    estimated(g) ||
    raw.final === false ||
    g.final === false
  )
    return error('Identità, unità di quotazione o stato del bilancio EODHD non confermati.', 422)
  if (!object(raw.Financials) || !object(raw.Financials.Income_Statement))
    return error('Conto economico EODHD assente per questa quotazione.', 422)
  // parseReport expects a portfolio ticker without internal dots. Adapt only its
  // local input, after the exact check above; never rewrite the requested symbol.
  const symbol = ticker.replaceAll('.', '-')
  const report = parseReport({ ...raw, General: { ...g, Code: symbol } }, `${symbol}.${listing.exchange}`)
  const { asOf } = report
  if (!calendarDate(asOf) || asOf > today) return error('Data del bilancio EODHD non verificabile.', 422)
  const warnings = report.warnings ?? []
  // Accounts have their own currency (e.g. GBP for a GBX quote). No FX, price
  // multiples or cross-listing substitutions. Keep only dated, usable actuals.
  const recent = report.yearly.slice(0, 5)
  const yearly = recent.filter(
    (p) =>
      calendarDate(p.date) &&
      p.date <= asOf &&
      validUnit(p.currency) &&
      [p.revenue, p.operating, p.income, p.fcf, p.equity, p.netDebt].some(Number.isFinite),
  )
  if (!yearly.length) return error('Nessun bilancio annuale verificabile per questa quotazione.', 422)
  if (recent.length !== yearly.length)
    warnings.push('Esercizi con date, valuta o importi non validi esclusi.')
  if (yearly.length === 1) warnings.push('Un solo esercizio disponibile: crescita non calcolabile.')
  return json({ ...listing, kind: 'statements', asOf, yearly, warnings } satisfies EuropeResearchData)
}

export async function europeResearch(input: Record<string, unknown>): Promise<Response> {
  const { action, exchange, code, isin, kind } = input
  if (
    action !== 'europeResearch' ||
    Object.keys(input).length !== 5 ||
    !isExchange(exchange) ||
    typeof code !== 'string' ||
    !code.endsWith(`.${exchange}`) ||
    typeof isin !== 'string' ||
    !validIsin(isin) ||
    (kind !== 'history' && kind !== 'statements')
  )
    return error('Richiesta di approfondimento non valida.', 400)
  const ticker = code.slice(0, -exchange.length - 1)
  if (!/^[A-Z0-9][A-Z0-9.-]{0,28}$/.test(ticker)) return error('Ticker non valido.', 400)
  if (!eodToken()) return error('EODHD non configurato.', 503)
  try {
    const item = (await europeSymbols(exchange)).get(ticker)
    if (!item || item.code !== code || item.isin !== isin || !validUnit(item.currency))
      return error('Titolo, ISIN o valuta non confermati dal listino EODHD.', 422)
    const listing = { exchange, code, isin, currency: item.currency }
    const now = Date.now()
    // loadEod caches *parsed* results by URL, not by ISIN or parser. Do not
    // reuse a cached portfolio report or another identity's observations.
    if (kind === 'statements') {
      const raw = await loadEod(`fundamentals/${code}`, {}, 0, (data) => data)
      return statements(raw, listing, ticker, marketDate(code, now))
    }
    const { date: through } = await europeDays(exchange, now)
    const from = monthsBefore(through, 60)
    const raw = await loadEod(
      `eod/${code}`,
      { from, to: through, order: 'a', period: 'd' },
      0,
      (data) => data,
    )
    return history(raw, listing, ticker, from, through)
  } catch (e) {
    if (e instanceof ProviderError && [401, 402, 403, 404, 429, 503, 504].includes(e.status))
      return error(e.message, e.status)
    return error('Dati EODHD non disponibili. Verifica copertura e piano.', 502)
  }
}
