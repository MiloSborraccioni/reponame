import Papa from 'papaparse'
import { calendarDate, fmt, stockKey, today, type Book } from './book.ts'
import { validIsin } from './isin.ts'
import { validAccounting, type Closing } from './accounting.ts'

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

export function bankSheet(text: string) {
  const { data, errors } = Papa.parse<string[]>(text.replace(/^\uFEFF/, '').trim(), {
    delimitersToGuess: [';', ',', '\t'],
    skipEmptyLines: 'greedy',
  })
  const columns = data.shift()?.map((s) => s.trim())
  if (
    errors.length ||
    !columns ||
    columns.length > 100 ||
    columns.some((s) => !s) ||
    !data.length ||
    data.length > 2000 ||
    data.some((row) => row.length !== columns.length)
  )
    throw Error('Controlla intestazioni, colonne, separatore e limite di 2.000 righe.')
  return { columns, data }
}
export function mappedStatement(
  sheet: ReturnType<typeof bankSheet>,
  kind: keyof typeof formats,
  mapping: number[],
  italian: boolean,
) {
  const keys = formats[kind].split(';')
  if (
    mapping.length !== keys.length ||
    new Set(mapping).size !== keys.length ||
    mapping.some((i) => !Number.isInteger(i) || !sheet.columns[i])
  )
    throw Error('Assegna una colonna diversa a ogni voce.')
  const rows = sheet.data.map((row) =>
    mapping.map((i, j) => {
      const raw = row[i].trim()
      if (j === 4) return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase()
      if (j === 1 || j === 2) return raw.toUpperCase()
      if (italian && (j === 3 || j === 5)) {
        if (!/^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/.test(raw))
          throw Error('Controlla migliaia e decimali italiani.')
        return raw.replaceAll('.', '')
      }
      return raw
    }),
  )
  return parseStatement(Papa.unparse([keys, ...rows], { delimiter: ';' }))
}

export const closingHeader =
  'data;titoli_eur;cassa_eur;cassa_usd;eurusd;flusso_eur;europa_tr;usa_tr;imposte_eur;effetto_cambio_eur'
export function importClosings(text: string, existing: Closing[]) {
  const { data, errors } = Papa.parse<string[]>(text.trim(), { delimiter: ';', skipEmptyLines: 'greedy' })
  if (errors.length || data.shift()?.join(';') !== closingHeader || !data.length)
    throw Error('Controlla intestazioni e dati delle chiusure.')
  const more = data.map((cells, i) => {
    if (cells.length !== 10) throw Error(`Colonne errate alla riga ${i + 2}.`)
    const [date, securities, cash, usd, fx, flow, europe, us, tax, currency] = cells.map((s) => s.trim())
    const opt = (s: string) => (s ? decimal(s) : undefined)
    return {
      date,
      securities: decimal(securities),
      cash: decimal(cash),
      cashUsd: decimal(usd),
      cashFx: opt(fx),
      flow: decimal(flow),
      europeTR: opt(europe),
      usTR: opt(us),
      taxes: opt(tax),
      fxImpact: opt(currency),
    }
  })
  if (!validAccounting({ closings: [...existing, ...more] }))
    throw Error(
      'Importazione annullata: verifica ordine e unicità delle date, saldi, flussi, indici e cambio USD.',
    )
  return more
}

// Keep reconciliation read-only and symmetric. No matching against
// historical lots by today's ISIN. Ambiguous executions stay unconfirmed.
export function reconcileStatement(book: Book, { positions, rows }: Statement) {
  if (book.demo) throw Error('Le posizioni e le operazioni demo non sono riconciliabili.')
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
  // Match the journal's displayed cents on both sides without rounding stored cash or quantities.
  const identity = (r: StatementRow) =>
    positions ? r.symbol : [r.date, r.symbol, r.kind, r.currency, r.quantity, fmt(r.cash!)].join('|')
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
  // A closed lot may help locate a sale, but has no verified EUR proceeds.
  // Keep hints outside identity/status, even with a single possible lot.
  const saleKey = (date: string, symbol: string, currency: string, qty: number) =>
    [date, symbol, currency, qty].join('|')
  const photoSales = new Map<string, number>()
  if (!positions)
    for (const lot of book.activity?.closed ?? []) {
      const key = saleKey(lot.closed, lot.symbol, lot.currency, lot.qty)
      photoSales.set(key, (photoSales.get(key) ?? 0) + 1)
    }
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
    const row = a[0] ?? b[0]
    const possibleLots =
      row.kind === 'Vendita'
        ? (photoSales.get(saleKey(row.date, row.symbol, row.currency, row.quantity)) ?? 0)
        : 0
    return { key, bank: a, local: b, status, possibleLots }
  })
}
