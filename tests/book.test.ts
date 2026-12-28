import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyze,
  csv,
  execute,
  makeBook,
  readCSV,
  scenarios,
  stress,
  total,
  updated,
  type Trade,
} from '../src/book.ts'

const raw = `symbol;name;exchange;sector;currency;quantity;cost;price;change;dayEUR
TEST;Società A;EURX;Tecnologia;EUR;10;12,50;10;2;2
USD;Società B;USX;Industria;USD;4;20;25;-2;-1,6`
const rows = readCSV(raw)
const date = '2025-01-02'
const book = makeBook(rows, 1.25, date, date)
const trade: Trade = {
  type: 'Vendita',
  symbol: 'USX:USD',
  qty: 2,
  price: 25,
  fee: 1,
  fx: 1.25,
  note: '',
  date,
  tactical: true,
}
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} ≠ ${expected}`)

test('valuta di quotazione, P/L dal carico e variazione di seduta non sono intercambiabili', () => {
  const a = analyze(book)
  close(a.nav, 180)
  close(a.usd, 80)
  close(a.basis, 189)
  close(a.pl, -9)
  close(a.day!, 0.4)
  close(total(a.rows.map((s) => s.weight)), 100)
  assert.equal(analyze({ ...book, stocks: [{ ...rows[0], dayEUR: undefined }] }).day, null)
})
test('CSV italiano: andata e ritorno anche con variazioni negative', () => {
  assert.deepEqual(readCSV(csv(rows)), rows)
  for (const text of [
    raw.replace('EUR;10', 'GBP;10'),
    raw.replace('12,50', '0'),
    raw.replace('TEST', '!'),
    raw.replace('10;12', '-1;12'),
    raw.replace('USD;Società B;USX', 'TEST;Società B;EURX'),
    raw.replace('Società A', '=A1'),
  ])
    assert.throws(() => readCSV(text))
})
test('l’incasso di una vendita non coincide con il risultato', () => {
  const b = execute(book, trade)
  close(b.trades[0].cash, 39.2)
  close(b.trades[0].realized, 7.2)
  close(b.stocks[1].quantity, 2)
  assert.equal(analyze(b).day, null)
  assert.equal(book.stocks[1].quantity, 4)
  assert.equal(execute(b, trade).stocks.length, 1)
  assert.throws(() => execute(book, { ...trade, qty: 5 }))
  assert.throws(() => execute(book, { ...trade, date: '2025-01-01' }))
})
test('acquisti al costo medio ponderato incluse spese, dividendi senza riduzione della posizione', () => {
  const b = execute(book, { ...trade, type: 'Acquisto', qty: 4, fee: 2 })
  close(b.stocks[1].cost, 22.75)
  close(b.trades[0].cash, -81.6)
  const next = execute(b, { ...trade, type: 'Dividendo', qty: 8, price: 2 })
  close(next.stocks[1].quantity, 8)
  close(next.trades[0].cash, 12)
  close(next.trades[0].realized, 12)
})
test('quote frazionarie: accetta solo lo scarto numerico, senza eliminare piccole quantità reali', () => {
  const initial = makeBook([{ ...rows[1], quantity: 0.3 }], 1.25, date, date)
  const partial = execute(initial, { ...trade, qty: 0.1 })
  assert.equal(execute(partial, { ...trade, qty: 0.2 }).stocks.length, 0)
  assert.throws(() => execute(partial, { ...trade, qty: 0.2000000001 }), /Quantità superiore/)
  assert.ok(execute(partial, { ...trade, qty: 0.2 - 1e-11 }).stocks[0].quantity > 0)
})
test('la ricerca segue un rientro verificato, non un ticker riciclato o un archivio senza ISIN', () => {
  const original = { ...rows[1], isin: 'IT0003128367' }
  const id = trade.symbol
  const thesis = {
    strategy: '',
    idea: 'Prima società',
    state: '',
    watch: '',
    invalid: '',
    review: date,
    floor: '10',
    target: '35',
  }
  const model = { eps: 2, multiple: 20, growth: 10, years: 5, discount: 10, date, source: 'Bilancio' }
  const start = {
    ...book,
    stocks: [rows[0], original],
    theses: { [id]: thesis },
    models: { [id]: model },
    revisions: { [id]: [{ ...thesis, date }] },
  }
  for (const closed of [execute(start, { ...trade, qty: 4 }), updated(start, [rows[0]], 1.25, date, date)]) {
    assert.deepEqual(closed.theses, {})
    for (const other of [
      { ...original, isin: 'IT0003132476' },
      rows[1],
      { ...original, currency: 'EUR' as const },
    ]) {
      const next = execute(closed, { ...trade, type: 'Acquisto' }, other)
      assert.equal(next.theses[id], undefined)
      assert.equal(next.models?.[id], undefined)
      assert.equal(next.revisions?.[id], undefined)
      assert.deepEqual(next.archivedResearch?.[0].revisions, start.revisions[id])
    }
    const restored = updated(closed, start.stocks, 1.25, date, date)
    assert.deepEqual(restored.theses, start.theses)
    assert.deepEqual(restored.models, start.models)
    assert.deepEqual(restored.revisions, start.revisions)
    assert.deepEqual(restored.archivedResearch, [])
  }
  const legacy = updated({ ...start, stocks: [rows[0]] }, start.stocks, 1.25, date, date)
  assert.equal(legacy.theses[id], undefined)
  assert.equal(legacy.archivedResearch?.[0].thesis, thesis)
  assert.equal(start.theses[id], thesis)
})
test('shock congiunto di settore e valuta', () => {
  const impacts = stress(analyze(book).rows, 'Industria', -20, -10)
  close(impacts[0].impact, 0)
  close(impacts[1].impact, -22.4)
})
test('scenari: crescita pari allo sconto, valore attuale pari a EPS × P/E', () => {
  const model = { eps: 2, multiple: 20, growth: 10, years: 5, discount: 10, date, source: 'Bilancio' }
  const result = scenarios(model, 50)
  close(result[1].value, 40)
  close(result[1].gap, -20)
  assert.ok(result[2].value > result[1].value && result[1].value > result[0].value)
  assert.deepEqual(scenarios({ ...model, eps: 0 }, 10), [])
})
test('nessuna storia inventata: un punto per data di rilevazione e nessuno per una foto senza data', () => {
  assert.equal(makeBook(rows, 1.25, date).snapshots.length, 0)
  const b = updated(book, rows, 1, date, date)
  assert.deepEqual(b.snapshots, [{ date, value: 200 }])
  assert.throws(() => updated(b, rows, 0, date, date))
  assert.throws(() => updated(b, rows, 1, date, '2024-01-01'))
  const next = execute(b, { ...trade, date: '2025-01-03' })
  assert.equal(next.quoteDate, date)
  assert.equal(next.snapshots.length, 1)
})
