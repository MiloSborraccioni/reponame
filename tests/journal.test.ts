import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, execute, makeBook, type Book, type Stock, type Trade } from '../src/book.ts'
import {
  allEntries,
  exportJournal,
  journalEntries,
  journalMonths,
  journalTotals,
  selectEntries,
} from '../src/journal.ts'
import { journalFrames } from '../src/replay.ts'
import { readArchive } from '../src/opening.ts'

const stock = {
  name: 'Alfa',
  symbol: 'AAA',
  exchange: 'MIL',
  currency: 'EUR',
  sector: 'Test',
  cost: 10,
  quantity: 5,
  price: 12,
  opened: '2024-01-02',
} satisfies Stock
const lot = { ...stock, symbol: 'MIL:AAA', ticker: 'AAA', qty: 5 }
const closed = {
  ...lot,
  opened: '2022-01-12',
  closed: '2023-12-28',
  exit: 11,
  realized: 4.27,
  returnPct: 8.54,
}
const book: Book = {
  ...makeBook([stock], 1.2, '2024-01-02'),
  activity: { open: [{ ...lot, dayEUR: 1, change: 1.69 }], closed: [closed] },
}
const sale: Trade = {
  symbol: 'MIL:AAA',
  type: 'Vendita',
  price: 14,
  qty: 2,
  fee: 1,
  date: '2024-02-01',
  fx: 1.2,
  tactical: true,
  note: 'Riduzione',
}

test('dal primo lotto alla vendita parziale: risultato della fonte, flusso solo noto, nessuna riscrittura', () => {
  const sold = execute(book, sale)
  const paid = execute(sold, {
    ...sale,
    date: '2024-03-01',
    qty: 3,
    type: 'Dividendo',
    price: 1,
    tactical: false,
  })
  const copy = structuredClone(paid)
  const entries = journalEntries(paid)
  assert.deepEqual(
    entries.map((e) => e.date),
    ['2024-03-01', '2024-02-01', '2024-01-02', '2023-12-28', '2022-01-12'],
  )
  assert.equal(entries.at(-1)?.price, 10)
  assert.equal(entries.at(-2)?.price, 11)
  assert.equal(entries.at(-2)?.cash, undefined)
  const totals = journalTotals(entries, false)
  assert.equal(totals.sales, 11.27)
  assert.equal(totals.cash, 29)
  assert.equal(totals.result, 13.27)
  assert.equal(totals.dividends, 2)
  assert.equal(totals.known, 2)
  const frames = journalFrames(entries, false)
  assert.equal(frames[2].recorded, 0)
  assert.equal(frames.at(-1)?.result, totals.result)
  assert.equal(frames.at(-1)?.balance, totals.cash)
  assert.equal(frames.at(-1)?.realized, totals.sales)
  assert.deepEqual(
    journalMonths(entries, false).map((m) => [m.month, m.cash, m.result]),
    [
      ['2024-03', 2, 2],
      ['2024-02', 27, 7],
      ['2024-01', null, null],
      ['2023-12', null, 4.27],
      ['2022-01', null, null],
    ],
  )
  assert.equal(analyze(paid).rows[0].quantity, 3)
  assert.deepEqual(paid, copy)
})

test('tutte le fonti restano consultabili per anno, nota, titolo e tattica; nessun flusso desunto', () => {
  const entries = journalEntries(execute(book, sale))
  const photos = selectEntries(entries, { ...allEntries, source: 'photo', year: '2023', query: 'alFa' })
  const data = JSON.parse(exportJournal(photos, false))
  assert.equal(data.totalsEUR.cash, null)
  assert.equal(data.entries.length, 1)
  assert.equal(data.entries[0].source, 'Investing.com')
  assert.equal(data.entries[0].includedSaleEUR, 4.27)
  const tactical = selectEntries(entries, {
    ...allEntries,
    tactical: true,
    query: 'riduz',
    symbol: sale.symbol,
    kind: 'Vendita',
  })
  assert.equal(tactical.length, 1)
  assert.equal(JSON.parse(exportJournal(tactical, true)).entries[0].fee, 1)
  assert.equal(selectEntries(entries, { ...allEntries, source: 'manual', year: '2023' }).length, 0)
})

test('lotti frazionati e vendita coincidente: non raddoppia il risultato e non esclude un altro listino', () => {
  const split = { ...closed, opened: '2022-02-02', qty: 1, realized: -1 }
  const sold = execute(book, sale)
  const trade = { ...sold.trades[0], date: closed.closed }
  const other = { ...trade, symbol: 'XETR:AAA', tactical: false }
  const entries = journalEntries({
    ...sold,
    trades: [trade, other],
    activity: { open: [], closed: [closed, split] },
  })
  const sales = selectEntries(entries, { ...allEntries, kind: 'Vendita' })
  const result = journalTotals(sales, false)
  assert.equal(sales.length, 4)
  assert.equal(result.excluded, 1)
  assert.equal(result.cash, 54)
  assert.equal(result.sales, 10.27)
  assert.equal(journalMonths(sales, false)[0].sales, result.sales)
  assert.equal(journalFrames(sales, false)[0].realized, result.sales)
  const manual = selectEntries(entries, { ...allEntries, source: 'manual' })
  assert.equal(journalTotals(manual, true).sales, 14)
  assert.equal(
    JSON.parse(exportJournal(sales, false)).entries.filter(
      (e: { possibleOverlap: boolean }) => e.possibleOverlap,
    ).length,
    1,
  )
})

test('vendita totale e riacquisto conservano due cicli anche dopo il salvataggio, senza replicare il lotto', () => {
  const sold = execute(book, { ...sale, qty: 5 })
  assert.equal(sold.stocks.length, 0)
  const reopened = execute(sold, { ...sale, date: '2024-04-03', type: 'Acquisto' }, stock)
  const saved = readArchive(JSON.stringify(reopened))
  assert.equal(saved.stocks[0].opened, '2024-04-03')
  assert.equal(journalEntries(saved).length, 5)
  const csv = execute({ ...book, activity: undefined }, { ...sale, qty: 5 })
  const opening = journalEntries(readArchive(JSON.stringify(csv))).at(-1)!
  assert.equal(opening.type, 'Apertura')
  assert.equal(opening.date, stock.opened)
  assert.equal(opening.price, undefined)
  assert.equal(opening.qty, undefined)
  assert.equal(opening.cash, undefined)
})

test('eseguiti USD e giornate con più registrazioni: nessuna seconda conversione e nessuna foto in demo', () => {
  const usd = { ...stock, currency: 'USD' as const }
  const sold = execute(makeBook([usd], 1.2, '2024-01-02'), sale)
  const soldAgain = execute(sold, { ...sale, price: 11, fee: 2 })
  const entries = journalEntries(soldAgain)
  assert.equal(entries[0].price, 11)
  const frames = journalFrames(entries, false)
  assert.equal(frames.at(-1)?.events.length, 2)
  assert.equal(frames.at(-1)?.realized, sold.trades[0].realized)
  assert.equal(frames.at(-1)?.realized.toFixed(2), '5.83')
  assert.equal(journalTotals(entries, false).even, 1)
  assert.ok(journalEntries({ ...book, demo: true }).every((e) => !e.lot))
})
