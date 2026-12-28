import test from 'node:test'
import assert from 'node:assert/strict'
import { combineBoards, coverage, comparison } from '../src/europeCoverage.ts'
import type { EuropeanBoard, EuropeanRow } from '../src/europe.ts'

const abb: EuropeanRow = {
  code: 'ABJ.XETRA',
  isin: 'CH0012221716',
  currency: 'EUR',
  name: 'ABB',
  open: null,
  high: null,
  low: null,
  volume: null,
  close: null,
  previous: null,
}
function board(...rows: EuropeanRow[]): EuropeanBoard {
  return {
    exchange: 'XETRA',
    date: '2026-12-28',
    requested: '2026-12-28',
    prior: '2026-12-23',
    rows,
    issues: [],
  }
}
const auction: EuropeanRow = { ...abb, close: 76.28, previous: 75.9, reference: 'Asta Xetra' }

test('Europa: le aste non diventano chiusure e il catalogo comprende anche le omissioni', () => {
  const b = combineBoards(board(), board(auction))
  assert.equal(b.rows[0].localOnly, true)
  assert.equal(coverage(b).total, 1)
  assert.equal(coverage(b).auctions, 1)
  assert.equal(coverage(b).pairs, 0)
  assert.ok(comparison(b.rows[0]).change! > 0)
  const full = combineBoards(board({ ...abb, close: 77, previous: 76 }), board(auction))
  assert.equal(coverage(full).pairs, 1)
  assert.equal(coverage(full).auctions, 0)
  assert.equal(full.rows[0].close, 77)
})

test('Europa: le coppie non attraversano date, mercati, fonti, divise o identità', () => {
  const daily = board({ ...abb, close: 78 })
  for (const alt of [{ exchange: 'F' as const }, { prior: '2026-12-22' }, { date: '2026-12-29' }])
    assert.equal(combineBoards(daily, { ...board(auction), ...alt }), daily)
  for (const alt of [{ isin: 'CH0038863350' }, { currency: 'CHF' }]) {
    const result = combineBoards(daily, board({ ...auction, ...alt }))
    assert.equal(result.rows[0].conflict, true)
    assert.equal(coverage(result).closes, 0)
    assert.equal(comparison(result.rows[0]).change, null)
  }
  const b = combineBoards(daily, board({ ...auction, close: null }))
  assert.equal(comparison(b.rows[0]).change, null)
  assert.equal(coverage({ ...b, requested: '2026-12-29' }).closes, 0)
})

test('Europa: libro e contratti non colmano un prezzo di chiusura mancante', () => {
  const book = { bid: 75, ask: 76, timestamp: 1 }
  const trade = { price: 75.5, timestamp: 1 }
  assert.equal(comparison({ ...abb, book }).last, null)
  assert.equal(comparison({ ...abb, trade, previous: 76 }).change, null)
  assert.equal(comparison({ ...abb, close: 78, priorTrade: trade }).change, null)
  const observed = { ...abb, trade, priorTrade: trade }
  assert.equal(comparison(observed).change, 0)
  assert.equal(coverage(board(observed)).pairs, 0)
})
