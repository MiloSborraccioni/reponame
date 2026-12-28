import assert from 'node:assert/strict'
import test from 'node:test'
import { execute, makeBook } from '../src/book.ts'
import { performanceOf, validAccounting, ledgerTotals } from '../src/accounting.ts'
import { formats, parseStatement, reconcileStatement } from '../src/accountingCsv.ts'

const start = { date: '2022-12-31', securities: 90, cash: 10, flow: 0, index: 200 }
const jan = { date: '2023-01-31', securities: 100, cash: 60, flow: 50, taxes: 2, fxImpact: -1 }
const end = { date: '2023-12-31', securities: 116, cash: 40, flow: -20, index: 240, taxes: 0, fxImpact: 3 }
const data = { closings: [start, jan, end] }
const close = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 1e-8, `${a} != ${b}`)

test('EOD funding is not profit and the indexed benchmark uses the same endpoints', () => {
  const p = performanceOf(data, '2023')!
  close(p.twr, 21)
  close(p.benchmark, 20)
  close(p.profit, 26)
  close(p.netFlows, 30)
  close(p.taxes, 2)
  close(p.fxImpact, 2)
  close(100 * (1 + p.xirr! / 100) + 50 * (1 + p.xirr! / 100) ** (334 / 365), 176)
  assert.deepEqual(performanceOf(data), p)
  const first = performanceOf(data, '2023-01')!
  close(first.twr, 10)
  assert.equal(first.benchmark, null)
  assert.equal(performanceOf(data, '2023-02'), null)
  assert.equal(performanceOf(data, '2023-12'), null)
})

test('invalid, incomplete or ambiguous history never manufactures returns', () => {
  for (const row of [
    start,
    { ...jan, date: '2023-02-29' },
    { ...jan, flow: 160 },
    { ...jan, index: 0 },
    { ...jan, fxImpact: Infinity },
    { ...jan, cash: null },
  ]) {
    assert.equal(validAccounting({ closings: [start, row] }), false)
  }
  assert.equal(performanceOf({ closings: [start] }), null)
  const p = performanceOf({
    closings: [start, { ...jan, flow: -10 }, { ...jan, date: '2023-05-01', taxes: undefined }, end],
  })!
  assert.equal(p.xirr, null)
  assert.equal(p.taxes, null)
  close(performanceOf({ closings: [start, { ...end, flow: 0 }] })!.xirr, 56)
})

const book = makeBook(
  [
    {
      name: 'Apple',
      symbol: 'AAPL',
      exchange: 'NASDAQ',
      sector: 'Tech',
      currency: 'USD',
      cost: 90,
      price: 100,
      quantity: 10,
      isin: 'US0378331005',
    },
  ],
  1.2,
  start.date,
  start.date,
)
const traded = execute(book, {
  symbol: 'NASDAQ:AAPL',
  type: 'Vendita',
  date: end.date,
  price: 100,
  qty: 2,
  fee: 2,
  fx: 1.25,
  note: '',
  tactical: true,
})
const positions = formats.posizioni + '\n31/12/2022;US0378331005;USD;10'
const line = '31/12/2023;NASDAQ:AAPL;USD;2;Vendita;158,40'

test('reconciliation checks ISIN, currency, date and quantity without changing the ledger', () => {
  const before = structuredClone(book)
  const match = (text: string) => reconcileStatement(book, parseStatement(text))[0].status
  assert.equal(match(positions), 'Coincide')
  assert.equal(match(positions.replace('USD', 'EUR')), 'Valuta diversa')
  assert.equal(match(positions.replace(';10', ';11')), 'Quantità diversa')
  assert.equal(match(positions.replace('2022', '2021')), 'Date non allineate')
  assert.deepEqual(book, before)
})

test('fees, execution currency, repeated movements and mismatches', () => {
  assert.deepEqual(ledgerTotals(traded.trades), { sales: 14.4, dividends: 0, fees: 1.6, cash: 158.4 })
  const compare = (s: string) =>
    reconcileStatement(traded, parseStatement(formats.movimenti + '\n' + s)).map((r) => r.status)
  assert.deepEqual(compare(line), ['Coincide'])
  assert.deepEqual(compare(line + '\n' + line), ['Duplicati da verificare'])
  assert.deepEqual(compare(line.replace(',40', ',41')), ['Solo CSV', 'Solo Meridian'])
})

test('reject malformed files, duplicate holdings, formulas, and unrecognized numbers', () => {
  for (const text of [
    positions + '\n31/12/2022;US0378331005;USD;10',
    positions.replace('US0378331005', '=A2'),
    positions + ';extra',
    positions.replace(';10', ';1.000,00'),
    formats.movimenti + '\n' + line.replace('Vendita', 'Acquisto'),
  ]) {
    assert.throws(() => parseStatement(text))
  }
})
