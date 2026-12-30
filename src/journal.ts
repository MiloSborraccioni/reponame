import type { Activity, ClosedLot, OpenLot } from './activity.ts'
import { stockKey, total, type Book, type Execution } from './book.ts'

export type JournalEntry = {
  date: string
  symbol: string
  name: string
  currency: Execution['currency']
  type: Execution['type'] | 'Apertura'
  qty?: number
  price?: number
  realized?: number
  cash?: number
  lot?: OpenLot | ClosedLot
  execution?: Execution
  overlap?: boolean
}

// An opening and an exit are observations from a lot, not two new executions.
// Don't feed this projection back into Book.trades, the NAV or the cash ledger.
export function lotEvents(activity: Activity) {
  const events: JournalEntry[] = []
  for (const lot of [...activity.open, ...activity.closed]) {
    const { symbol, name, currency, qty } = lot
    const info = { symbol, name, currency, qty, lot }
    events.push({ ...info, date: lot.opened, type: 'Acquisto', price: lot.cost })
    if ('closed' in lot)
      events.push({
        ...info,
        date: lot.closed,
        type: 'Vendita',
        price: lot.exit,
        realized: Math.round(lot.realized * 100) / 100,
      })
  }
  return events
}

export function journalEntries(book: Book) {
  const history = book.activity && !book.demo ? lotEvents(book.activity) : []
  // A single execution may close several lots. Quantity, rounded unit price
  // and reported profit are not reliable identifiers across the two sources.
  const key = (r: JournalEntry) => JSON.stringify([r.date, r.symbol, r.currency, r.type])
  const recorded = new Set(history.map(key))
  const entries = book.trades.map((execution): JournalEntry => ({
    ...execution,
    execution,
    overlap: recorded.has(key(execution)),
  }))
  entries.push(...history)
  // CSV can state the opening day without establishing any historical size or price.
  const openings = new Set(
    entries.filter((e) => e.type === 'Acquisto').map((e) => `${e.symbol}|${e.currency}|${e.date}`),
  )
  function addOpening(symbol: string, name: string, currency: string, date?: string) {
    const id = `${symbol}|${currency}|${date}`
    if (!date || openings.has(id)) return
    openings.add(id)
    entries.push({ symbol, name, currency, date, type: 'Apertura' })
  }
  for (const s of book.stocks) addOpening(stockKey(s), s.name, s.currency, s.opened)
  for (const t of book.trades) addOpening(t.symbol, t.name, t.currency, t.positionOpened)
  return entries.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (a.lot && b.lot ? Number(b.type === 'Vendita') - Number(a.type === 'Vendita') : 0),
  )
}

export type JournalFilters = {
  source: 'all' | 'photo' | 'manual'
  symbol: string
  kind: string
  query: string
  tactical: boolean
  year: string
}
export const allEntries: JournalFilters = {
  source: 'all',
  symbol: '',
  kind: '',
  query: '',
  tactical: false,
  year: '',
}

export function selectEntries(entries: JournalEntry[], filters: JournalFilters) {
  const { source, symbol, kind, query, tactical, year } = filters
  const needle = query.trim().toLocaleLowerCase('it')
  return entries.filter(
    (e) =>
      (!symbol || e.symbol === symbol) &&
      (!kind || e.type === kind) &&
      (!year || e.date.startsWith(year)) &&
      (!tactical || e.execution?.tactical) &&
      (source === 'all' || (source === 'photo' ? e.lot : e.execution)) &&
      (!needle ||
        [e.symbol, e.name, e.lot?.ticker, e.execution?.note]
          .join(' ')
          .toLocaleLowerCase('it')
          .includes(needle)),
  )
}

// Decide before applying free-text filters: hiding one side of a possible
// duplicate must not silently add the other side to the consolidated result.
export function saleValue(e: JournalEntry, manualOnly: boolean) {
  return e.type === 'Vendita' && (manualOnly || !e.overlap) ? e.realized : undefined
}
export function journalTotals(entries: JournalEntry[], manualOnly: boolean) {
  const sales = entries.flatMap((e) => saleValue(e, manualOnly) ?? [])
  const dividends = entries.flatMap((e) => (e.type === 'Dividendo' && e.cash != null ? e.cash : []))
  const cash = entries.flatMap((e) => e.cash ?? [])
  return {
    sales: sales.length ? total(sales) : null,
    result: sales.length || dividends.length ? total([...sales, ...dividends]) : null,
    dividends: dividends.length ? total(dividends) : null,
    cash: cash.length ? total(cash) : null,
    known: cash.length,
    gains: sales.filter((n) => n > 0).length,
    losses: sales.filter((n) => n < 0).length,
    even: sales.filter((n) => n === 0).length,
    excluded: manualOnly ? 0 : entries.filter((e) => e.overlap && e.type === 'Vendita').length,
  }
}

export function journalMonths(entries: JournalEntry[], manualOnly: boolean) {
  const months = new Map<string, JournalEntry[]>()
  for (const e of entries) {
    const month = e.date.slice(0, 7)
    if (!months.has(month)) months.set(month, [])
    months.get(month)!.push(e)
  }
  return [...months]
    .map(([month, rows]) => ({ month, count: rows.length, ...journalTotals(rows, manualOnly) }))
    .sort((a, b) => b.month.localeCompare(a.month))
}

export function exportJournal(entries: JournalEntry[], manualOnly: boolean) {
  return JSON.stringify(
    {
      totalsEUR: journalTotals(entries, manualOnly),
      entries: entries.map(({ execution, lot, overlap, ...e }) => ({
        ...e,
        source: execution ? 'Manuale' : lot ? 'Investing.com' : 'Portafoglio',
        possibleOverlap: !!overlap,
        includedSaleEUR: saleValue(e, manualOnly) ?? null,
        ...(lot && { lot }),
      })),
    },
    null,
    2,
  )
}
