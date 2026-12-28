import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { feedMapping } from '../src/market.ts'
import { sessionReport } from '../src/session.ts'
import { recoverSession } from '../src/sessionRecovery.ts'
import { POST } from '../api/research.ts'

const now = Date.parse('2026-12-28T19:30Z')
const book = makeBook(
  readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price
PRY;Prysmian;BIT;Industria;EUR;1;70;90
1NESN;Nestlé;BIT;Alimentari;EUR;1;70;90
RR;Rolls-Royce Holdings;F;Industria;EUR;1;70;90`),
  1.1,
  '2026-12-01',
  '2026-12-01',
  false,
)
const stats = analyze(book)
const mapping = feedMapping(book)
const positions = new Map(stats.rows.map((s) => [mapping[s.id], s]))
const request = {
  positions,
  ticks: [],
  eod: true,
  euler: false,
  six: true,
  needFx: false,
  signal: new AbortController().signal,
}
const prior = '2026-12-23',
  date = '2026-12-28'
const nestle = {
  code: '1NESN.MI',
  isin: 'CH0038863350',
  source: 'Euronext',
  trade: { price: 95, timestamp: Date.parse(date + 'T15:00Z') },
  priorTrade: { price: 93, timestamp: Date.parse(prior + 'T15:00Z') },
}
test('Seduta · SIX integra solo le gambe mancanti e non sostituisce la chiusura con gli scambi GEM', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const calls: string[][] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const { codes, action, trade } = JSON.parse(String(init.body))
    if (url === '/api/minutes') return Response.json({ quotes: [] })
    if (action === 'officialSession') return Response.json({ prices: [nestle], issues: [] })
    if (action === 'sessionGroup')
      return Response.json([
        {
          code: 'PRY.MI',
          bars: [
            { date: prior, close: 90 },
            { date, close: 99 },
          ],
        },
      ])
    calls.push([url, action, String(trade), ...codes.sort()])
    const code = 'RRU.F',
      isin = 'GB00B63H8491',
      source = 'SIX'
    return Response.json([
      {
        code,
        isin,
        ...(trade
          ? { tick: { code, source, isin, session: 'open', price: 110, timestamp: now, previous: null } }
          : { bars: [{ date: prior, close: 100, source, isin }] }),
      },
    ])
  })
  const data = await recoverSession(request)
  assert.deepEqual(calls, [
    ['/api/research', 'sixSessionGroup', 'true', 'RRU.F'],
    ['/api/research', 'sixSessionGroup', 'false', '1NESN.MI', 'RRU.F'],
  ])
  const result = sessionReport(book, stats, mapping, data, now)
  assert.equal(result.moves.get('F:RR')?.source, 'SIX · rif. SIX')
  assert.equal(result.moves.get('BIT:PRY')?.source, 'Chiusura EODHD')
  assert.equal(result.observations.get('BIT:1NESN')?.priorTrade?.price, 93)
  assert.equal(result.tradeComparisons.get('BIT:1NESN'), (95 / 93 - 1) * 100)
  const live = Date.parse(date + 'T15:30Z')
  assert.equal(sessionReport(book, stats, mapping, data, live).tradeComparisons.size, 0)
  const confirmed = {
    ...data,
    bars: {
      ...data.bars,
      '1NESN.MI': [
        { date: prior, close: 93 },
        { date, close: 96 },
      ],
    },
  }
  assert.equal(sessionReport(book, stats, mapping, confirmed, now).tradeComparisons.size, 0)
  assert.equal(result.amount, null)
  assert.equal(result.moves.size, 2)
  assert.equal(sessionReport(book, stats, mapping, data, now + 900001).moves.size, 1)
})

test('Seduta · prezzo singolo visibile fuori totale; nessun confronto tra scambi di date non consecutive', async (t) => {
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body))
    if (action === 'officialSession')
      return Response.json({ prices: [{ ...nestle, priorTrade: nestle.trade }], issues: [] })
    if (action === 'eulerSessionGroup')
      return Response.json([
        { code: 'PRY.MI', bars: [{ date: prior, close: 99, source: 'Eulerpool', isin: 'IT0004176001' }] },
      ])
    if (action === 'sessionGroup') return Response.json([{ code: 'PRY.MI', bars: [{ date, close: 104 }] }])
    return Response.json({ quotes: [] })
  })
  const data = await recoverSession({ ...request, euler: true, six: false })
  const result = sessionReport(book, stats, mapping, data, now)
  assert.equal(result.moves.size, 0)
  assert.equal(result.standalone.get('BIT:PRY')?.price, 104)
  assert.equal(result.observations.get('BIT:1NESN')?.priorTrade, undefined)
  assert.equal(result.tradeComparisons.size, 0)
})

test('SIX · gruppo limitato alle sole sedi europee e senza quantità o costi', async () => {
  for (const codes of [
    ['AMD.US'],
    ['PRY.MI', 'PRY.MI'],
    ['PRY'],
    [],
    [null],
    Array.from({ length: 6 }, (_, i) => `${i}.MI`),
  ]) {
    const res = await POST(
      new Request('https://localhost/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ action: 'sixSessionGroup', trade: false, codes }),
      }),
    )
    assert.equal(res.status, 400)
  }
})
