import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { scenario } from '../src/scenario.ts'

const stats = analyze(
  makeBook(
    readCSV(`symbol;exchange;name;currency;sector;cost;price;quantity
ONE;BIT;One;EUR;Industria;8;10;10
TWO;NYSE;Two;USD;Industria;9;12;10
THREE;BIT;Three;EUR;Altro;5;10;20`),
    1.2,
    '',
  ),
)
const position = stats.rows.find((s) => s.symbol === 'TWO')!

test('scenario: un singolo titolo in USD usa il valore in euro e ricalcola i pesi sul nuovo totale', () => {
  const before = structuredClone(stats)
  const result = scenario(stats, position, -20, false)
  assert.equal(result.nav, 380)
  assert.equal(result.impact, -20)
  assert.equal(result.change, -5)
  assert.equal(result.before, 25)
  assert.equal(result.after, (80 / 380) * 100)
  assert.deepEqual(stats, before)
})
test('scenario: un intero settore, anche con più valute; azzeramento', () => {
  const result = scenario(stats, position, 10, true)
  assert.equal(result.count, 2)
  assert.equal(result.nav, 420)
  assert.equal(result.after, (220 / 420) * 100)
  assert.equal(scenario(stats, position, 0, true).nav, stats.nav)
})
