import test from 'node:test'
import assert from 'node:assert/strict'
import {
  combineBoards,
  coverage,
  comparison,
  catalogGaps,
  missingCsv,
  recoveredRow,
} from '../src/europeCoverage.ts'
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

test('Europa: recupero solo su ISIN, fonte e sedute esatte a piazza chiusa', () => {
  const at = Date.parse('2026-12-29T06:30Z')
  const result = {
    code: abb.code,
    isin: abb.isin,
    bars: ['2026-12-28', '2026-12-23'].map((date) => ({
      date,
      close: 77,
      source: 'Eulerpool' as const,
      isin: abb.isin,
    })),
  }
  const current = board(auction)
  const check = (data: typeof result, now = at) => recoveredRow(current, auction, 'Eulerpool', data, now)
  assert.equal(check(result)?.reference, 'Eulerpool')
  assert.equal(check(result, at + 3 * 3600_000), undefined)
  assert.equal(check({ ...result, isin: 'CH0038863350' }), undefined)
  assert.equal(check({ ...result, bars: [...result.bars, result.bars[0]] }), undefined)
  assert.equal(check({ ...result, bars: result.bars.slice(1) }), undefined)
  assert.equal(recoveredRow(current, auction, 'SIX', result, at), undefined)
  assert.equal(
    recoveredRow(
      current,
      auction,
      'Eulerpool',
      { ...result, bars: [result.bars[0], { ...result.bars[1], close: null, indicative: 47 }] },
      at,
    ),
    undefined,
  )
})

test('Europa: riconciliazione distinta per ISIN ed export delle sole lacune senza prezzi o formule', () => {
  const current = {
    ...board(
      { ...abb, close: 1234.56, previous: 1212.34 },
      { ...abb, code: '=SOMMA(3;4)', isin: '', name: 'Privato' },
    ),
    catalog: [abb.isin, 'CH0038863350'],
  }
  assert.deepEqual(catalogGaps(current), ['CH0038863350'])
  const csv = missingCsv(current)
  assert.match(csv, /CH0038863350/)
  assert.match(csv, /"'=SOMMA/)
  assert.doesNotMatch(csv, /ABJ|1234\.56|Privato/)
  assert.equal(csv.split('\r\n').length, 3)
})
