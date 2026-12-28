import assert from 'node:assert/strict'
import test from 'node:test'
import { POST } from '../api/market.ts'
import { marketQuery, parseHistory, parseListings, parseUsage } from '../server/eod.ts'
import { monthsBefore, trace } from '../src/priceHistory.ts'

const bar = (date: string, adjusted: number, volume: number | null = 100) => ({
  date,
  adjusted,
  close: 200,
  volume,
})

test('storico: riordina e distingue chiusura, rettificata, volume nullo e volume zero', () => {
  const raw = { date: '2024-02-29', adjusted_close: '100', close: 200, volume: 0 }
  assert.deepEqual(
    parseHistory(
      [
        raw,
        { ...raw, date: '2024-02-30' },
        { ...raw, date: '2024-02-28', adjusted_close: 80, volume: -1 },
        { ...raw, date: '2024-02-27', adjusted_close: null },
        { ...raw, date: '2024-03-01' },
        raw,
      ],
      '2024-02-01',
      '2024-02-29',
    ),
    [bar('2024-02-28', 80, null), bar('2024-02-29', 100, 0)],
  )
  assert.throws(() => parseHistory({}, '', ''))
  assert.equal(monthsBefore('2024-03-31', 1), '2024-02-29')
  assert.equal(monthsBefore('2024-02-29', 12), '2023-02-28')
})

test('rendimenti rettificati a date comuni, senza riempire festivi o anticipare i massimi', () => {
  const a = [100, 200, 50, 150, 300].map((n, i) => bar(`2026-02-0${i + 1}`, n))
  const b = [bar('2026-02-02', 40), bar('2026-02-04', 60), bar('2026-02-05', 80)]
  const points = trace(a, b, 3)
  assert.deepEqual(
    points.map((p) => p.change),
    [0, -25, 50],
  )
  assert.deepEqual(
    points.map((p) => p.comparison),
    [0, 50, 100],
  )
  assert.deepEqual(
    points.map((p) => p.drawdown),
    [0, -25, 0],
  )
  assert.equal(points.at(-1)?.loss, -25)
  assert.equal(trace(a, undefined, 3).at(-1)?.loss, -75)
  assert.equal(trace(a, [], 3).length, 0)
  assert.equal(trace([], b, 3).length, 0)
})

test('volume relativo sulle 20 sedute precedenti del titolo, non del confronto', () => {
  const a = Array.from({ length: 21 }, (_, i) => bar(`2026-02-${String(i + 1).padStart(2, '0')}`, 42))
  a[20].volume = 250
  assert.equal(trace(a, [a[0], a[20]], 1)[1].relativeVolume, 2.5)
  assert.equal(trace(a, undefined, 1)[19].relativeVolume, null)
  a[10].volume = null
  assert.equal(trace(a, undefined, 1)[20].relativeVolume, null)
})

test('quota: conserva solo i contatori con la loro data, scarta i dati personali', () => {
  assert.deepEqual(
    parseUsage({
      apiRequests: '0',
      dailyRateLimit: '100000',
      apiRequestsDate: '2025-02-28',
      email: 'ignored',
      apiToken: 'ignored',
      subscriptionMode: 'ignored',
    }),
    { used: 0, limit: 100000, date: '2025-02-28' },
  )
  assert.throws(() => parseUsage({ status: 'error' }))
  assert.throws(() => parseUsage({ apiRequests: -1, dailyRateLimit: 1000 }))
})

test('ricerca: mantiene distinti i listini dello stesso ISIN, esclude sedi o valute non gestite', async (t) => {
  const item = { Name: 'Example', ISIN: 'US0378331005', Code: 'ABC', Exchange: 'US', Currency: 'USD' }
  assert.deepEqual(
    parseListings([
      item,
      item,
      { ...item, Exchange: 'MI', Currency: 'EUR' },
      { ...item, Exchange: 'LSE' },
      { ...item, Exchange: 'F' },
      { ...item, Code: '../user' },
    ]),
    [
      { name: 'Example', code: 'ABC.US', currency: 'USD', isin: item.ISIN },
      { name: 'Example', code: 'ABC.MI', currency: 'EUR', isin: item.ISIN },
    ],
  )
  const env = { ...process.env }
  t.after(() => {
    process.env = env
  })
  process.env.EODHD_API_TOKEN = 'fixture'
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const target = new URL(url)
    assert.equal(target.pathname, '/api/search/A%20%26%20B')
    assert.equal(target.searchParams.get('type'), 'stock')
    return Response.json([item])
  })
  for (const query of ['.', '..', 'A/B', 'A?foo', 'A'.repeat(61)]) {
    assert.equal(marketQuery({ action: 'lookup', query }), null)
  }
  assert.deepEqual(await marketQuery({ action: 'lookup', query: 'A & B' }), parseListings([item]))
  assert.equal(mock.mock.callCount(), 1)
})

test('storico: richiesta delimitata, errori sanificati, cache dei successi e nessun segreto negli URL', async (t) => {
  const env = { ...process.env }
  t.after(() => {
    process.env = env
  })
  process.env.EODHD_API_TOKEN = ' fixture-token '
  const data = { action: 'history', code: 'ABC.US', from: '1800-01-01', price: 123, shares: 458 }
  const send = () =>
    POST(
      new Request('http://localhost/api/market', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    )
  let attempts = 0
  const requests: URL[] = []
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(new URL(url))
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer fixture-token')
    if (!attempts++) return new Response('private provider details', { status: 401 })
    return Response.json([{ date: requests.at(-1)!.searchParams.get('to'), adjusted_close: 23 }])
  })
  for (const action of ['history', 'session', 'catalysts']) {
    assert.equal(marketQuery({ action, code: '../user' }), null)
    assert.equal(marketQuery({ action, code: 'ABC.CC' }), null)
  }
  const denied = await send()
  assert.equal(denied.status, 401)
  const message = await denied.text()
  assert.match(message, /chiave/)
  assert.doesNotMatch(message, /private|fixture/)
  const results = await Promise.all([send(), send()])
  for (const response of results) assert.equal((await response.json())[0].adjusted, 23)
  assert.equal(mock.mock.callCount(), 2)
  const url = requests[0]
  assert.equal(url.origin + url.pathname, 'https://eodhd.com/api/eod/ABC.US')
  assert.deepEqual([...url.searchParams.keys()].sort(), ['fmt', 'from', 'order', 'period', 'to'])
  assert.equal(url.searchParams.get('from'), monthsBefore(url.searchParams.get('to')!, 62))
})

test('seduta: bastano le chiusure grezze, date duplicate escluse e nessun campo aggiuntivo', async (t) => {
  const env = { ...process.env }
  t.after(() => {
    process.env = env
  })
  process.env.EODHD_API_TOKEN = 'fixture-token'
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const params = new URL(url).searchParams
    assert.equal(params.get('from'), monthsBefore(params.get('to')!, 1))
    return Response.json([
      { date: params.get('to'), close: 15, volume: 202 },
      { date: params.get('from'), close: 11 },
      { date: params.get('from'), close: 12 },
    ])
  })
  const query = { action: 'session', code: 'TEST.PA' }
  const result = await marketQuery(query)
  const params = new URL(String(mock.mock.calls[0].arguments[0])).searchParams
  assert.deepEqual(result, [
    { date: params.get('from'), close: null },
    { date: params.get('to'), close: 15 },
  ])
  await marketQuery(query)
  assert.equal(mock.mock.callCount(), 1)
})
