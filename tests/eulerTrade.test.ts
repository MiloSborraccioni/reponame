import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { POST } from '../api/market.ts'
import { eulerDirectory } from '../server/directory.ts'
import { EulerError, eulerTrade, eulerLatest } from '../server/eulerpool.ts'

const now = Date.parse('2026-05-18T14:15:00Z')
const us = { ticker: 'AAPL', source: 'live', price: 123.45, ts: now }
const eu = { ticker: 'SAP.DE', source: 'eulerpool-realtime', price: 50, currency: 'EUR', ts: now }

function fixture(t: TestContext) {
  const original = process.env
  process.env = { EULERPOOL_API_TOKEN: 'synthetic' }
  t.after(() => {
    process.env = original
  })
  const mock = { now, data: us as unknown, status: 200, calls: [] as { url: string; init: RequestInit }[] }
  t.mock.method(Date, 'now', () => mock.now)
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    mock.calls.push({ url, init })
    return Response.json(mock.data, { status: mock.status })
  })
  return mock
}

test('Latest senza valuta: solo indicazione da catalogo, con età alla verifica e ticker nativo', async (t) => {
  const mock = fixture(t)
  for (const [code, ticker, age] of [
    ['PRY.MI', 'PRY.MI', 924],
    ['SAP.XETRA', 'SAP.DE', 1163],
    ['ASML.AS', 'ASML.AS', 961],
  ] as const) {
    mock.data = { [ticker]: { ticker, timestamp: now / 1000 - age, price: 12.34 } }
    const snapshot = await eulerLatest(code)
    assert.equal(snapshot.ticker, ticker)
    assert.equal(snapshot.currency, 'EUR')
    assert.equal(snapshot.currencyConfirmed, false)
    assert.equal(snapshot.checkedAt - snapshot.timestamp, age * 1000)
    assert.equal(snapshot.delayed, true)
    assert.equal(snapshot.price, 12.34)
    assert.equal('session' in snapshot, false)
  }
})

test('Latest rifiuta listino predefinito, identità dubbie, prezzi e timestamp non validi', async (t) => {
  const mock = fixture(t)
  const quote = { ticker: 'SAP.DE', timestamp: now / 1000, price: 1, currency: 'EUR' }
  mock.data = { SAP: quote }
  await assert.rejects(eulerLatest('SAP.XETRA'), /listino/)
  for (const patch of [
    { ticker: 'SAP' },
    { currency: null },
    { currency: '' },
    { currency: undefined, ticker: 'SAP.F' },
    { currency: undefined, mic: 'XFRA' },
    { currency: 'USD' },
    { venue: 'XFRA' },
    { isin: 'US0378331005' },
    { timestamp: now },
    { timestamp: now / 1000 + 1 },
    { price: -1 },
    { price: '12' },
  ]) {
    mock.data = { 'SAP.DE': { ...quote, ...patch } }
    await assert.rejects(eulerLatest('SAP.XETRA'), EulerError)
  }
  mock.data = { 'SAP.DE': quote }
  assert.equal((await eulerLatest('SAP.XETRA')).delayed, false)
})

test('ultimo scambio USA: una richiesta privata per volta, senza cache né chiusura di ripiego', async (t) => {
  const mock = fixture(t)
  const body = { action: 'eulerTrade', code: 'AAPL.US' }
  const post = (input: unknown, site = 'same-origin') =>
    POST(
      new Request('http://localhost/api/market', {
        method: 'POST',
        headers: { 'sec-fetch-site': site, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    )
  assert.equal((await post(body, 'cross-site')).status, 403)
  for (const input of [
    { ...body, code: 'SAP.DE' },
    { ...body, code: 'NXUNKNOWN.MI' },
    { ...body, price: 1 },
  ])
    assert.equal((await post(input)).status, 400)
  const directory = eulerDirectory('US')
  const item = directory.get(body.code)!
  const invalid = t.mock.method(directory, 'get', () => ({ ...item, isin: 'invalid' }))
  assert.equal((await post(body)).status, 400)
  invalid.mock.restore()
  assert.equal(mock.calls.length, 0)
  for (const data of [
    { ...us, feed: 'US.SAMPLE', previous_close: 123 },
    { ticker: 'AAPL', source: 'eulerpool', price: 130, timestamp: now / 1000 },
  ]) {
    mock.data = data
    const res = await post(body)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await res.json(), {
      code: body.code,
      source: 'Eulerpool',
      price: data.price,
      isin: item.isin,
      timestamp: now,
      previous: null,
      session: 'open',
    })
  }
  mock.data = { ...us, source: 'eulerpool-daily-close' }
  const daily = await post(body)
  assert.equal(daily.status, 422)
  assert.match((await daily.json()).error, /chiusura giornaliera.*intraday/)
  mock.data = { error: 'Bearer synthetic' }
  mock.status = 429
  const denied = await post(body)
  assert.equal(denied.status, 429)
  assert.doesNotMatch(await denied.text(), /synthetic/)
  delete process.env.EULERPOOL_API_TOKEN
  assert.equal((await post(body)).status, 503)
  assert.equal(mock.calls.length, 4)
  for (const { url, init } of mock.calls) {
    assert.equal(url, 'https://api.eulerpool.com/api/1/market/last-trade/AAPL')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer synthetic')
  }
})

test('solo fonte intraday e ticker nativo coerenti con il catalogo e con tutti gli identificativi', async (t) => {
  const mock = fixture(t)
  const item = eulerDirectory('XETRA').get('SAP.XETRA')!
  mock.data = { ...eu, isin: item.isin, mic: 'XETR', code: 'SAP.XETRA' }
  const quote = await eulerTrade('SAP.XETRA')
  assert.equal(quote.isin, item.isin)
  assert.equal(quote.session, 'open')
  assert.ok(mock.calls[0].url.endsWith('/market/last-trade/SAP.DE'))
  for (const patch of [
    { ticker: 'SAP', isin: item.isin, mic: 'XETR' },
    { ticker: 'SAP.F' },
    { ticker: undefined, symbol: 'SAP.DE' },
    { symbol: 'SAP' },
    { code: 'SAP.F' },
    { mic: 'XFRA' },
    { exchange: 'XFRA' },
    { venue: 'F' },
    { isin: 'US0378331005' },
    { currency: undefined },
    { currency: 'USD' },
    { source: 'live' },
    { source: 'eulerpool' },
    { feed: 'US.SAMPLE' },
    { session: 'unknown' },
    { session: 'extended-hours' },
  ]) {
    mock.data = { ...eu, ...patch }
    await assert.rejects(eulerTrade('SAP.XETRA'), EulerError)
  }
  for (const patch of [
    { source: undefined },
    { source: 'other' },
    { source: 'eulerpool-realtime' },
    { ticker: 'AAPL.US' },
    { feed: 'other' },
    { currency: 'EUR' },
    { mic: 'XNYS' },
    { price: '25' },
    { price: 0 },
    { price: 1e13 },
  ]) {
    mock.data = { ...us, ...patch }
    await assert.rejects(eulerTrade('AAPL.US'), EulerError)
  }
})

test('scambio: secondi e millisecondi concordi, massimo 15 minuti e tolleranza futura di 3 secondi', async (t) => {
  const mock = fixture(t)
  for (const ts of [now - 900000, now - 123, now + 3000]) {
    mock.data = { ...us, timestamp: Math.floor(ts / 1000), ts }
    assert.equal((await eulerTrade('AAPL.US')).timestamp, ts)
  }
  for (const patch of [
    { ts: now - 900001 },
    { ts: now + 3001 },
    { ts: now / 1000 },
    { ts: now + 0.5 },
    { ts: undefined },
    { ts: undefined, timestamp: now },
    { ts: String(now), timestamp: now / 1000 },
    { timestamp: String(now / 1000) },
    { timestamp: now / 1000 - 1 },
  ]) {
    mock.data = { ...us, ...patch }
    await assert.rejects(eulerTrade('AAPL.US'), EulerError)
  }
})

test('orario dello scambio a New York: ora legale, pre e post mercato, seduta ridotta', async (t) => {
  const mock = fixture(t)
  for (const [time, session] of [
    ['2026-01-12T14:29:59Z', 'extended-hours'],
    ['2026-01-12T14:30:00Z', 'open'],
    ['2026-03-16T13:30:00Z', 'open'],
    ['2026-05-18T19:59:59Z', 'open'],
    ['2026-05-18T20:00:00Z', 'extended-hours'],
    ['2026-11-27T18:00:00Z', 'extended-hours'],
  ]) {
    const ts = Date.parse(time)
    mock.now = ts + 10000
    mock.data = { ...us, ts }
    assert.equal((await eulerTrade('AAPL.US')).session, session)
  }
  mock.now = now
  for (const patch of [{ session: 'extended-hours' }, { marketState: 'POST' }, { extended_hours: true }]) {
    mock.data = { ...us, ...patch }
    assert.equal((await eulerTrade('AAPL.US')).session, 'extended-hours')
  }
  for (const ts of [Date.parse('2026-05-18T16:00Z'), Date.parse('2026-05-17T13:00Z')]) {
    mock.now = ts
    mock.data = { ...eu, ts }
    await assert.rejects(eulerTrade('SAP.XETRA'), /Seduta/)
  }
})
