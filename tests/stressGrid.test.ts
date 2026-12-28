import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { stressGrid, stressImpact, stressPoint } from '../src/stressGrid.ts'

const { rows } = analyze(
  makeBook(
    readCSV(`symbol;exchange;name;currency;sector;cost;price;quantity
ONE;BIT;One;EUR;Industria;8;10;10
TWO;NYSE;Two;USD;Industria;9;12;10
THREE;NYSE;Three;USD;Altro;5;12;50`),
    1.2,
    '',
  ),
)

test('stress: il prezzo cambia solo nel settore, il dollaro anche fuori, con effetto composto', () => {
  // −20 EUR domestici, −12 sul titolo USA del settore e +50 sugli altri titoli USA.
  assert.ok(Math.abs(stressImpact(rows, 'Industria', -20, 10) - 18) < 1e-10)
  assert.equal(stressImpact(rows, 'Tutti', 0, 0), 0)
})

test('stress: estremi, trascinamento oltre i bordi e passo intero dei cursori', () => {
  assert.deepEqual(stressPoint(-10, -20), { shock: -60, usd: 30 })
  assert.deepEqual(stressPoint(110, 150), { shock: 60, usd: -30 })
  assert.deepEqual(stressPoint(50, 50), { shock: 0, usd: 0 })
  assert.deepEqual(stressPoint(37.5, 58.3), { shock: -15, usd: -5 })
})

test('stress: ogni curva è a impatto costante, anche se domina il cambio o manca un’esposizione', () => {
  const eur = rows.filter((row) => row.currency === 'EUR')
  const usd = rows.filter((row) => row.currency === 'USD')
  for (const [positions, sector] of [
    [rows, 'Tutti'],
    [rows, 'Industria'],
    [eur, 'Tutti'],
    [usd, 'Tutti'],
    [usd, 'Assente'],
  ] as const) {
    const grid = stressGrid(positions, sector)!
    for (const { level, line } of [...grid.bands, { level: 0, line: grid.zero }]) {
      for (const [x, y] of line) {
        assert.ok(x >= -1e-9 && x <= 100 + 1e-9 && y >= -1e-9 && y <= 100 + 1e-9)
        const actual = stressImpact(positions, sector, x * 1.2 - 60, 30 - y * 0.6)
        assert.ok(Math.abs(actual - level) < 1e-9)
      }
    }
  }
  assert.equal(stressGrid([], 'Tutti'), null)
  assert.equal(stressGrid(eur, 'Assente'), null)
})
