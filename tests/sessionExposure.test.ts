import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, execute, makeBook, type Stock, type Trade } from '../src/book.ts'
import { feedMapping, markedBook } from '../src/market.ts'

const stock: Stock = {
  symbol: 'AAA',
  name: 'A',
  currency: 'EUR',
  exchange: 'MI',
  sector: 'Industria',
  quantity: 10,
  price: 100,
  cost: 100,
}
const book = makeBook([stock], 1, '2026-01-05', '2026-01-05')
const trade: Trade = {
  type: 'Acquisto',
  qty: 90,
  price: 110,
  date: '2026-01-06',
  symbol: 'MI:AAA',
  fee: 0,
  fx: 1,
  note: '',
  tactical: false,
}
const timestamp = Date.parse('2026-01-06T14:00Z')
const q = { code: 'AAA.MI', price: 110, previous: 100, timestamp }

test('la variazione del titolo non si applica alla quantità finale dopo acquisti o vendite', () => {
  for (const t of [trade, { ...trade, type: 'Vendita' as const, qty: 9 }]) {
    const after = execute(book, t)
    const mapping = feedMapping(after)
    const marked = markedBook(after, mapping, [q], timestamp)!
    assert.equal(analyze(marked).day, null)
    assert.ok(Math.abs(marked.stocks[0].change! - 10) < 1e-8)
    assert.equal(markedBook(after, mapping, [{ ...q, timestamp: timestamp - 86400000 }], timestamp), null)
    const next = timestamp + 86400000
    assert.equal(
      analyze(markedBook(after, mapping, [{ ...q, timestamp: next }], next)!).day,
      10 * after.stocks[0].quantity,
    )
  }
  const opened = { ...book, stocks: [{ ...stock, opened: trade.date }] }
  assert.equal(markedBook(opened, feedMapping(opened), [{ ...q, closeDate: '2026-01-05' }], timestamp), null)
  const bought = execute(book, trade)
  assert.equal(analyze(markedBook(bought, feedMapping(bought), [q], timestamp)!).pl, 100)
})

test('la chiusura totale incide sulla ricostruibilità della seduta, il dividendo non cambia la quantità', () => {
  const both = { ...book, stocks: [stock, { ...stock, symbol: 'BBB' }] }
  const sold = execute(both, { ...trade, type: 'Vendita', symbol: 'MI:BBB', qty: 10 })
  assert.equal(analyze(markedBook(sold, feedMapping(sold), [q], timestamp)!).day, null)
  const dividend = execute(book, { ...trade, type: 'Dividendo', qty: 10, price: 1 })
  assert.equal(analyze(markedBook(dividend, feedMapping(dividend), [q], timestamp)!).day, 100)
})
