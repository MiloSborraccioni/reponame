import test from 'node:test'
import assert from 'node:assert/strict'
import { minuteQuote, minuteBatch } from '../server/minutes.ts'
import { allowedCodes } from '../src/liveData.ts'
import { intradayQuote } from '../src/market.ts'

const now = Date.parse('2026-12-28T15:07:00Z')
const bar = { s: 'PRY.MI', i: '1m', t: now - 120000, c: 76, v: 12 }
test('intraday: accetta solo minuti chiusi con scambi, entro la soglia e con lo stesso ticker', () => {
  const q = minuteQuote([bar, { ...bar, t: now - 360000, c: 60 }], bar.s, now)!
  assert.equal(q.timestamp, bar.t)
  assert.equal(q.price, 76)
  assert.equal(intradayQuote(q, bar.t + 900000), true)
  assert.equal(intradayQuote(q, bar.t + 900001), false)
  for (const change of [
    { i: '1h' },
    { v: 0 },
    { s: 'PRY' },
    { t: now - 960000 },
    { t: now },
    { t: now + 60000 },
    { t: bar.t + 1 },
    { c: -1 },
  ]) {
    assert.equal(minuteQuote([{ ...bar, ...change }], bar.s, now), undefined)
  }
  const us = { ...bar, s: 'AAPL' }
  assert.equal(minuteQuote([us], 'AAPL.US', now)?.price, 76)
  for (const [date, regular] of [
    ['2026-03-16T13:32Z', true],
    ['2026-12-28T13:32Z', false],
    ['2026-12-27T15:00Z', false],
  ] as const) {
    const t = Date.parse(date)
    assert.equal(!!minuteQuote([{ ...us, t }], 'AAPL.US', t + 60000), regular)
  }
  const codes = Array.from({ length: 50 }, (_, i) => `TEST${i}.MI`)
  assert.ok(allowedCodes(codes))
  assert.ok(!allowedCodes([...codes, 'EXTRA.US']))
})
test('recupero al minuto: canale reale configurato, nessun ripiego giornaliero e nessun dato privato restituito', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: URL, opts: RequestInit) => {
    assert.equal(url.origin, 'https://ws.eodhistoricaldata.com')
    assert.equal(url.pathname, '/history')
    assert.equal(opts.redirect, 'error')
    const market = url.searchParams.get('market')
    calls.push(market + ':' + url.searchParams.get('symbol'))
    return market === 'us' ? new Response('fixture', { status: 403 }) : Response.json([bar])
  })
  const result = await minuteBatch(['PRY.MI', 'AAPL.US'], 'fixture', new AbortController().signal)
  assert.deepEqual(calls, ['eu:PRY.MI', 'us:AAPL'])
  assert.equal(result.quotes[0].price, 76)
  assert.match(result.issue, /negato/)
  assert.deepEqual(result.blocked, ['AAPL.US'])
  assert.doesNotMatch(JSON.stringify(result), /fixture/)
})

test('un canale negato non cancella i titoli dell’altro mercato ancora in coda', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const codes = ['A.US', 'B.US', 'C.US', 'D.US', 'E.US', 'PRY.MI']
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    calls.push(url.searchParams.get('symbol')!)
    return url.searchParams.get('market') === 'us'
      ? new Response(null, { status: 403 })
      : Response.json([bar])
  })
  const result = await minuteBatch(codes, 'fixture', new AbortController().signal)
  assert.deepEqual(calls, ['A', 'B', 'C', 'D', 'PRY.MI'])
  assert.deepEqual(result.blocked, codes.slice(0, 5))
  assert.equal(result.quotes[0].code, 'PRY.MI')
})

test('il limite di quota blocca la coda e sospende il recupero automatico', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const codes = ['A.US', 'B.US', 'C.US', 'D.US', 'PRY.MI']
  const fetches = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }))
  const result = await minuteBatch(codes, 'fixture', new AbortController().signal)
  assert.equal(fetches.mock.callCount(), 4)
  assert.equal(result.paused, true)
  assert.deepEqual(result.blocked, codes)
  assert.match(result.issue, /Limite/)
})
