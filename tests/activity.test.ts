import test from 'node:test'
import assert from 'node:assert/strict'
import { attachActivity, closedSummary, parseActivity } from '../src/activity.ts'
import { analyze, csv, execute, makeBook, readCSV, updated, type Trade } from '../src/book.ts'
import { addPhotoHistory, storageKey } from '../src/opening.ts'

const stock = {
  symbol: 'EX',
  exchange: 'TST',
  name: 'Example',
  sector: 'Test',
  currency: 'EUR' as const,
  quantity: 8,
  cost: 12,
  price: 15,
  change: 1,
  dayEUR: 1,
}
const lot = {
  symbol: 'TST:EX',
  ticker: 'EXm',
  name: 'Example',
  currency: stock.currency,
  qty: 8,
  opened: '2024-03-01',
  cost: 12,
  price: 15,
}
const open = { ...lot, dayEUR: 1.02, change: 1, afterHours: { price: 14.9, delta: -0.1, change: -0.67 } }
const closed = { ...lot, qty: 2, cost: 11, closed: '2024-04-12', exit: 13, realized: 3.97, returnPct: 18.05 }
const earlier = {
  ...closed,
  opened: '2024-01-02',
  closed: '2024-01-15',
  exit: 10,
  realized: -2.03,
  returnPct: -9.23,
}
const activity = { open: [open], closed: [closed, earlier] }
const photo = { ...makeBook([stock], 1.2, '2024-06-01'), fromPhoto: true }
const sale: Trade = {
  symbol: lot.symbol,
  date: '2024-07-02',
  type: 'Vendita',
  qty: 8,
  price: 14,
  fx: 1,
  fee: 0,
  tactical: false,
  note: 'Test',
}

test('lotti aperti, vendite parziali e cicli precedenti non replicano quantità, flussi o rilevazioni', () => {
  const book = attachActivity(photo, parseActivity(activity))
  assert.equal(attachActivity(book, activity), book)
  assert.equal(book.stocks[0].opened, lot.opened)
  assert.equal(book.stocks[0].price, stock.price)
  assert.equal(analyze(book).day, open.dayEUR)
  assert.equal(analyze(book).nav, analyze(photo).nav)
  assert.equal(analyze(book).basis, analyze(photo).basis)
  assert.equal(book.asOf, '')
  assert.deepEqual(book.snapshots, [])
  assert.deepEqual(book.trades, [])
  assert.deepEqual(closedSummary(activity.closed), { net: 1.94, gains: 1, losses: 1 })
  assert.equal(closedSummary([closed]).net, 3.97)
  assert.deepEqual(readCSV(csv(book.stocks)), book.stocks)
  assert.throws(() => readCSV(csv(book.stocks).replace(lot.opened, '2023-02-29')))
})

test('le date seguono i prezzi aggiornati ma non una posizione venduta e riaperta', () => {
  const newer = updated(photo, [{ ...stock, price: 17, dayEUR: 2 }], 1.3, '2024-07-01', '2024-07-01')
  const book = attachActivity(newer, activity)
  assert.deepEqual(book.stocks, [{ ...newer.stocks[0], opened: lot.opened }])
  assert.deepEqual(book.snapshots, newer.snapshots)
  assert.equal(updated(book, newer.stocks, 1.3, book.fxDate, book.asOf).stocks[0].opened, lot.opened)
  assert.throws(() => execute(attachActivity(photo, activity), { ...sale, date: '2024-02-28' }))
  const sold = execute(book, sale)
  assert.equal(sold.stocks.length, 0)
  const reopened = execute(sold, { ...sale, type: 'Acquisto', price: 12 }, book.stocks[0])
  assert.equal(reopened.stocks[0].opened, sale.date)
  assert.equal(reopened.activity, activity)
  const legacy = { ...reopened, activity: undefined, stocks: [stock] }
  assert.equal(attachActivity(legacy, activity).stocks[0].opened, undefined)
  assert.equal(attachActivity(legacy, activity).trades, legacy.trades)
  assert.equal(
    attachActivity({ ...photo, stocks: [{ ...stock, cost: 13 }] }, activity).stocks[0].opened,
    undefined,
  )
})

test('storico: errori di formato, cronologia e duplicati bloccano l’intera importazione', () => {
  for (const data of [
    null,
    {},
    { ...activity, open: [] },
    { ...activity, open: [open, open] },
    { ...activity, closed: [closed, closed] },
    ...[
      { symbol: 'bad' },
      { opened: '2024-02-30' },
      { currency: 'JPY' },
      { qty: 0 },
      { afterHours: { price: 0 } },
    ].map((patch) => ({ ...activity, open: [{ ...open, ...patch }] })),
    ...[{ closed: '2024-02-14' }, { realized: NaN }, { returnPct: '4%' }, { exit: -1 }].map((patch) => ({
      ...activity,
      closed: [{ ...closed, ...patch }],
    })),
  ])
    assert.throws(() => parseActivity(data))
})

test('aggiornamento una tantum del solo archivio da foto, senza ripristino o cache', async (t) => {
  const db = new Map([[storageKey, JSON.stringify(photo)]])
  const storage = {
    getItem: (key: string) => db.get(key) ?? null,
    setItem: (key: string, value: string) => db.set(key, value),
  }
  const request = t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    assert.equal(url, '/__cursor/assets/activity.json')
    assert.equal(opts.cache, 'no-store')
    assert.equal(opts.mode, 'same-origin')
    assert.equal(opts.credentials, 'same-origin')
    return Response.json(activity)
  })
  const signal = new AbortController().signal
  const book = await addPhotoHistory(photo, storage, signal)
  assert.deepEqual(book.activity, activity)
  assert.equal(db.get(storageKey), JSON.stringify(book))
  for (const other of [book, { ...photo, demo: true }, { ...photo, fromPhoto: false }])
    assert.equal(await addPhotoHistory(other, storage, signal), other)
  assert.equal(request.mock.callCount(), 1)
  await assert.rejects(addPhotoHistory(photo, storage, signal), /modificato/)
  assert.equal(db.get(storageKey), JSON.stringify(book))
})

test('errore di rete, annullamento, file incompleto o memoria piena non modificano il registro', async (t) => {
  const signal = new AbortController().signal
  const writes = t.mock.fn(() => {
    throw Error('Quota')
  })
  const storage = { getItem: () => JSON.stringify(photo), setItem: writes }
  const fixtures = [
    new Response(null, { status: 404 }),
    Response.json({}),
    Response.json(activity),
    Response.json(activity),
  ]
  t.mock.method(globalThis, 'fetch', async () => fixtures.shift()!)
  await assert.rejects(addPhotoHistory(photo, storage, signal))
  await assert.rejects(addPhotoHistory(photo, storage, signal))
  await assert.rejects(addPhotoHistory(photo, storage, AbortSignal.abort()))
  assert.equal(writes.mock.callCount(), 0)
  await assert.rejects(addPhotoHistory(photo, storage, signal), /Quota/)
  assert.equal(writes.mock.callCount(), 1)
})
