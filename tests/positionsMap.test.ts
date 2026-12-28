import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, type Stock } from '../src/book.ts'
import { heatLevel, mapView, squarify, tileLabels } from '../src/positionsMapModel.ts'

function positions(prices: number[]) {
  const stocks = prices.map((price, i): Stock => ({
    symbol: 'AAA',
    exchange: `B${i}`,
    name: `Titolo ${i}`,
    sector: 'Energia',
    currency: 'EUR',
    quantity: 1,
    price,
    cost: 10,
    change: 67,
  }))
  return analyze(makeBook(stocks, 1, '')).rows
}

test('quattro pesi uguali in un quadrato producono quattro quadrati, non strisce', () => {
  const rows = positions([1, 1, 1, 1])
  const tiles = squarify(rows, 200, 200)
  assert.equal(tiles.length, 4)
  for (const tile of tiles) {
    assert.equal(tile.width, 100)
    assert.equal(tile.height, 100)
  }
  assert.deepEqual(
    tiles.map((t) => t.position),
    rows,
  )
})

test('copertura completa, aree proporzionali e nessuna sovrapposizione anche con 500 titoli', () => {
  const epsilon = 1e-7
  for (const prices of [[9], [1000, 1, 0.01, 0.001], Array.from({ length: 500 }, (_, i) => i + 1)]) {
    const rows = positions(prices).reverse()
    const initial = rows.slice()
    for (const [width, height] of [
      [260, 160],
      [340, 180],
      [1012.5, 216],
      [140, 310],
    ]) {
      const tiles = squarify(rows, width, height)
      assert.deepEqual(rows, initial)
      assert.equal(tiles.length, rows.length)
      assert.equal(new Set(tiles.map((t) => t.position.id)).size, rows.length)
      let area = 0
      for (const [i, t] of tiles.entries()) {
        assert.ok(t.x >= 0 && t.y >= 0 && t.width > 0 && t.height > 0)
        assert.ok(t.x + t.width <= width + epsilon && t.y + t.height <= height + epsilon)
        area += t.width * t.height
        assert.ok(Math.abs(t.width * t.height - (width * height * t.position.weight) / 100) < epsilon)
        for (let j = 0; j < i; j++) {
          const other = tiles[j]
          assert.ok(
            other.x + other.width <= t.x + epsilon ||
              t.x + t.width <= other.x + epsilon ||
              other.y + other.height <= t.y + epsilon ||
              t.y + t.height <= other.y + epsilon,
          )
        }
      }
      assert.ok(Math.abs(area - width * height) < epsilon)
    }
  }
})

test('nessuna area inventata per pesi assenti, dimensioni nulle o elenco vuoto', () => {
  const rows = positions([1])
  const invalid = [0, -1, NaN, Infinity].map((weight) => ({ ...rows[0], weight }))
  assert.deepEqual(squarify([], 300, 200), [])
  assert.deepEqual(squarify(invalid, 300, 200), [])
  assert.deepEqual(squarify(rows, 0, 200), [])
  assert.deepEqual(squarify(rows, 300, 0), [])
  assert.deepEqual(squarify([...rows, ...invalid], 300, 200), squarify(rows, 300, 200))
})

test('senza variazioni valide delle posizioni correnti si mostra il rendimento dal carico', () => {
  const rows = positions([12, 8])
  const moves = new Map([
    ['ALTRO:AAA', { change: 0 }],
    [rows[0].id, { change: NaN }],
  ])
  for (const view of [mapView(rows, new Map()), mapView(rows, moves, 'Seduta')]) {
    assert.equal(view.coverage, 0)
    assert.equal(view.period, 'Dal carico')
    assert.equal(view.change(rows[0]), rows[0].ret)
    assert.equal(view.change(rows[1]), rows[1].ret)
    assert.equal(view.change({ ...rows[0], ret: Infinity }), null)
  }
})

test('un pareggio verificato attiva la seduta; lo stesso ticker su un altro listino resta n.d.', () => {
  const rows = positions([12, 8])
  const moves = new Map([[rows[0].id, { change: 0 }]])
  const view = mapView(rows, moves)
  assert.equal(view.coverage, 1)
  assert.equal(view.period, 'Seduta')
  assert.equal(view.change(rows[0]), 0)
  assert.equal(view.change(rows[1]), null)
  assert.equal(heatLevel(view.change(rows[0]), view.period), 0)
  assert.equal(heatLevel(view.change(rows[1]), view.period), 'missing')
  const cost = mapView(rows, moves, 'Dal carico')
  assert.equal(cost.period, 'Dal carico')
  assert.equal(cost.change(rows[1]), rows[1].ret)
})

test('intensità simmetrica e calibrata sul periodo, non sui valori estremi del portafoglio', () => {
  assert.equal(heatLevel(2.5, 'Seduta'), 3)
  assert.equal(heatLevel(-2.5, 'Seduta'), -3)
  assert.equal(heatLevel(-2.5, 'Dal carico'), -1)
  assert.equal(heatLevel(5, 'Dal carico'), 2)
})

test('celle piccole: prima sparisce la percentuale, poi il simbolo, senza arrotondare il rendimento', () => {
  assert.equal(tileLabels({ width: 60, height: 40 }, 'AAA', '+1,23%'), 'both')
  assert.equal(tileLabels({ width: 60, height: 40 }, 'AAA', '+1.234,56%'), 'symbol')
  assert.equal(tileLabels({ width: 60, height: 24 }, 'AAA', '+1,23%'), 'symbol')
  assert.equal(tileLabels({ width: 60, height: 40 }, 'VERYLONGSYMBOL', '+1,23%'), 'none')
  assert.equal(tileLabels({ width: 32, height: 15 }, 'A', 'n.d.'), 'none')
})
