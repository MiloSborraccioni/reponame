import Papa from 'papaparse'
import { calendarDate, stockKey, today, type Book } from './book.ts'
import { validIsin } from './isin.ts'

export const formats = {
  posizioni: 'data;titolo;valuta;quantita',
  movimenti: 'data;titolo;valuta;quantita;tipo;netto_eur',
}

export function decimal(text: string) {
  const value = text.trim()
  if (!/^[+-]?\d{1,13}([.,]\d{1,10})?$/.test(value)) return NaN
  const n = Number(value.replace(',', '.'))
  return Math.abs(n) <= 1e12 ? n : NaN
}

type StatementRow = {
  date: string
  symbol: string
  currency: string
  quantity: number
  kind: string
  cash?: number
}

export function parseStatement(text: string) {
  if (!text || text.length > 2_000_000) throw Error('File vuoto o oltre 2 MB.')
  const source = text.replace(/^\uFEFF/, '').trim()
  const { data, errors } = Papa.parse<string[]>(source, { delimiter: ';', skipEmptyLines: 'greedy' })
  const header = data.shift()?.map((s) => s.trim().toLowerCase())
  const positions = header?.length === 4 && header.join(';') === formats.posizioni
  if (
    errors.length ||
    !header ||
    !data.length ||
    data.length > 2000 ||
    (!positions && (header.length !== 6 || header.join(';') !== formats.movimenti))
  )
    throw Error('Verifica formato, intestazioni e limite di 2.000 righe.')
  const seen = new Set<string>()
  const now = today()
  const rows = data.map((line, i): StatementRow => {
    const [day, symbol, currency, qty, kind = '', net] = line.map((s) => s.trim())
    const date = day.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$2-$1')
    const quantity = decimal(qty ?? '')
    const cash = positions ? undefined : decimal(net ?? '')
    const code = /^[A-Z0-9][A-Z0-9.-]{0,15}:[A-Z0-9][A-Z0-9.-]{0,15}$/
    if (
      line.length !== header.length ||
      !calendarDate(date) ||
      date > now ||
      !['EUR', 'USD'].includes(currency) ||
      !(quantity > 0) ||
      !(code.test(symbol) || (positions && validIsin(symbol))) ||
      (!positions &&
        (!['Acquisto', 'Vendita', 'Dividendo'].includes(kind) ||
          !Number.isFinite(cash) ||
          (kind === 'Acquisto' ? cash! >= 0 : cash! <= 0)))
    )
      throw Error(`Riga ${i + 2}: controlla data, codice, valuta, quantità e segno dell’importo.`)
    if (positions && seen.has(symbol)) throw Error(`Riga ${i + 2}: posizione duplicata.`)
    seen.add(symbol)
    return { date, symbol, currency, quantity, kind, cash }
  })
  if (positions && rows.some((r) => r.date !== rows[0].date))
    throw Error('Le posizioni devono riferirsi alla stessa data.')
  return { positions, rows }
}

export type Statement = ReturnType<typeof parseStatement>

// Keep reconciliation read-only and symmetric. No matching against
// historical lots by today's ISIN. Ambiguous executions stay unconfirmed.
export function reconcileStatement(book: Book, { positions, rows }: Statement) {
  const dates = rows.map((r) => r.date).sort()
  const from = dates[0],
    to = dates.at(-1)!
  const ledger: StatementRow[] = positions
    ? book.stocks.map((s) => ({
        symbol: stockKey(s),
        quantity: s.quantity,
        date: book.asOf,
        currency: s.currency,
        kind: '',
      }))
    : book.trades
        .filter((t) => t.date >= from && t.date <= to)
        .map((t) => ({
          date: t.date,
          symbol: t.symbol,
          currency: t.currency,
          quantity: t.qty,
          kind: t.type,
          cash: t.cash,
        }))
  const identity = (r: StatementRow) =>
    positions ? r.symbol : [r.date, r.symbol, r.kind, r.currency, r.quantity, r.cash!.toFixed(2)].join('|')
  const normalized = rows.map((row) => {
    if (!positions || row.symbol.includes(':')) return row
    const candidates = book.stocks.filter((s) => s.isin === row.symbol)
    if (candidates.length > 1) throw Error('ISIN su più listini: usa BORSA:SIMBOLO.')
    return candidates.length ? { ...row, symbol: stockKey(candidates[0]) } : row
  })
  const group = (rows: StatementRow[]) => {
    const result = new Map<string, StatementRow[]>()
    for (const row of rows) {
      const key = identity(row)
      if (!result.has(key)) result.set(key, [])
      result.get(key)!.push(row)
    }
    return result
  }
  const bank = group(normalized),
    local = group(ledger)
  return [...new Set([...bank.keys(), ...local.keys()])].map((key) => {
    const a = bank.get(key) ?? [],
      b = local.get(key) ?? []
    if (positions && a.length > 1) throw Error('Più righe indicano la stessa posizione.')
    const status =
      a.length > 1 || b.length > 1
        ? 'Duplicati da verificare'
        : !a.length
          ? 'Solo Meridian'
          : !b.length
            ? 'Solo CSV'
            : a[0].date !== b[0].date
              ? 'Date non allineate'
              : a[0].currency !== b[0].currency
                ? 'Valuta diversa'
                : a[0].quantity !== b[0].quantity
                  ? 'Quantità diversa'
                  : 'Coincide'
    return { key, bank: a, local: b, status }
  })
}
