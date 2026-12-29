import assert from 'node:assert/strict'
import test from 'node:test'
import type { EuropeanBoard, EuropeanRow } from '../src/europe.ts'
import { comparison } from '../src/europeCoverage.ts'
import { importMilanReferences, maxMilanMiB, maxMilanRows } from '../src/milanReference.ts'

// Synthetic records in the order published in NextHistory Cash v2.2.5, table 10b.
const header =
  'TradeDate;ISINcode;OpeningUncrossingPrice;FirstContinuousPrice;OfficialPrice;LastContinuousPrice;LastTradedPrice;ClosingUncrossingPrice;ClosingPrice;DailyHighPrice;DailyLowPrice;OpeningUncrossingQuantity;ClosingUncrossingQuantity;DailyTradedQuantity;OpeningUncrossingTradeNumber;ClosingUncrossingTradeNumber;TotalTrades;TotalTurnover;OpeningUncrossingTime;ClosingUncrossingTime;MaxTradePriceTime;MinTradePriceTime;LastUncrossingPrice;Currency;MIC;TradeQuantityAtMaxPrice;TradeQuantityAtMinPrice;InstrumentID'
const now = Date.parse('2026-12-28T17:00:00Z')
const day = '20261228'
const prior = '20261223'
const nestle: EuropeanRow = {
  code: '1NESN.MI',
  name: 'Nestlé',
  isin: 'CH0038863350',
  segment: 'BGEM',
  currency: 'EUR',
  trade: { price: 94.75, timestamp: now - 3600000 },
  priorTrade: { price: 93, timestamp: now - 5 * 86400000 },
  close: null,
  previous: null,
  volume: null,
  low: null,
  high: null,
  open: null,
}
const pry = { ...nestle, code: 'PRY.MI', name: 'Prysmian', isin: 'IT0004176001', segment: 'MTAA' }
const board: EuropeanBoard = {
  exchange: 'MI',
  date: '2026-12-28',
  requested: '2026-12-28',
  prior: '2026-12-23',
  rows: [nestle],
  issues: ['Scambi parziali'],
  limited: true,
}
function record(date: string, changes: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    TradeDate: date,
    ISINcode: nestle.isin,
    OfficialPrice: '94.47226',
    LastTradedPrice: '94.75',
    ClosingUncrossingPrice: '94.50',
    ClosingPrice: date === day ? '95.14' : '94.38',
    Currency: 'EUR',
    MIC: 'BGEM',
    InstrumentID: '003474797',
    ...changes,
  }
  return header
    .split(';')
    .map((key) => values[key] ?? '')
    .join(';')
}
function csv(date: string, rows = [record(date)], firstLine = header) {
  return new File(['\ufeff', firstLine, '\r\n', rows.join('\r\n'), '\r\n'], `BRED_LST_MTA_${date}.csv`)
}
const files = [csv(prior), csv(day)]

test('imports only paired ClosingPrice values, retaining trades, limits and all other board fields', async () => {
  const source = { ...board, rows: [nestle, pry] }
  const { board: updated, added } = await importMilanReferences(source, files, now)
  assert.equal(added, 1)
  assert.deepEqual(updated, {
    ...source,
    rows: [{ ...nestle, close: 95.14, previous: 94.38, reference: 'NextHistory' }, pry],
  })
  assert.equal(nestle.close, null)
  assert.equal(comparison(updated.rows[0]).source, 'NextHistory')
  assert.equal(comparison(updated.rows[1]).source, 'Scambio')
  assert.equal((await importMilanReferences(updated, files, now)).board, updated)
})

test('uses the exact segment, not a ticker heuristic; all three allowed segments supported', async () => {
  const growth = { ...pry, code: 'TEST.MI', segment: 'EXGM' }
  const source = { ...board, rows: [pry, growth, nestle] }
  const inputs = [day, prior].map((date) =>
    csv(date, [
      record(date, { ISINcode: pry.isin, MIC: 'MTAA', InstrumentID: '2', ClosingPrice: '110' }),
      record(date, { ISINcode: growth.isin, MIC: 'EXGM', InstrumentID: '3', ClosingPrice: '12' }),
      record(date, { MIC: 'MTAA' }),
    ]),
  )
  const result = await importMilanReferences(source, inputs, now)
  assert.deepEqual(
    result.board.rows.map((row) => row.close),
    [110, 12, null],
  )
})

test('never guesses identity, mixes sources, or replaces existing values', async () => {
  for (const change of [
    { segment: undefined },
    { segment: 'XMIL' },
    { segment: 'MTAA' },
    { currency: 'CHF' },
    { code: 'NESN.SW' },
    { conflict: true },
    { isin: 'CH0038863351' },
    { close: 90 },
    { previous: 89 },
    { reference: 'SIX' as const },
  ]) {
    const source = { ...board, rows: [{ ...nestle, ...change }] }
    assert.equal((await importMilanReferences(source, files, now)).board, source)
  }
  const duplicate = { ...board, rows: [nestle, { ...nestle, code: 'OTHER.MI', conflict: true }] }
  assert.equal((await importMilanReferences(duplicate, files, now)).added, 0)
})

test('no fallback from absent or invalid closes, changed instrument ID, MIC, ISIN or currency', async () => {
  for (const change of [
    ...['', '0', '-1', '1e2', 'Infinity', '1000000000001'].map((ClosingPrice) => ({ ClosingPrice })),
    { InstrumentID: '' },
    { InstrumentID: '3474797' },
    { MIC: '' },
    { MIC: 'XMIL' },
    { ISINcode: pry.isin },
    { Currency: 'USD' },
  ]) {
    const inputs = [csv(day), csv(prior, [record(prior, change)])]
    assert.equal((await importMilanReferences(board, inputs, now)).added, 0, JSON.stringify(change))
  }
})

test('duplicate, correction or reused instrument ID invalidates the match on either day', async () => {
  for (const date of [prior, day]) {
    for (const changes of [{}, { ClosingPrice: '' }, { InstrumentID: '4' }, { ISINcode: pry.isin }]) {
      const other = csv(date === prior ? day : prior)
      const duplicate = csv(date, [record(date), record(date, changes)])
      assert.equal((await importMilanReferences(board, [other, duplicate], now)).added, 0)
    }
  }
})

test('requires exact Milan sessions including holiday gaps; blocks live trading, auction and stale boards', async () => {
  for (const stamp of ['2026-12-28T10:00Z', '2026-12-28T16:35Z', '2026-12-29T18:00Z'])
    await assert.rejects(importMilanReferences(board, files, Date.parse(stamp)), /Seduta|Aggiorna/)
  for (const change of [{ exchange: 'PA' as const }, { requested: '2026-12-23' }, { prior: '2026-12-24' }])
    await assert.rejects(importMilanReferences({ ...board, ...change }, files, now), /Aggiorna/)
  assert.equal((await importMilanReferences(board, files, Date.parse('2026-12-29T06:30Z'))).added, 1)
})

test('rejects ambiguous files, header/order, row width, incorrect dates, encoding and oversized input', async () => {
  for (const inputs of [
    [csv(day)],
    [csv(day), csv(day)],
    [...files, csv(day)],
    [csv(day), new File([], 'sample.zip')],
  ])
    await assert.rejects(importMilanReferences(board, inputs, now), /CSV estratti/)
  const name = `BRED_LST_MTA_${day}.csv`
  for (const bad of [
    csv(day, [record(day)], header.replace('ClosingPrice', 'OfficialPrice')),
    csv(day, [record(day)], header.replaceAll(';', ',')),
    csv(day, [record(day), record(prior)]),
    csv(day, [record(day) + ';']),
    csv(day, [record(day, { ClosingPrice: '95,14' })]),
    csv(day, [record(day, { MIC: '"BGEM"' })]),
    csv(day, ['a'.repeat(2049)]),
    csv(day, Array(maxMilanRows + 1).fill(record(day))),
    new File([new Uint8Array([255])], name),
    new File([], name),
    new File([new Uint8Array(maxMilanMiB * 1024 ** 2 + 1)], name),
  ]) {
    await assert.rejects(importMilanReferences(board, [csv(prior), bad], now))
    assert.equal(board.rows[0].close, null)
  }
})
