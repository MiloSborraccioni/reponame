import test from 'node:test'
import assert from 'node:assert/strict'
import { scenarios } from '../src/book.ts'
import { impliedGrowth, sensitivity } from '../src/valuationPaths.ts'

const model = { eps: 4, years: 5, growth: 10, multiple: 20, discount: 8, date: '2026-01-01', source: 'Test' }
test('La diagonale della matrice coincide con i tre scenari e la crescita implicita restituisce il prezzo', () => {
  const grid = sensitivity(model, 125, false)
  const paths = scenarios(model, 125)
  assert.deepEqual(
    [grid[2][0].value, grid[1][1].value, grid[0][2].value],
    paths.map((p) => p.gap),
  )
  const growth = impliedGrowth(model, 125)
  assert.ok(Math.abs(scenarios({ ...model, growth }, 125)[1].gap) < 1e-8)
})
test('EPS di pareggio anziché fittizio, celle fuori dominio disabilitate', () => {
  const grid = sensitivity({ ...model, eps: NaN, growth: 99, multiple: 480 }, 125, true)
  assert.equal(grid[0][0].value, null)
  assert.equal(grid[1][2].value, null)
  const { growth, multiple, value } = grid[2][0]
  assert.ok(Math.abs(scenarios({ ...model, growth, multiple, eps: value! }, 125)[1].value - 125) < 1e-8)
  assert.deepEqual(sensitivity({ ...model, eps: -1 }, 125, false), [])
})
