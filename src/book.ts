import Papa from 'papaparse'
import { validIsin } from './isin.ts'
import type { Activity } from './activity.ts'

export type Stock = {
  isin?: string
  opened?: string
  symbol: string
  name: string
  exchange: string
  sector: string
  currency: 'EUR' | 'USD'
  quantity: number
  cost: number
  price: number
  change?: number
  dayEUR?: number
}
export type Thesis = {
  strategy: string
  idea: string
  watch: string
  invalid: string
  review: string
  state: string
  target: string
  floor: string
}
export type Trade = {
  symbol: string
  type: 'Acquisto' | 'Vendita' | 'Dividendo'
  date: string
  qty: number
  price: number
  fee: number
  fx: number
  tactical: boolean
  note: string
}
export type Execution = Trade & { cash: number; realized: number; name: string; currency: string }
export type Assumptions = {
  eps: number
  years: number
  discount: number
  growth: number
  multiple: number
  source: string
  date: string
}
type ArchivedResearch = {
  id: string
  name?: string
  isin?: string
  currency?: Stock['currency']
  thesis?: Thesis
  model?: Assumptions
  revisions?: (Thesis & { date: string })[]
}
export type Book = {
  demo: boolean
  fromPhoto?: boolean
  activity?: Activity
  stocks: Stock[]
  fx: number
  fxDate: string
  asOf: string
  quoteDate?: string
  theses: Record<string, Thesis>
  trades: Execution[]
  snapshots: { date: string; value: number }[]
  models?: Record<string, Assumptions>
  revisions?: Record<string, (Thesis & { date: string })[]>
  archivedResearch?: ArchivedResearch[]
}
export const fmt = (n: number, digits = 2) =>
  n.toLocaleString('it-IT', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: 'always',
  })
export const eur = (n: number) => fmt(n) + ' €'
export const signed = (n: number) => (n > 0 ? '+' : '') + fmt(n)
export const pct = (n: number) => signed(n) + '%'
export const tone = (n: number) => (n > 0 ? 'green' : n < 0 ? 'red' : '')
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
export const calendarDate = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s
export const dateLabel = (date: string) =>
  date
    ? new Date(date + 'T12:00:00Z').toLocaleDateString('it-IT', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Europe/Rome',
      })
    : 'Senza data'
export const total = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
export const stockKey = (s: Stock) => `${s.exchange}:${s.symbol}`
export type PriceMark = { source: string; timestamp: number }
export function analyze({ stocks, fx }: Book, marks?: Map<string, PriceMark>) {
  const values = stocks.map((s) => (s.quantity * s.price) / (s.currency === 'USD' ? fx : 1))
  const nav = total(values)
  const rows = stocks
    .map((s, i) => {
      const value = values[i],
        basis = (s.cost * s.quantity) / (s.currency === 'USD' ? fx : 1)
      return {
        ...s,
        ...(marks ? { marketMark: marks.get(stockKey(s)), archived: !marks.has(stockKey(s)) } : {}),
        id: stockKey(s),
        value,
        weight: nav ? (value / nav) * 100 : 0,
        pl: value - basis,
        ret: 100 * (s.price / s.cost - 1),
      }
    })
    .sort((a, b) => b.value - a.value)
  const pl = total(rows.map((s) => s.pl))
  const day = rows.length && rows.every((s) => s.dayEUR != null) ? total(rows.map((s) => s.dayEUR!)) : null
  return {
    rows,
    nav,
    pl,
    day,
    basis: nav - pl,
    top: total(rows.slice(0, 3).map((s) => s.weight)),
    usd: total(rows.filter((s) => s.currency === 'USD').map((s) => s.value)),
  }
}
export type Analysis = ReturnType<typeof analyze>
export type Position = Analysis['rows'][number]
export const fields = [
  'symbol',
  'name',
  'exchange',
  'sector',
  'currency',
  'quantity',
  'cost',
  'price',
  'change',
  'dayEUR',
  'isin',
  'opened',
]
export function csv(stocks: Stock[]) {
  return Papa.unparse(
    { fields, data: stocks.map((s) => fields.map((k) => s[k as keyof Stock])) },
    { delimiter: ';', escapeFormulae: /^[=+@\t\r]|^-[^\d]/ },
  )
}
const number = (v: string) => Number(v.trim().replace(',', '.'))
const positive = (n: number) => Number.isFinite(n) && n > 0 && n <= 1e12
export function readCSV(text: string): Stock[] {
  if (text.length > 2_000_000) throw Error('File troppo grande (massimo 2 MB).')
  const { data, errors, meta } = Papa.parse<Record<string, string>>(text.trim(), {
    header: true,
    skipEmptyLines: 'greedy',
    transform: (v) => v.trim(),
  })
  if (
    errors.length ||
    !data.length ||
    data.length > 500 ||
    !fields.slice(0, 8).every((f) => meta.fields?.includes(f))
  )
    throw Error('CSV non riconosciuto. Usa il modello con intestazioni e massimo 500 righe.')
  const seen = new Set<string>()
  return data.map((r, i) => {
    const { symbol, name, exchange, sector, currency } = r
    const quantity = number(r.quantity),
      cost = number(r.cost),
      price = number(r.price)
    const change = r.change ? number(r.change) : undefined,
      dayEUR = r.dayEUR ? number(r.dayEUR) : undefined
    const validCode = (s: string) => /^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(s)
    if (
      !validCode(symbol) ||
      !validCode(exchange) ||
      ![name, sector].every((s) => s && s.length <= 100 && !/^[=+@\-]/.test(s)) ||
      (currency !== 'EUR' && currency !== 'USD') ||
      ![quantity, cost, price].every(positive) ||
      (change != null && (!Number.isFinite(change) || change <= -100)) ||
      (dayEUR != null && !Number.isFinite(dayEUR))
    )
      throw Error(
        `Riga ${i + 2}: controlla simbolo, borsa, valuta e numeri positivi senza separatori delle migliaia.`,
      )
    const s: Stock = { symbol, name, exchange, sector, currency, quantity, cost, price, change, dayEUR }
    if (r.opened) {
      if (!calendarDate(r.opened) || r.opened > today())
        throw Error(`Riga ${i + 2}: data di apertura non valida (AAAA-MM-GG).`)
      s.opened = r.opened
    }
    if (r.isin) {
      s.isin = r.isin.toUpperCase()
      if (!validIsin(s.isin)) throw Error(`Riga ${i + 2}: ISIN non valido.`)
    }
    if (seen.has(stockKey(s))) throw Error(`Riga ${i + 2}: posizione duplicata.`)
    seen.add(stockKey(s))
    return s
  })
}

export function makeBook(stocks: Stock[], fx: number, fxDate: string, asOf = '', demo = false): Book {
  if (!positive(fx)) throw Error('Cambio EUR/USD non valido.')
  const book: Book = {
    stocks,
    fx,
    fxDate,
    asOf,
    quoteDate: asOf,
    demo,
    trades: [],
    theses: {},
    snapshots: [],
  }
  return recordValue(book)
}
function recordValue(book: Book) {
  if (!book.asOf) return book
  const snapshots = book.snapshots.filter((p) => p.date !== book.asOf)
  snapshots.push({ date: book.asOf, value: analyze(book).nav })
  return { ...book, snapshots }
}

// A ticker can be reassigned. Keep closed research in the local archive,
// but only reactivate it for a verified return of the same listing.
function reconcileResearch(book: Book, stocks: Stock[]): Book {
  const before = new Map(book.stocks.map((s) => [stockKey(s), s]))
  const after = new Set(stocks.map(stockKey))
  const theses = { ...book.theses }
  const models = { ...book.models }
  const revisions = { ...book.revisions }
  const archive = [...(book.archivedResearch ?? [])]
  const keys = new Set([...Object.keys(theses), ...Object.keys(models), ...Object.keys(revisions)])
  let changed = false
  for (const id of keys) {
    const previous = before.get(id)
    // Older archives can have research for a closed position but no recorded ISIN.
    if (previous && after.has(id)) continue
    archive.unshift({
      id,
      name: previous?.name,
      isin: previous?.isin,
      currency: previous?.currency,
      thesis: theses[id],
      model: models[id],
      revisions: revisions[id],
    })
    delete theses[id]
    delete models[id]
    delete revisions[id]
    changed = true
  }
  for (const s of stocks) {
    const id = stockKey(s)
    if (before.has(id) || !s.isin || !validIsin(s.isin)) continue
    const i = archive.findIndex((old) => old.id === id && old.isin === s.isin && old.currency === s.currency)
    if (i < 0) continue
    const [entry] = archive.splice(i, 1)
    if (entry.thesis) theses[id] = entry.thesis
    if (entry.model) models[id] = entry.model
    if (entry.revisions) revisions[id] = entry.revisions
    changed = true
  }
  return changed ? { ...book, theses, models, revisions, archivedResearch: archive } : book
}

export function updated(book: Book, stocks: Stock[], fx: number, fxDate: string, date: string) {
  if (book.asOf && date < book.asOf) throw Error('La data precede l’ultima rilevazione.')
  if (!positive(fx)) throw Error('Cambio EUR/USD non valido.')
  const reconciled = stocks.map((s) => {
    const prev = book.stocks.find((x) => stockKey(x) === stockKey(s))
    if (prev && prev.currency !== s.currency)
      throw Error(`Valuta variata per ${s.symbol}. Crea un nuovo portafoglio.`)
    if (prev?.isin && s.isin && s.isin !== prev.isin)
      throw Error(`ISIN variato per ${s.symbol}. Verifica l’identità del titolo.`)
    return {
      ...s,
      ...(prev?.isin && !s.isin && { isin: prev.isin }),
      ...(prev?.opened && !s.opened && { opened: prev.opened }),
    }
  })
  return recordValue({
    ...reconcileResearch(book, reconciled),
    stocks: reconciled,
    fx,
    fxDate,
    asOf: date,
    quoteDate: date,
  })
}

// Snapshot accounting: the opening price already includes any historical costs.
// New fees are in the instrument currency. No historical FX or fiscal P/L inferred.
export function execute(book: Book, t: Trade, newStock?: Stock): Book {
  const old = book.stocks.find((x) => stockKey(x) === t.symbol)
  const s = old ?? newStock
  if (!s || (!old && t.type !== 'Acquisto') || stockKey(s) !== t.symbol) throw Error('Titolo non valido.')
  if (!calendarDate(t.date) || t.date > today() || t.date < book.asOf || (old?.opened && t.date < old.opened))
    throw Error('Data non valida: inserisci operazioni in ordine cronologico, non future.')
  if (![t.qty, t.price, t.fx].every(positive) || !Number.isFinite(t.fee) || t.fee < 0)
    throw Error('Controlla prezzo, quantità, cambio e costi.')
  const buy = t.type === 'Acquisto',
    div = t.type === 'Dividendo'
  const held = old?.quantity ?? 0
  // 0.3 − 0.1 is slightly smaller than 0.2. Only absorb round-off at
  // the scale of this holding, never discard a fixed minimum quantity.
  const full = Math.abs(held - t.qty) <= 2 * Number.EPSILON * held
  if (!buy && t.qty > held && !full) throw Error('Quantità superiore alla posizione disponibile.')
  const qty = div ? held : buy ? held + t.qty : full ? 0 : held - t.qty
  const gross = t.price * t.qty,
    fx = s.currency === 'USD' ? t.fx : 1
  const cash = ((buy ? -1 : 1) * gross - t.fee) / fx
  const realized = buy ? 0 : div ? cash : ((t.price - s.cost) * t.qty - t.fee) / fx
  const row = {
    ...s,
    ...(!old && { opened: t.date }),
    quantity: qty,
    cost: buy ? (held * s.cost + gross + t.fee) / qty : s.cost,
  }
  const stocks = book.stocks.filter((x) => stockKey(x) !== t.symbol)
  if (qty > 0) stocks.push(row)
  const trades = [{ ...t, fx, name: s.name, currency: s.currency, cash, realized }, ...book.trades]
  return {
    ...reconcileResearch(book, stocks),
    trades,
    asOf: t.date,
    stocks: stocks.map((x) => ({ ...x, change: undefined, dayEUR: undefined })),
  }
}

export function stress(rows: Position[], sector: string, shock: number, dollar: number) {
  return rows.map((s) => {
    const equity = sector === 'Tutti' || sector === s.sector ? shock / 100 : 0
    const fx = s.currency === 'USD' ? dollar / 100 : 0
    return { ...s, impact: s.value * ((1 + equity) * (1 + fx) - 1) }
  })
}

// Price from an exit multiple discounted back to today, excluding distributions.
export function scenarios(a: Assumptions, price: number) {
  if (!(
    positive(a.eps) &&
    positive(price) &&
    positive(a.multiple) &&
    a.multiple <= 500 &&
    a.growth >= -90 &&
    a.growth <= 100 &&
    a.discount >= 0 &&
    a.discount <= 100 &&
    Number.isInteger(a.years) &&
    a.years >= 1 &&
    a.years <= 20
  ))
    return []
  return [-1, 0, 1].map((step, i) => {
    const growth = a.growth + 5 * step,
      multiple = a.multiple * (1 + 0.2 * step)
    const exit = a.eps * (1 + growth / 100) ** a.years * multiple
    const value = exit / (1 + a.discount / 100) ** a.years
    return {
      name: ['Prudente', 'Base', 'Espansivo'][i],
      growth,
      multiple,
      exit,
      value,
      gap: 100 * (value / price - 1),
    }
  })
}
