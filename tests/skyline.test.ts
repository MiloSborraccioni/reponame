import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook, type Stock } from '../src/book.ts'
import { districtSize, skylineLayout } from '../src/skylineModel.ts'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('/skyline.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { Skyline } = await import('../src/skyline.tsx')
css.deregister()

function stats(n: number) {
  const stocks = Array.from({ length: n }, (_, i): Stock => ({
    symbol: 'A',
    exchange: `B${i}`,
    name: `Titolo ${i}`,
    sector: 'Energia',
    currency: 'EUR',
    quantity: 1,
    price: n - i,
    cost: n - i + (i === 0 ? -1 : 2),
  }))
  return analyze(makeBook(stocks, 1, ''))
}

test('altezza lineare, perdita in modulo, identità conservata tra le due viste', () => {
  const { rows } = stats(2)
  const weight = skylineLayout(rows, 'weight')
  assert.equal(weight.towers[0].height, 2 * weight.towers[1].height)
  const pl = skylineLayout(rows, 'pl', rows[0].id)
  assert.equal(pl.towers[0].height, 2 * pl.towers[1].height)
  assert.equal(pl.towers[0].stock.pl, -2)
  assert.equal(pl.index, 1)
  assert.equal(pl.ranked[pl.index], rows[0])
  assert.equal(rows[0].pl, 1)
})

test('ogni titolo ha un lotto distinto, raggiungibile anche oltre il primo gruppo', () => {
  for (let n = 1; n <= districtSize; n++) {
    const { towers } = skylineLayout(stats(n).rows, 'weight')
    assert.equal(new Set(towers.map(({ x, y }) => `${x},${y}`)).size, n)
    assert.ok(towers.every(({ x, y, height }) => x > 35 && x < 385 && y - height >= 49 && y < 290))
  }
  const { rows } = stats(500)
  const last = skylineLayout(rows, 'weight', rows.at(-1)!.id)
  assert.equal(last.start, 492)
  assert.equal(last.towers.length, 8)
  assert.equal(last.towers[last.index - last.start].stock, rows.at(-1))
  assert.equal(skylineLayout(rows, 'weight', 'assente').index, 0)
})

test('il pareggio non genera altezze fittizie e il portafoglio vuoto non mostra torri', () => {
  const rows = stats(3).rows.map((s) => ({ ...s, pl: 0 }))
  assert.ok(skylineLayout(rows, 'pl').towers.every((t) => t.height === 0))
  const render = (n: number) =>
    renderToStaticMarkup(createElement(Skyline, { stats: stats(n), open: () => assert.fail() }))
  assert.equal(render(0), '')
  const html = render(15)
  assert.match(html, /role="slider"/)
  assert.match(html, /aria-label="Apri dossier Titolo 0"/)
  assert.equal(html.match(/data-lot=/g)?.length, districtSize)
  assert.equal(html.match(/class="skyline-rise"[^>]*pointer-events="none"/g)?.length, districtSize)
  assert.equal(html.match(/<option /g)?.length, 15)
})
