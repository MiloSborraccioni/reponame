import assert from 'node:assert/strict'
import test from 'node:test'
import { loadOpening, startPortfolio, storageKey } from '../src/opening.ts'
import { makeBook, readCSV } from '../src/book.ts'

const row = {
  csv: 'symbol;exchange;name;currency;sector;cost;price;quantity\nTEST;BIT;Test;EUR;Industria;13;15;8',
  fx: 1.2,
  fxDate: '2026-01-20',
}

test('foto: nessuna rilevazione inventata e nessun salvataggio nella cache di rete', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/market') return Response.json({ privateOpening: true })
    assert.equal(url, '/__cursor/assets/opening.json')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.mode, 'same-origin')
    assert.equal(init.credentials, 'same-origin')
    return Response.json(row)
  })
  const book = await loadOpening(new AbortController().signal)
  assert.ok(book)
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
    Response.json({ ...row, fxDate: '2026-02-30' }),
    Response.json({}),
  ]
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url === '/api/market' ? Response.json({ privateOpening: true }) : fixtures.shift()!,
  )
  while (fixtures.length) await assert.rejects(loadOpening(new AbortController().signal))
})

const demo = JSON.stringify(makeBook(readCSV(row.csv), row.fx, row.fxDate, '', true))
function storage() {
  const map = new Map([[storageKey, demo]])
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
  }
}
test('avvio: archivio danneggiato, anche se JSON valido, non viene sovrascritto né inviato', async (t) => {
  const db = storage()
  const get = t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  const b = makeBook(readCSV(row.csv), row.fx, row.fxDate)
  for (const raw of [
    '',
    '{',
    ...[
      { stocks: [], demo: false },
      { ...b, stocks: [null] },
      { ...b, fx: 0 },
      { ...b, fx: 1e-307 },
      { ...b, quantityChangeDate: '2026-02-30' },
      { ...b, stocks: [...b.stocks, ...b.stocks] },
      { ...b, trades: [null] },
      { ...b, snapshots: [{ date: '2026-02-30', value: 1 }] },
      { ...b, theses: [] },
      { ...b, demo: true, models: { XYZ: null } },
    ].map((v) => JSON.stringify(v)),
  ]) {
    db.setItem(storageKey, raw)
    await assert.rejects(startPortfolio(db, new AbortController().signal))
    assert.equal(db.getItem(storageKey), raw)
    assert.equal(db.getItem('meridian.demo.backup'), null)
  }
  assert.equal(get.mock.callCount(), 0)
})

test('avvio: importa sopra la demo con backup, poi riapre offline senza scaricare', async (t) => {
  const db = storage()
  const get = t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(url === '/api/market' ? { privateOpening: true } : row),
  )
  const signal = new AbortController().signal
  const book = await startPortfolio(db, signal)
  assert.ok(book?.fromPhoto)
  assert.equal(db.getItem('meridian.demo.backup'), demo)
  assert.equal(db.getItem(storageKey), JSON.stringify(book))
  assert.equal((await startPortfolio(db, signal))?.fromPhoto, true)
  assert.equal(get.mock.callCount(), 2)
})
test('avvio: non avvia richieste private in anteprima o senza verifica', async (t) => {
  const db = storage()
  const get = t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  await assert.rejects(startPortfolio(db, new AbortController().signal))
  get.mock.mockImplementation(async () => Response.json({ preview: true }))
  assert.equal(await startPortfolio(db, new AbortController().signal), undefined)
  assert.equal(get.mock.callCount(), 2)
  assert.equal(db.getItem(storageKey), demo)
})
test('avvio: non sostituisce una modifica concorrente né una demo se il backup fallisce', async (t) => {
  const db = storage()
  const real = JSON.stringify(makeBook([], 1, ''))
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/api/market') return Response.json({ privateOpening: true })
    db.setItem(storageKey, real)
    return Response.json(row)
  })
  assert.equal((await startPortfolio(db, new AbortController().signal))?.stocks.length, 0)
  assert.equal(db.getItem(storageKey), real)
  const full = storage()
  full.setItem = () => {
    throw Error('Quota')
  }
  await assert.rejects(startPortfolio(full, new AbortController().signal), /Quota/)
  assert.equal(full.getItem(storageKey), demo)
})
