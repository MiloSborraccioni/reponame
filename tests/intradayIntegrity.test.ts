import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, type Stock } from '../src/book.ts'
import { tradeFor } from '../src/liveData.ts'
import { feedMapping, intradayQuote, markedBook, type Quote } from '../src/market.ts'
import { quoteCoverage } from '../src/quoteCoverage.ts'
import { minuteQuote, regularTime } from '../server/minutes.ts'

const usd: Stock = {
  name: 'Beta',
  symbol: 'B',
  exchange: 'NASDAQ',
  currency: 'USD',
  price: 100,
  cost: 90,
  quantity: 10,
  sector: 'X',
}
const now = Date.parse('2026-03-16T14:30Z')
const fx = { rate: 1.1, timestamp: now - 900000 }
const q: Quote = { code: 'B.US', price: 110, previous: null, timestamp: now }
const book = makeBook([usd], 1.25, '2026-03-13', '2026-03-13')
const feed = { id: '', mapping: feedMapping(book), forex: true, intraday: true }

test('una quotazione fresca non riusa il cambio di archivio, neppure con consenso misto', () => {
  const c = quoteCoverage(book, feed, [q], now, fx)
  assert.equal(c.mode, 'current')
  assert.ok(Math.abs(c.subtotal! - 1000) < 1e-9)
  assert.equal(c.delayMs, 900000)
  assert.equal(c.weight, 100)
  assert.equal(markedBook(book, feed.mapping, [q], now), null)
  for (const allowLocal of [true, false]) {
    const expired = quoteCoverage(book, { ...feed, allowLocal }, [q], now + 1, fx)
    assert.match(expired.fxIssue, /EUR\/USD scaduto/)
    assert.equal(expired.fx, undefined)
    assert.equal(expired.priceCount, 1)
    assert.equal(expired.freshCount, 0)
    assert.equal(expired.mode, 'archive')
    assert.equal(expired.subtotal, null)
    assert.equal(expired.marked, null)
    assert.equal(expired.weight, 0)
  }
  assert.equal(analyze(book).nav, 800)
})

test('senza cambio il subtotale e il peso coprono solo la riga EUR', () => {
  const pair = makeBook(
    [usd, { ...usd, currency: 'EUR', exchange: 'MI', price: 20 }],
    1.25,
    '2026-03-13',
    '2026-03-13',
  )
  const prices = [q, { ...q, code: 'B.MI', price: 30, source: 'Cboe', session: 'open' }] satisfies Quote[]
  for (const allowLocal of [true, false]) {
    const c = quoteCoverage(pair, { ...feed, mapping: feedMapping(pair), allowLocal }, prices, now)
    assert.equal(c.subtotal, 300)
    assert.equal(c.weight, 20)
    assert.deepEqual(c.sources, ['Cboe'])
    assert.equal(c.mode, allowLocal ? 'mixed' : 'archive')
    if (allowLocal) {
      assert.equal(analyze(c.marked!).nav, 1100)
      assert.deepEqual(c.marked!.local, ['B.US'])
    } else assert.equal(c.marked, null)
  }
})

test('finestre regionali, festività e chiusure anticipate bloccano anche i falsi open', () => {
  for (const [d, us, eu] of [
    ['2026-03-16T13:31Z', true, true],
    ['2026-03-16T13:29Z', false, true],
    ['2026-04-03T14:00Z', false, false],
    ['2026-04-06T14:00Z', true, false],
    ['2026-07-03T14:00Z', false, true],
    ['2026-11-26T15:00Z', false, true],
    ['2026-11-27T18:00Z', false, false],
    ['2026-12-25T15:00Z', false, false],
  ] as const) {
    const t = Date.parse(d)
    assert.equal(regularTime('B.MI', t), eu, d)
    for (const source of [undefined, 'Eulerpool', 'Cboe'] as const)
      assert.equal(intradayQuote({ ...q, source, session: 'open', timestamp: t }, t), us, d)
    assert.equal(!!minuteQuote([{ s: 'B', t, c: 1, v: 1, i: '1m' }], 'B.US', t + 60000), us, d)
    const live = tradeFor(new Map([['B', 'B.US']]), { s: 'B', p: 1, t, ms: 'open' }, t)!
    assert.equal(live.session, us ? 'open' : 'extended-hours')
  }
  const close = Date.parse('2026-03-16T20:00Z')
  assert.equal(intradayQuote({ ...q, timestamp: close - 1 }, close), false)
  assert.equal(intradayQuote({ ...q, session: 'extended-hours' }, now), false)
})
