import assert from 'node:assert/strict'
import test from 'node:test'
import { eulerDirectory } from '../server/directory.ts'
import { parseActivity } from '../src/activity.ts'
import { analyze, csv, execute, makeBook, stockKey, type Book } from '../src/book.ts'
import { chartSymbol } from '../src/chartStudy.ts'
import { feedIdentity, feedMapping, listing, reconcileFeed } from '../src/market.ts'
import { addPhotoHistory, loadOpening, readArchive } from '../src/opening.ts'
import { applyPhotoUpdate, needsPhotoUpdate, PhotoConflict } from '../src/photoUpdate.ts'
import { sessionReport } from '../src/session.ts'

const original = { opened: '2024-03-04', qty: 2, cost: 10 }
const update = {
  original,
  addition: { opened: '2024-03-06', qty: 3, cost: 20, price: 21, gainEUR: 3, returnPct: 5 },
}
const lot = {
  ...original,
  symbol: 'BIT:1ABB',
  ticker: '1ABB',
  name: 'ABB',
  currency: 'EUR' as const,
  price: 11,
}
const activity = parseActivity({
  open: [{ ...lot, dayEUR: 4, change: 1 }],
  closed: [
    {
      ...lot,
      symbol: 'BIT:EX',
      ticker: 'EX',
      name: 'Example',
      closed: '2024-03-05',
      exit: 11,
      realized: 2,
      returnPct: 10,
    },
  ],
})
const stock = {
  symbol: lot.ticker,
  exchange: 'BIT',
  name: lot.name,
  currency: lot.currency,
  sector: 'Industria',
  opened: lot.opened,
  quantity: lot.qty,
  cost: lot.cost,
  price: lot.price,
}
const book: Book = { ...makeBook([stock], 1.1, '2024-03-05'), fromPhoto: true, activity }

test('foto: la rettifica conserva il dossier, aggiorna i listini e non registra operazioni né valori di seduta', () => {
  const thesis = {
    strategy: '',
    idea: 'Test',
    watch: '',
    invalid: '',
    review: '',
    state: '',
    target: '',
    floor: '',
  }
  const before = {
    ...book,
    theses: { 'BIT:1ABB': thesis },
    evidence: { 'BIT:1ABB:': 'Fonte' },
    revisions: { 'BIT:1ABB': [{ ...thesis, date: '2024-03-05' }] },
    snapshots: [{ date: '2024-03-05', value: 22 }],
  }
  const result = readArchive(JSON.stringify(applyPhotoUpdate(before, update)))
  assert.deepEqual(result.stocks.map(stockKey), ['ETR:ABJ', 'BIT:1NESN'])
  assert.deepEqual(
    result.stocks.map((s) => listing(s)),
    ['ABJ.XETRA', '1NESN.MI'],
  )
  assert.deepEqual(
    result.stocks.map((s) => chartSymbol(s)),
    ['XETR:ABJ', 'MIL:1NESN'],
  )
  for (const s of result.stocks) {
    const item = eulerDirectory(listing(s).split('.')[1]).get(listing(s))
    assert.ok(item?.isin && item.isin === s.isin && item.currency === s.currency)
  }
  assert.equal(result.stocks[0].opened, lot.opened)
  assert.equal(result.stocks[0].quantity, lot.qty)
  assert.equal(result.stocks[0].cost, lot.cost)
  assert.deepEqual(result.theses, { 'ETR:ABJ': thesis })
  assert.deepEqual(result.revisions?.['ETR:ABJ'], before.revisions['BIT:1ABB'])
  assert.equal(result.evidence?.['ETR:ABJ:CH0012221716'], 'Fonte')
  assert.deepEqual(result.activity?.closed, activity.closed)
  assert.deepEqual(
    result.activity?.open.map((row) => row.ticker),
    ['ABJ', '1NESN'],
  )
  assert.deepEqual(result.trades, [])
  assert.deepEqual(result.snapshots, before.snapshots)
  assert.equal(result.asOf, '')
  assert.equal(analyze(result).day, null)
  assert.equal(analyze(result).rows.find((s) => s.symbol === '1NESN')?.pl, update.addition.gainEUR)
  assert.equal(
    reconcileFeed(before, result, { id: feedIdentity(before.stocks), mapping: feedMapping(before) })
      ?.suspended,
    true,
  )
  const day = sessionReport(
    result,
    analyze(result),
    feedMapping(result),
    {
      bars: {
        '1NESN.MI': [
          { date: '2024-03-05', close: 19 },
          { date: '2024-03-06', close: 21 },
        ],
      },
      ticks: [],
    },
    Date.parse('2024-03-06T19:00:00Z'),
  )
  assert.ok(day.moves.has('BIT:1NESN'))
  assert.equal(day.moves.get('BIT:1NESN')?.amount, undefined)
  assert.equal(before.activity?.open[0].symbol, 'BIT:1ABB')
})

test('la foto non riapre la posizione venduta e non tocca demo o libri indipendenti', () => {
  const next = applyPhotoUpdate(book, update)
  const sold = execute(next, {
    symbol: 'BIT:1NESN',
    type: 'Vendita',
    date: '2024-03-07',
    qty: 3,
    price: 22,
    fee: 0,
    fx: 1,
    note: '',
    tactical: false,
  })
  for (const b of [next, sold, { ...book, demo: true }, { ...book, fromPhoto: false }]) {
    assert.equal(needsPhotoUpdate(b), false)
    assert.equal(applyPhotoUpdate(b, update), b)
  }
})

test('rettifica atomica: blocca identità ambigue, rilevazioni più recenti e incoerenze fra carico e seduta', () => {
  for (const changed of [
    { ...book, stocks: [] },
    { ...book, stocks: [{ ...stock, quantity: 1 }] },
    { ...book, stocks: [{ ...stock, isin: 'CH0038863350' }] },
    { ...book, stocks: [stock, { ...stock, exchange: 'XETR', symbol: 'ABJ' }] },
    { ...book, stocks: [stock, { ...stock, symbol: '1NESN' }] },
    { ...book, evidence: { 'ETR:ABJ:CH0012221716': 'Altra nota' } },
    { ...book, asOf: '2024-04-01' },
    { ...book, quantityChangeDate: update.addition.opened },
  ])
    assert.throws(() => applyPhotoUpdate(changed, update), PhotoConflict)
  for (const change of [{ gainEUR: 4 }, { qty: 0 }, { returnPct: 0 }, { opened: '2024-02-31' }])
    assert.throws(() => applyPhotoUpdate(book, { ...update, addition: { ...update.addition, ...change } }))
  assert.throws(() =>
    parseActivity({ ...activity, open: [{ ...activity.open[0], gainEUR: 1, returnPct: 1 }] }),
  )
})

test('stesso risultato su nuovo dispositivo, archivio con storico e senza storico; nessuna sovrascrittura concorrente', async (t) => {
  const assets: Record<string, unknown> = {
    '/api/market': { privateOpening: true },
    '/__cursor/assets/opening.json': { csv: csv(book.stocks), fx: book.fx, fxDate: book.fxDate },
    '/__cursor/assets/activity.json': activity,
    '/__cursor/assets/photo-update-1.json': update,
  }
  const get = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(init.mode, 'same-origin')
    assert.equal(init.cache, 'no-store')
    return Response.json(assets[url])
  })
  const signal = new AbortController().signal
  const first = await loadOpening(signal)
  assert.equal(first?.stocks.length, 2)
  for (const saved of [book, { ...book, activity: undefined }]) {
    let raw = JSON.stringify(saved)
    const storage = {
      getItem: () => raw,
      setItem: (_: string, value: string) => {
        raw = value
      },
    }
    const next = await addPhotoHistory(saved, storage, signal)
    assert.deepEqual(readArchive(raw), first)
    const calls = get.mock.callCount()
    assert.equal(await addPhotoHistory(next, storage, signal), next)
    assert.equal(calls, get.mock.callCount())
    await assert.rejects(addPhotoHistory(saved, storage, signal), /modificato/)
    assert.deepEqual(readArchive(raw), first)
  }
})
