import assert from 'node:assert/strict'
import test from 'node:test'
import { execute, makeBook } from '../src/book.ts'
import {
  performanceOf,
  validAccounting,
  ledgerTotals,
  dividendPlan,
  realizedGroups,
  liquidity,
  nav,
  usLevelEUR,
} from '../src/accounting.ts'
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

test('regional total returns use synchronized closes and compare TWR only after USD conversion', () => {
  const first = { ...start, europeTR: 500, usTR: 1000, cashUsd: 0, cashFx: 1 }
  const last = { ...end, europeTR: 550, usTR: 1100, cashUsd: 0, cashFx: 1.25 }
  const series = { closings: [first, jan, last] }
  const p = performanceOf(series, '2023')!
  close(p.twr, 21)
  close(p.benchmark, 20)
  close(p.europe, 10)
  close(p.europeExcess, 11)
  close(p.usDollar, 10)
  close(usLevelEUR(last), 880)
  close(p.usEuro, -12)
  close(p.usExcess, 33)
  assert.equal(p.profit, performanceOf(data)!.profit)
  // Neither the nearest known point nor the old custom index is a regional quote.
  const partial = performanceOf(series, '2023-01')!
  assert.equal(partial.europe, null)
  assert.equal(partial.usDollar, null)
  assert.equal(partial.usEuro, null)
  assert.equal(partial.usExcess, null)
  const legacy = performanceOf(data)!
  assert.equal(legacy.europe, null)
  assert.equal(legacy.usEuro, null)
})

test('US benchmark requires a valid closing FX even without dollar cash', () => {
  for (const fields of [
    { usTR: 100 },
    { usTR: 100, cashFx: 0 },
    { usTR: 100, cashFx: Infinity },
    { usTR: -1, cashFx: 1 },
    { europeTR: 0 },
    { europeTR: NaN },
  ]) {
    assert.ok(!validAccounting({ closings: [{ ...start, cashUsd: 0, ...fields }] }))
  }
  assert.equal(usLevelEUR({ usTR: 100 }), null)
  const p = performanceOf({
    closings: [
      { ...start, usTR: 100, cashFx: 1.25, cashUsd: 125 },
      { ...end, usTR: 100, cashFx: 1, cashUsd: 125 },
    ],
  })!
  close(p.usDollar, 0)
  close(p.usEuro, 25)
  close(liquidity(p.first), 110)
  close(liquidity(p.last), 165)
  assert.equal(p.europeExcess, null)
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

test('USD liquidity uses each closing rate, without guessing a missing rate or changing legacy NAV', () => {
  const first = { ...start, cashUsd: 125, cashFx: 1.25 }
  const last = { ...first, date: end.date, cashFx: 1 }
  assert.equal(nav(start), 100)
  assert.equal(liquidity(first), 110)
  assert.equal(nav(first), 200)
  close(performanceOf({ closings: [first, last] })!.twr, 12.5)
  assert.ok(validAccounting({ closings: [{ ...start, cashUsd: 0 }] }))
  for (const extras of [
    { cashUsd: 100 },
    { cashFx: 1.25 },
    { cashUsd: 5, cashFx: 0 },
    { cashUsd: null },
    { cashUsd: Infinity, cashFx: 1 },
  ]) {
    assert.ok(!validAccounting({ closings: [{ ...start, ...extras }] }))
  }
})

test('manual dividend plans never create income, consume a payment, or affect performance', () => {
  const forecast = {
    date: end.date,
    name: 'Apple',
    symbol: 'NASDAQ:AAPL',
    currency: 'USD' as const,
    netEUR: 15,
  }
  const planned = { ...data, forecasts: [forecast] }
  assert.ok(validAccounting(planned))
  assert.deepEqual(performanceOf(planned), performanceOf(data))
  const paid = execute(traded, { ...traded.trades[0], type: 'Dividendo', price: 5, fee: 1 })
  const result = dividendPlan(planned, paid.trades, '2023')
  assert.equal(result.expected, 15)
  assert.equal(result.paid, 7.2)
  assert.equal(result.entries.length, 2)
  assert.equal(dividendPlan(planned, traded.trades, '2023').paid, null)
  assert.equal(dividendPlan(planned, paid.trades, '2024').expected, null)
  for (const forecasts of [
    [forecast, forecast],
    [{ ...forecast, netEUR: -1 }],
    [{ ...forecast, date: '2025-02-29' }],
    [{ ...forecast, symbol: '=formula' }],
    [null],
  ]) {
    assert.ok(!validAccounting({ ...data, forecasts }))
  }
})

test('sale attribution preserves net amounts, losses, strategy and unclassified trades', () => {
  const sale = traded.trades[0]
  const second = { ...sale, symbol: 'NASDAQ:MSFT', name: 'Microsoft', tactical: false, realized: -2 }
  const stocks = [...book.stocks, { ...book.stocks[0], name: second.name, symbol: 'MSFT' }]
  const sales = [sale, second, { ...sale, tactical: undefined, realized: 1 }]
  assert.equal(realizedGroups(stocks, sales, false).length, 2)
  const [group] = realizedGroups(stocks, sales, true)
  assert.equal(group.sector, 'Tech')
  assert.equal(group.strategic, -2)
  assert.equal(group.tactical, 14.4)
  assert.equal(group.other, 1)
  assert.equal(group.net, 13.4)
})

test('unmatched, ambiguous, closed and reopened listings keep their P/L without guessing a sector', () => {
  const stock = book.stocks[0]
  for (const stocks of [
    [],
    [stock, stock],
    [{ ...stock, exchange: 'OTHER' }],
    [{ ...stock, name: 'Not Apple' }],
    [{ ...stock, opened: end.date }],
    [{ ...stock, opened: '2024-01-01' }],
    [{ ...stock, currency: 'EUR' as const }],
  ]) {
    const [unknown] = realizedGroups(stocks, traded.trades, true)
    assert.equal(unknown.sector, undefined)
    assert.equal(unknown.net, 14.4)
  }
})
