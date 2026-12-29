import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { POST } from '../api/market.ts'
import { closingFx, ProviderError } from '../server/eod.ts'

const date = '2026-05-18'
const bar = { date, close: '1.125', adjusted_close: 1.9 }

function fixture(t: TestContext) {
  const env = process.env
  process.env = { EODHD_API_TOKEN: 'synthetic' }
  t.after(() => {
    process.env = env
  })
  const state = {
    now: `${date}T21:15Z`,
    calls: [] as { url: string; init: RequestInit }[],
    respond: () => Response.json([bar]),
  }
  t.mock.method(Date, 'now', () => Date.parse(state.now))
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    state.calls.push({ url, init })
    return state.respond()
  })
  return state
}

const send = (extra = {}, site = 'same-origin') =>
  POST(
    new Request('http://localhost/api/market', {
      method: 'POST',
      headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'closingFx', ...extra }),
    }),
  )

test('alle 17:15 di New York: solo chiusura grezza in USD per EUR, senza timestamp o altri dati', async (t) => {
  const state = fixture(t)
  const response = await send()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), { date, rate: 1.125 })
  assert.equal(state.calls.length, 1)
  const { url, init } = state.calls[0]
  assert.equal(
    url,
    `https://eodhd.com/api/eod/EURUSD.FOREX?from=${date}&to=${date}&period=d&order=a&fmt=json`,
  )
  assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer synthetic')
  assert.equal(init.cache, 'no-store')
  assert.equal(init.redirect, 'error')
})

test('nessuna interrogazione a mercato aperto o fra chiusura azionaria e fine giornata FX', async (t) => {
  const state = fixture(t)
  for (state.now of [
    '2026-05-18T13:30Z',
    '2026-05-18T19:59Z',
    '2026-05-18T20:00Z',
    '2026-05-18T21:14:59Z',
    '2026-11-27T18:00Z', // seduta ridotta dopo Thanksgiving
    '2026-11-27T22:14:59Z',
  ])
    assert.equal((await send()).status, 502)
  assert.equal(state.calls.length, 0)
})

test('ultima seduta USA esatta anche in inverno, nel fine settimana, nei festivi e prima dell’apertura', async (t) => {
  const state = fixture(t)
  for (const [now, expected] of [
    ['2026-11-27T22:15Z', '2026-11-27'],
    ['2026-11-28T15:00Z', '2026-11-27'],
    ['2026-11-30T14:29Z', '2026-11-27'],
    ['2026-12-25T17:00Z', '2026-12-24'],
  ]) {
    state.now = now
    state.respond = () => Response.json([{ date: expected, code: 'EURUSD.FOREX', close: 1.2, final: true }])
    assert.deepEqual(await closingFx(), { date: expected, rate: 1.2 })
    const params = new URL(state.calls.pop()!.url).searchParams
    assert.equal(params.get('from'), expected)
    assert.equal(params.get('to'), expected)
  }
})

test('se apre il mercato durante il recupero, la chiusura non è più utilizzabile', async (t) => {
  const state = fixture(t)
  state.now = '2026-05-19T13:29:59Z'
  state.respond = () => {
    state.now = '2026-05-19T13:30Z'
    return Response.json([bar])
  }
  assert.equal((await send()).status, 502)
  assert.equal(state.calls.length, 1)
})

test('nessuna stima, rettifica sostitutiva, data diversa, riga ambigua o coppia invertita', async (t) => {
  const state = fixture(t)
  const invalid = [
    null,
    bar,
    [],
    [null],
    [bar, bar],
    [bar, { ...bar, close: 1.15 }],
    [bar, { ...bar, final: false }],
    [bar, { ...bar, date: '2026-05-15' }],
    ...[
      { date: '2026-05-15' },
      { date: '2026-05-19' },
      { date: `${date}T00:00Z` },
      { timestamp: Date.parse('2026-05-15') },
      { period: 'w' },
      { final: false },
      { final: 'true' },
      { final: true, is_final: false },
      { provisional: true },
      { adjusted: true },
      { status: 'preliminary' },
      { estimated: true },
      { is_forecast: 1 },
      { code: 'USDEUR.FOREX' },
      { code: 'EURUSD.FOREX', symbol: 'GBPUSD' },
      { exchange: 'US' },
      { currency: 'EUR' },
      { base: 'USD', quote: 'EUR' },
      ...[undefined, null, '0x1', 'Infinity', '1,25', {}, [1], true, -1, 0, 0.099, 10.01].map((close) => ({
        close,
      })),
    ].map((patch) => [{ ...bar, ...patch }]),
  ]
  for (const data of invalid) {
    state.respond = () => Response.json(data)
    await assert.rejects(closingFx(), (e) => e instanceof ProviderError && e.status === 422)
  }
  assert.equal(state.calls.length, invalid.length)
})

test('stessi vincoli di accesso, payload, quota e dinieghi del mercato; nessun dettaglio del provider', async (t) => {
  const state = fixture(t)
  state.now = '2026-12-28T23:00Z'
  assert.equal((await send({}, 'cross-site')).status, 403)
  for (const extra of [{ code: 'EURUSD.FOREX' }, { date }, { token: 'x' }, { x: 'x'.repeat(2048) }])
    assert.equal((await send(extra)).status, 400)
  delete process.env.EODHD_API_TOKEN
  assert.equal((await send()).status, 503)
  assert.equal(state.calls.length, 0)
  process.env.EODHD_API_TOKEN = 'synthetic'
  for (const status of [401, 402, 403, 429, 404]) {
    state.respond = () => new Response('private-provider-data', { status })
    const response = await send()
    assert.equal(response.status, status === 404 ? 502 : status)
    assert.doesNotMatch(await response.text(), /synthetic|private-provider-data/)
  }
  assert.equal(state.calls.length, 5)
  state.now = '2026-12-28T23:01Z'
  state.respond = () => Response.json([])
  for (let i = 0; i < 20; i++) assert.equal((await send()).status, 502)
  assert.equal((await send()).status, 429)
  assert.equal(state.calls.length, 25)
})
