import test from 'node:test'
import assert from 'node:assert/strict'
import { scenarios } from '../src/book.ts'
import { valuationPaths } from '../src/valuationPaths.ts'

const model = { eps: 3, growth: 10, discount: 9, multiple: 20, years: 5, source: '', date: '' }

test('valutazioni: ogni punto dei tre scenari coincide con i multipli del relativo anno', () => {
  for (const measure of ['exit', 'value'] as const) {
    const paths = valuationPaths(model, 50, measure)
    assert.equal(paths.length, 3)
    paths.forEach((path, i) => {
      assert.equal(path.points.length, 20)
      path.points.forEach((point, j) => {
        const scenario = scenarios({ ...model, years: j + 1 }, 50)[i]
        assert.equal(path.name, scenario.name)
        assert.equal(point, scenario[measure])
      })
    })
  }
})

test('valutazioni: senza EPS, le soglie di pareggio riportano alla quotazione in tutti gli scenari', () => {
  const empty = { ...model, eps: NaN }
  const paths = valuationPaths(empty, 50, 'requiredEPS')
  assert.equal(paths.length, 3)
  paths.forEach((path, i) => {
    path.points.forEach((eps, j) => {
      const scenario = scenarios({ ...empty, eps, years: j + 1 }, 50)[i]
      assert.ok(Math.abs(scenario.value - 50) < 1e-10)
    })
  })
  assert.deepEqual(valuationPaths(empty, 50, 'value'), [])
  assert.deepEqual(valuationPaths({ ...empty, years: 0 }, 50, 'requiredEPS'), [])
})
