import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, execute, makeBook, readCSV } from '../src/book.ts'
import { contributions } from '../src/flows.ts'
import { journalMonths } from '../src/journal.ts'

const book = makeBook(
  readCSV(`symbol;exchange;name;currency;sector;cost;price;quantity;dayEUR
ONE;BIT;One;EUR;Industria;8;10;10;-5
TWO;NYSE;Two;USD;Industria;18;12;10;5
THREE;NYSE;Three;USD;Altro;12;12;50;`),
  1.2,
  '',
)

test('i contributi dal carico includono il cambio, ma non gli importi di seduta', () => {
  const { rows, pl } = analyze(book)
  const drivers = contributions(rows, false)
  assert.equal(drivers.gains, 20)
  assert.equal(drivers.losses, -50)
  assert.equal(drivers.gains + drivers.losses, pl)
  assert.equal(drivers.share, (100 * 20) / 70)
  assert.equal(drivers.groups.Tutti.length, 3)
  assert.deepEqual(
    drivers.groups.Positivi.map((s) => s.symbol),
    ['ONE'],
  )
})

test('seduta: i dati mancanti restano distinti da zeri e contributi opposti', () => {
  const { rows } = analyze(book)
  const drivers = contributions(rows, true)
  assert.equal(drivers.missing, 1)
  assert.equal(drivers.share, 50)
  assert.deepEqual(
    drivers.groups.Negativi.map((s) => s.symbol),
    ['ONE'],
  )
  assert.equal(contributions([], true).share, 0)
})

test('diario: i flussi mensili includono il capitale e sono ordinati dal più recente', () => {
  const buy = {
    type: 'Acquisto' as const,
    symbol: 'BIT:ONE',
    date: '2024-01-30',
    qty: 1,
    price: 10,
    fee: 1,
    fx: 1.2,
    tactical: false,
    note: '',
  }
  const bought = execute(book, buy)
  const sold = execute(bought, { ...buy, type: 'Vendita', price: 16, date: '2024-01-31' })
  const final = execute(sold, { ...buy, date: '2025-01-01' })
  assert.deepEqual(
    journalMonths(final.trades, true).map((m) => [m.month, m.cash]),
    [
      ['2025-01', -11],
      ['2024-01', 4],
    ],
  )
  assert.deepEqual(journalMonths([], true), [])
  const paid = execute(final, { ...buy, type: 'Dividendo', date: '2025-01-02', price: 3 })
  assert.deepEqual(
    journalMonths(paid.trades, true).map((m) => [m.month, m.result]),
    [
      ['2025-01', 2],
      ['2024-01', 15 - 91 / 11],
    ],
  )
})
