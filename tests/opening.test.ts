import assert from 'node:assert/strict'
import test from 'node:test'
import { loadOpening } from '../src/opening.ts'

const row = {
  csv: 'symbol;exchange;name;currency;sector;cost;price;quantity\nTEST;BIT;Test;EUR;Industria;13;15;8',
  fx: 1.2,
  fxDate: '2026-01-20',
}

test('foto: nessuna rilevazione inventata e nessun salvataggio nella cache di rete', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/__cursor/assets/opening.json')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'same-origin')
    return Response.json(row)
  })
  const book = await loadOpening(new AbortController().signal)
  assert.equal(book.demo, false)
  assert.equal(book.fromPhoto, true)
  assert.equal(book.stocks[0].quantity, 8)
  assert.equal(book.asOf, '')
  assert.equal(book.fxDate, row.fxDate)
  assert.deepEqual(book.snapshots, [])
})

test('foto: file mancante, formato non valido e cambio impossibile non diventano posizioni', async (t) => {
  const fixtures = [
    new Response(null, { status: 404 }),
    Response.json({ ...row, csv: 'xx' }),
    Response.json({ ...row, fx: 0 }),
    Response.json({}),
  ]
  t.mock.method(globalThis, 'fetch', async () => fixtures.shift()!)
  while (fixtures.length) await assert.rejects(loadOpening(new AbortController().signal))
})
