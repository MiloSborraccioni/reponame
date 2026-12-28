import assert from 'node:assert/strict'
import test from 'node:test'
import {
  analyze,
  dateLabel,
  eur,
  execute,
  makeBook,
  readCSV,
  scenarios,
  stress,
  total,
  updated,
  type Book,
  type Stock,
  type Trade,
} from '../src/book.ts'
import { formats, parseStatement, reconcileStatement } from '../src/accountingCsv.ts'
import { portfolioBrief } from '../src/brief.ts'
import { committeeEvidence } from '../src/committee.ts'
import { feedMapping, markedBook } from '../src/market.ts'
import { scenario } from '../src/scenario.ts'
import { stressImpact } from '../src/stressGrid.ts'

const date = '2025-03-04'
const previous = '2025-03-03'
const stock: Stock = {
  symbol: 'A',
  name: 'Alpha',
  exchange: 'MI',
  sector: 'X',
  currency: 'EUR',
  quantity: 1,
  cost: 10,
  price: 10.01,
}
const sale: Trade = {
  type: 'Vendita',
  symbol: 'MI:A',
  qty: 1,
  price: 10.01,
  fee: 0,
  fx: 1,
  note: '',
  tactical: false,
  date,
}
const start = makeBook([stock], 1, date, date)

test('CSV posizioni: intestazioni ambigue bloccate, colonne extra distinte ammesse', () => {
  const header = 'symbol;name;exchange;sector;currency;quantity;cost;price;dayEUR'
  const row = 'A;Alpha;MI;X;EUR;1;10;10,01;-0,25'
  for (const field of ['price', '"quantity"', ' cost ', 'DAYEUR']) {
    assert.throws(() => readCSV(`${header};${field}\n${row};99`), /intestazioni duplicate/i)
  }
  const [parsed] = readCSV(`${header};price_1\n${row};99`)
  assert.equal(parsed.price, 10.01)
  assert.equal(parsed.dayEUR, -0.25)
})

test('CSV: la nuova quantità limita solo la stima della seduta interessata, non i dati riportati', () => {
  const before = makeBook([{ ...stock, quantity: 10, cost: 100, price: 100 }], 1, previous, previous)
  const rows = readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price;dayEUR;change
A;Alpha;MI;X;EUR;100;109;110;100;10`)
  const next = updated(before, rows, 1, date, date)
  assert.equal(analyze(next).day, 100)
  assert.equal(next.stocks[0].change, 10)
  assert.deepEqual(next.trades, [])
  function mark(book: Book, day = date) {
    const timestamp = Date.parse(`${day}T14:00Z`)
    const quotes = [{ code: 'A.MI', previous: 100, price: 110, timestamp }]
    return markedBook(book, feedMapping(book), quotes, timestamp)!
  }
  const marked = mark(next)
  assert.equal(marked.traded, true)
  assert.equal(analyze(marked).day, null)
  assert.ok(Math.abs(marked.stocks[0].change! - 10) < 1e-10)
  assert.equal(analyze(mark(updated(next, rows, 1, date, date))).day, null)
  assert.equal(analyze(mark(next, '2025-03-05')).day, 1000)
  assert.equal(analyze(mark(updated(before, before.stocks, 1, date, date))).day, 100)
  const two = makeBook([stock, { ...stock, symbol: 'B' }], 1, previous, previous)
  assert.equal(analyze(mark(updated(two, [stock], 1, date, date))).day, null)
})

test('chiusure frazionarie esatte, comprese quantità in notazione scientifica', () => {
  for (const [first, last] of [
    [0.93, 0.07],
    [0.99, 0.01],
    [0.99999999, 1e-8],
  ]) {
    const partial = execute(start, { ...sale, qty: first })
    assert.equal(partial.stocks[0].quantity, last)
    assert.deepEqual(execute(partial, { ...sale, qty: last }).stocks, [])
    assert.throws(() => execute(partial, { ...sale, qty: last + 1e-11 }), /Quantità superiore/)
  }
  const small = execute(start, { ...sale, qty: 0.99999999999 })
  assert.equal(small.stocks[0].quantity, 1e-11)
  assert.equal(execute(small, { ...sale, qty: 0.99999999999, type: 'Acquisto' }).stocks[0].quantity, 1)
})

test('il pareggio non diventa una stima inferiore al prezzo nel briefing', () => {
  const model = { eps: 3, multiple: 20, growth: 10, discount: 10, years: 1, date, source: 'Test' }
  const book = { ...start, stocks: [{ ...stock, price: 60 }], models: { 'MI:A': model } }
  const brief = portfolioBrief(book, analyze(book), () => '')
  assert.equal(brief.belowPrice, 0)
  assert.equal(committeeEvidence(book, brief).fragile, 100)
  assert.equal(scenarios(model, 60)[1].value, 60)
  assert.equal(scenarios({ ...model, eps: 0.29, multiple: 100 }, 29)[1].gap, 0)
  assert.ok(scenarios(model, 60.000000001)[1].gap < 0)
})

test('la rilevazione non può precedere una posizione aperta; la foto senza data rimane valida', () => {
  const rows = [{ ...stock, opened: date }]
  const undated = makeBook(rows, 1, previous)
  assert.deepEqual(undated.snapshots, [])
  assert.throws(() => makeBook(rows, 1, previous, previous), /apertura/)
  assert.throws(() => updated(undated, [stock], 1, previous, previous), /apertura/)
  assert.deepEqual(updated(undated, rows, 1, date, date).snapshots, [{ date, value: 10.01 }])
})

test('i mezzi centesimi restano nel registro fino alla formattazione, anche con cambio e costi', () => {
  const half = execute(start, { ...sale, qty: 0.5 }).trades[0]
  assert.equal(half.cash, 5.005)
  assert.equal(half.realized, 0.005)
  assert.equal(eur(half.realized), '0,01 €')
  const usd = makeBook([{ ...stock, currency: 'USD' }], 1.1, date)
  const net = execute(usd, { ...sale, qty: 0.5, price: 10.031, fee: 0.01, fx: 1.1 }).trades[0]
  assert.equal(net.realized, 0.005)
})

test('riconciliazione: il centesimo coincide col Diario per incassi e addebiti, senza arrotondare il registro', () => {
  for (const type of ['Vendita', 'Acquisto'] as const) {
    const sign = type === 'Vendita' ? '' : '-'
    const book = execute(start, { ...sale, type, qty: 0.5 })
    const compare = (cash: string) =>
      reconcileStatement(
        book,
        parseStatement(`${formats.movimenti}\n${date};MI:A;EUR;0,5;${type};${sign}${cash}`),
      ).map((r) => r.status)
    assert.equal(eur(book.trades[0].cash), `${sign}5,01 €`)
    assert.deepEqual(compare('5,01'), ['Coincide'])
    assert.deepEqual(compare('5,005'), ['Coincide'])
    assert.deepEqual(compare('5,0049999999'), ['Solo CSV', 'Solo Meridian'])
    assert.deepEqual(compare('5,00'), ['Solo CSV', 'Solo Meridian'])
    assert.equal(book.trades[0].cash, type === 'Vendita' ? 5.005 : -5.005)
  }
})

test('il rischio e la simulazione concordano anche al mezzo centesimo e a righe riordinate', () => {
  const stats = analyze(makeBook([{ ...stock, price: 100.05 }], 1, date))
  assert.equal(scenario(stats, stats.rows[0], -10, true).impact, -10.005)
  assert.equal(stressImpact(stats.rows, 'X', -10, 0), -10.005)
  const { rows } = analyze(
    makeBook(
      [
        { ...stock, price: 100 },
        { ...stock, symbol: 'B', price: 99, sector: 'Y', currency: 'USD' },
        { ...stock, symbol: 'C', price: 40 },
      ],
      1,
      date,
    ),
  )
  const amounts = stress(rows, 'X', -20, 7.5).map((s) => s.impact)
  assert.equal(total(amounts), -20.575)
  assert.equal(total(amounts.sort((a, b) => Math.abs(b) - Math.abs(a))), -20.575)
  assert.equal(total([1e18, 1, -1e18]), 1)
})

test('cambio estremo rifiutato prima del salvataggio e carico indipendente dal controvalore', () => {
  const usd: Stock[] = [{ ...stock, currency: 'USD', price: 50, cost: 40, quantity: 10 }]
  const book = makeBook(usd, 1.25, date)
  for (const fx of [1e-307, Number.MIN_VALUE, Infinity, 0, -1]) {
    assert.throws(() => makeBook(usd, fx, date, date), /Cambio/)
    assert.throws(() => updated(book, usd, fx, date, date), /Cambio/)
    assert.throws(() => execute(book, { ...sale, qty: 10, price: 50, fx }), /cambio/)
  }
  for (const fx of [1e-12, 1e12]) assert.equal(makeBook(usd, fx, date, date).snapshots[0].value, 500 / fx)
  assert.throws(() => execute(book, { ...sale, fee: Number.MAX_VALUE, fx: 0.5 }), /intervallo/)
  const extreme = makeBook([{ ...stock, price: 1e12, quantity: 1e6, cost: 1e-6 }], 1, date)
  assert.equal(analyze(extreme).basis, 1)
})

test('le osservazioni mensili non mostrano un giorno fittizio', () => {
  assert.equal(dateLabel('2025-03'), 'mar 2025')
  assert.equal(dateLabel('2025-03-04'), '4 mar 2025')
  assert.equal(dateLabel(''), 'Senza data')
})
