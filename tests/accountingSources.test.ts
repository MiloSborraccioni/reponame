import assert from 'node:assert/strict'
import test from 'node:test'
import { accountingJournal, compareHoldings, compareSecurities, performanceOf } from '../src/accounting.ts'
import { formats, parseStatement, reconcileStatement } from '../src/accountingCsv.ts'
import { closedSummary } from '../src/activity.ts'
import { execute, makeBook, type Book, type Stock } from '../src/book.ts'

const stock: Stock = {
  symbol: 'AAA',
  exchange: 'MIL',
  currency: 'EUR',
  name: 'Alfa',
  sector: 'Test',
  cost: 10,
  price: 12,
  quantity: 5,
  opened: '2024-01-02',
}
const lot = {
  symbol: 'MIL:AAA',
  ticker: stock.symbol,
  name: stock.name,
  currency: stock.currency,
  qty: stock.quantity,
  cost: stock.cost,
  price: stock.price,
  opened: stock.opened!,
}
const closed = {
  ...lot,
  opened: '2023-01-02',
  closed: '2023-12-31',
  exit: 11,
  realized: 4.27,
  returnPct: 8.54,
}
const book: Book = {
  ...makeBook([stock], 1, '2024-01-02', '2024-01-02'),
  activity: {
    open: [{ ...lot, dayEUR: 1, change: 1.69 }],
    closed: [closed, { ...closed, closed: '2024-01-01', exit: 9.9, realized: -0.76, returnPct: -1.52 }],
  },
}
const first = { date: '2023-12-31', securities: 59, cash: 3, flow: 0 }
const last = { ...first, date: '2024-01-02', securities: 60 }
const trade = {
  type: 'Vendita' as const,
  date: '2024-01-03',
  symbol: lot.symbol,
  qty: 1,
  price: 15,
  fee: 1,
  fx: 1,
  tactical: false,
  note: '',
}

test('photo-only books reproduce the journal, not price-derived gains, fees, cash or closings', () => {
  const before = structuredClone(book)
  const journal = accountingJournal(book)!
  assert.deepEqual(journal.photos, closedSummary(book.activity!.closed))
  assert.equal(journal.photos?.net, 3.51)
  assert.equal(journal.photoGroups.length, 1)
  assert.equal(journal.photoGroups[0].count, 2)
  assert.equal(journal.photoGroups[0].net, journal.photos?.net)
  assert.equal(journal.totals, null)
  assert.equal(accountingJournal(book, '2024-01')!.photos?.net, -0.76)
  assert.equal(accountingJournal(book, '2024-02')!.photos, null)
  assert.equal(compareSecurities(book)[0].status, 'Solo rilevazione')
  assert.deepEqual(book, before)
})

test('calendar filters retain events on and outside NAV endpoints without adding photo results to sales', () => {
  const next = execute({ ...book, accounting: { closings: [first, last] } }, trade)
  const before = structuredClone(next)
  assert.equal(performanceOf(next.accounting!, '2024-01')!.last.date, last.date)
  assert.equal(accountingJournal(next)!.lots.length, 2)
  const month = accountingJournal(next, '2024-01')!
  assert.deepEqual(month.totals, { sales: 4, fees: 1, cash: 14, dividends: 0 })
  assert.equal(month.photos?.net, -0.76)
  assert.equal(accountingJournal(next, '2023')!.totals, null)
  assert.deepEqual(compareHoldings(next)[0].differences, ['Quantità'])
  assert.deepEqual(next, before)
})

test('open comparisons are symmetric, exact on listing, and report unknown or changed attributes', () => {
  assert.deepEqual(compareHoldings(book)[0].differences, [])
  assert.deepEqual(compareHoldings({ ...book, activity: undefined }), [])
  const changed = { ...stock, name: 'Beta', currency: 'USD' as const, cost: 12, opened: undefined }
  assert.deepEqual(compareHoldings({ ...book, stocks: [changed] })[0].differences, [
    'Nome',
    'Valuta',
    'Carico',
    'Apertura assente',
  ])
  const rows = compareHoldings({ ...book, stocks: [{ ...stock, exchange: 'OTHER' }] })
  assert.deepEqual(
    rows.map((row) => row.differences),
    [['Solo in foto'], ['Solo in portafoglio']],
  )
})

test('reconciliation compares only same-date securities at cents, never total NAV, and flags duplicates', () => {
  const ledger = {
    ...book,
    accounting: { closings: [first, last] },
    snapshots: [
      { date: first.date, value: 59.004 },
      { date: last.date, value: 63 },
      { date: '2024-02-01', value: 0 },
      { date: '2024-02-01', value: 0 },
    ],
  }
  assert.deepEqual(
    compareSecurities(ledger).map((row) => row.status),
    ['Rilevazioni multiple', 'Valori diversi', 'Titoli allineati'],
  )
  assert.equal(compareSecurities(ledger)[0].value, undefined)
  assert.equal(compareSecurities(ledger, '2024-01').length, 1)
  assert.equal(compareSecurities({ ...ledger, snapshots: [] })[0].status, 'Solo chiusura')
})

const csv = parseStatement(`${formats.movimenti}\n${closed.closed};MIL:AAA;EUR;5;Vendita;4,27`)
test('photo hints never match a bank net, even when it happens to equal reported P/L', () => {
  const [row] = reconcileStatement(book, csv)
  assert.equal(row.status, 'Solo CSV')
  assert.equal(row.possibleLots, 1)
  assert.deepEqual(row.local, [])
  const other = { ...csv.rows[0], symbol: 'OTHER:AAA' }
  assert.equal(reconcileStatement(book, { ...csv, rows: [other] })[0].possibleLots, 0)
  const repeated = { ...book, activity: { ...book.activity!, closed: [closed, { ...closed, cost: 9 }] } }
  assert.equal(reconcileStatement(repeated, csv)[0].possibleLots, 2)
  const manual = execute(book, trade)
  const overlap = {
    ...manual,
    activity: { ...book.activity!, closed: [{ ...closed, closed: trade.date, qty: 1 }] },
  }
  const statement = parseStatement(`${formats.movimenti}\n${trade.date};MIL:AAA;EUR;1;Vendita;14`)
  assert.equal(reconcileStatement(overlap, statement)[0].status, 'Coincide')
  assert.equal(reconcileStatement(overlap, statement)[0].possibleLots, 1)
})

test('demo data cannot enter the journal summary, internal comparisons or bank reconciliation', () => {
  const demo = { ...execute(book, trade), demo: true, accounting: { closings: [first, last] } }
  assert.equal(accountingJournal(demo), null)
  assert.deepEqual(compareHoldings(demo), [])
  assert.deepEqual(compareSecurities(demo), [])
  assert.throws(() => reconcileStatement(demo, csv), /demo/)
})
