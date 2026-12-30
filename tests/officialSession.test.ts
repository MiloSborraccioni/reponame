import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { POST } from '../api/market.ts'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { feedMapping } from '../src/market.ts'
import type { OfficialPrice } from '../src/official.ts'
import { sessionReport, withSession } from '../src/session.ts'
import { recoverSession } from '../src/sessionRecovery.ts'

const book = makeBook(
  readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price
ABJ;ABB;ETR;Industria;EUR;2;70;90
1NESN;Nestlé;BIT;Alimentari;EUR;1;70;90
RR;Rolls-Royce Holdings;F;Industria;EUR;1;70;90
PRY;Prysmian;BIT;Industria;EUR;1;70;90`),
  1.1,
  '2026-12-01',
  '2026-12-01',
  false,
)
const stats = analyze(book)
const mapping = feedMapping(book)
const positions = new Map(stats.rows.map((row) => [mapping[row.id], row]))
const now = Date.parse('2026-12-28T19:40:00Z')
const abb: OfficialPrice = {
  code: 'ABJ.XETRA',
  source: 'Deutsche Börse',
  isin: 'CH0012221716',
  auctions: [
    { timestamp: Date.parse('2026-12-23T16:35:55Z'), price: 75.9 },
    { timestamp: Date.parse('2026-12-28T16:35:47Z'), price: 76.28 },
  ],
}
const nestle: OfficialPrice = {
  code: '1NESN.MI',
  source: 'Euronext',
  isin: 'CH0038863350',
  trade: { timestamp: Date.parse('2026-12-28T15:41:32Z'), price: 94.75 },
}
const rolls: OfficialPrice = {
  code: 'RRU.F',
  source: 'Deutsche Börse',
  isin: 'GB00B63H8491',
  trade: { timestamp: Date.parse('2026-12-28T13:26:49Z'), price: 17.84 },
  book: {
    timestamp: Date.parse('2026-12-28T19:20:00Z'),
    bid: 17.904,
    ask: 18.26,
  },
}
const request = {
  positions,
  ticks: [],
  euler: false,
  eod: false,
  needFx: false,
  signal: new AbortController().signal,
}

function snapshot(t: TestContext, prices: OfficialPrice[]) {
  t.mock.method(Date, 'now', () => now)
  const calls: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)))
    return Response.json({ prices, issues: [] })
  })
  return calls
}

test('senza chiavi: solo aste Xetra nella variazione, scambi e book differiti restano informativi', async (t) => {
  const calls = snapshot(t, [abb, nestle, rolls])
  const data = await recoverSession(request)
  assert.deepEqual(calls, [{ action: 'officialSession', codes: [...positions.keys()] }])
  const r = sessionReport(book, stats, mapping, data, now)
  assert.equal(r.moves.size, 1)
  assert.equal(r.moves.get('ETR:ABJ')?.change.toFixed(2), '0.50')
  assert.equal(r.partial?.amount.toFixed(2), '0.76')
  assert.equal(r.amount, null)
  assert.equal(withSession(stats, r).nav, stats.nav)
  assert.equal(r.observations.get('BIT:1NESN')?.trade?.price, 94.75)
  assert.equal(r.lastTrades.get('BIT:1NESN')?.price, 94.75)
  assert.equal(r.lastTrades.size, 1)
  assert.equal(r.observations.get('F:RR')?.book?.bid, 17.904)
  assert.equal(r.observations.get('F:RR')?.trade?.price, 17.84)
  assert.match(r.gaps.get('F:RR')!, /Denaro e lettera.*nessuno scambio/)
  assert.match(r.gaps.get('BIT:1NESN')!, /manca il riferimento/)
  assert.equal(data.ticks.length, 0)
  const next = sessionReport(book, stats, mapping, data, Date.parse('2026-12-29T10:00Z'))
  assert.equal(next.observations.size, 0)
  assert.equal(next.lastTrades.size, 0)
  assert.equal(next.moves.size, 0)
})

test('solo un file sostitutivo della seduta può ritirare la stima già ricevuta', async (t) => {
  const replacement = { ...nestle, trade: undefined, noTradeDate: '2026-12-28' }
  const prices = [replacement]
  snapshot(t, prices)
  assert.equal((await recoverSession(request)).official[nestle.code].noTradeDate, '2026-12-28')
  replacement.noTradeDate = '2026-12-23'
  assert.equal((await recoverSession(request)).official[nestle.code], undefined)
  prices.length = 0
  assert.equal((await recoverSession(request)).official[nestle.code], undefined)
})

test('nessuna sostituzione per sede, ISIN o data errati, book invertito o asta duplicata', async (t) => {
  snapshot(t, [
    { ...abb, auctions: [...abb.auctions!, abb.auctions![0]] },
    {
      ...rolls,
      trade: { timestamp: now + 1, price: 10 },
      book: { bid: 19, ask: 18, timestamp: now },
    },
    { ...nestle, source: 'Deutsche Börse' },
  ])
  const data = await recoverSession(request)
  const r = sessionReport(book, stats, mapping, data, now)
  assert.equal(r.observations.size, 0)
  assert.equal(r.moves.size, 0)
  const conflict = new Map(positions)
  conflict.set(abb.code, { ...positions.get(abb.code)!, isin: nestle.isin })
  assert.deepEqual((await recoverSession({ ...request, positions: conflict })).conflicts, [abb.code])
})

test('senza ISIN locale, due fornitori discordanti non producono una variazione né un totale', async (t) => {
  const { code } = rolls
  const trade = { timestamp: now - 60000, price: 100 }
  const row = positions.get(code)!
  assert.ok(!row.isin)
  const reference = { date: '2026-12-23', source: 'Eulerpool' as const, isin: abb.isin, close: 10 }
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    if (body.action === 'officialSession') return Response.json({ prices: [{ ...rolls, trade }], issues: [] })
    return Response.json([
      { code, isin: abb.isin, ...(body.trade ? { issue: 'assente' } : { bars: [reference] }) },
    ])
  })
  const data = await recoverSession({ ...request, positions: new Map([[code, row]]), euler: true })
  assert.deepEqual(data.conflicts, [code])
  // An official-only update can also arrive separately from earlier references.
  const merged = sessionReport(
    book,
    stats,
    mapping,
    {
      bars: { [code]: [reference] },
      ticks: [{ ...trade, code, previous: null, isin: rolls.isin, source: 'Deutsche Börse' }],
    },
    now,
  )
  assert.match(merged.gaps.get(row.id)!, /ISIN/)
  assert.equal(merged.moves.size, 0)
  assert.equal(merged.partial, null)
  assert.equal(merged.amount, null)
})

test('lo scambio ufficiale rispetta il limite di 15 minuti; un book recente non lo prolunga', async (t) => {
  snapshot(t, [
    {
      ...rolls,
      trade: { timestamp: now - 900000, price: 18 },
      book: { ...rolls.book!, timestamp: now },
    },
  ])
  const data = await recoverSession(request)
  data.bars[rolls.code] = [{ date: '2026-12-23', close: 17 }]
  const report = (at: number) => sessionReport(book, stats, mapping, data, at)
  assert.equal(report(now).moves.get('F:RR')?.price, 18)
  assert.equal(report(now + 1).moves.size, 0)
  assert.ok(report(now + 1).observations.get('F:RR')?.book)
})

test('endpoint privato: solo codici ammessi, gruppo limitato e nessun dato personale', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', () => assert.fail())
  const send = (codes: unknown, extra = {}, site = 'same-origin') =>
    POST(
      new Request('http://localhost/api/market', {
        method: 'POST',
        headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'officialSession', codes, ...extra }),
      }),
    )
  for (const codes of [
    null,
    [],
    ['AMD.US'],
    ['ABJ.XETRA', 'ABJ.XETRA'],
    ['../PRY.MI'],
    Array.from({ length: 16 }, (_, i) => `${i}.MI`),
  ])
    assert.equal((await send(codes)).status, 400)
  assert.equal((await send(['PRY.MI'], { quantity: 1 })).status, 400)
  assert.equal((await send(['PRY.MI'], {}, 'cross-site')).status, 403)
  assert.equal(calls.mock.callCount(), 0)
})

test('un errore sui file non invalida le chiusure già ricevute dagli abbonamenti', async (t) => {
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body))
    if (action === 'officialSession')
      return Response.json({ error: 'Temporaneamente non disponibile' }, { status: 502 })
    return Response.json([
      {
        code: abb.code,
        isin: abb.isin,
        bars: [
          { date: '2026-12-23', close: 75.9 },
          { date: '2026-12-28', close: 76.28 },
        ],
      },
    ])
  })
  const data = await recoverSession({
    ...request,
    eod: true,
    positions: new Map([[abb.code, positions.get(abb.code)!]]),
  })
  const report = sessionReport(book, stats, mapping, data, now)
  assert.match(data.issue, /Listini/)
  assert.equal(report.moves.get('ETR:ABJ')?.source, 'Chiusura EODHD')
})
