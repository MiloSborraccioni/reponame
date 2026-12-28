import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { EulerError, eulerQuery } from '../server/eulerpool.ts'

const day = '2026-05-18'
const candle = { date: day, final: true, currency: 'EUR', adjusted_close: 80, close: 100, volume: 0 }
const history = (code: string) => eulerQuery({ action: 'eulerHistory', code })

function fixture(t: TestContext) {
  const original = process.env
  process.env = { EULERPOOL_API_TOKEN: 'synthetic', EODHD_API_TOKEN: 'synthetic' }
  t.after(() => {
    process.env = original
  })
  const mock = {
    now: Date.parse(day + 'T10:00:00Z'),
    calls: [] as string[],
    data: [candle] as unknown,
    status: 200,
  }
  t.mock.method(Date, 'now', () => mock.now)
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    mock.calls.push(url)
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer synthetic')
    const data = typeof mock.data === 'function' ? mock.data(url) : mock.data
    return Response.json(data, { status: mock.status })
  })
  return mock
}

test('storico: solo codici europei univoci del catalogo, senza parametri aggiuntivi', async (t) => {
  const mock = fixture(t)
  for (const code of ['SAP.DE', 'sap.xetra', 'SAP.XETRA ', 'AAPL.US', 'ASML.PA', 'NXUNKNOWN.MI', '../'])
    await assert.rejects(history(code), { status: 400 })
  await assert.rejects(eulerQuery({ action: 'eulerHistory', code: 'SAP.XETRA', range: '1m' }), {
    status: 400,
  })
  delete process.env.EULERPOOL_API_TOKEN
  await assert.rejects(history('SAP.XETRA'), { status: 503 })
  assert.equal(mock.calls.length, 0)
})

test('una richiesta 5y condivisa per simbolo nativo, distinta da 1m e dalle altre sedi dello stesso ISIN', async (t) => {
  const mock = fixture(t)
  const code = 'SAP.XETRA'
  const isin = 'DE0007164600'
  const expected = {
    code,
    isin,
    currency: 'EUR',
    basis: 'adjusted',
    history: [{ date: day, adjusted: 80, close: 100, volume: 0 }],
  }
  mock.data = [{ ...candle, isin, ticker: 'SAP.DE', code, mic: 'XETR', exchange: 'DE', market: 'XETRA' }]
  assert.deepEqual(await Promise.all([history(code), history(code)]), [expected, expected])
  mock.data = [{ ...candle, ticker: 'SAP.F', isin, mic: 'XFRA', adjusted_close: 71 }]
  const frankfurt = await history('SAP.F')
  assert.ok('basis' in frankfurt && frankfurt.basis === 'adjusted')
  assert.equal(frankfurt.history[0].adjusted, 71)
  assert.deepEqual(await history(code), expected)
  const root = 'https://api.eulerpool.com/api/1/equity/'
  assert.deepEqual(mock.calls, [root + 'candles/SAP.DE?range=5y', root + 'candles/SAP.F?range=5y'])

  const prices = ['11', '12', '13', '14', '15', '18'].map((d) => ({
    ...candle,
    date: '2026-05-' + d,
    adjusted_close: 93,
  }))
  const metrics = { isin, currency: 'EUR', valuation: { marketCap: 600 }, perShare: { eps: 8 } }
  mock.data = (url: string) => (url.includes('/metrics/') ? metrics : prices)
  const screen = await eulerQuery({ action: 'eulerScreen', code })
  assert.ok('price' in screen && screen.price === 93)
  assert.deepEqual(await history(code), expected)
  assert.deepEqual(mock.calls.slice(2), [root + 'metrics/' + isin, root + 'candles/SAP.DE?range=1m'])
  mock.now += 900_000
  mock.data = [candle]
  assert.deepEqual(await history(code), expected)
  assert.equal(mock.calls.length, 5)
})

test('cinque anni in ordine crescente: niente stime, prezzi di ripiego o date duplicate', async (t) => {
  const mock = fixture(t)
  mock.data = [
    { ...candle, date: '2026-05-04', adjusted_close: '12', close: null },
    { ...candle, date: '2021-05-17', adjusted_close: null },
    { ...candle, date: '2026-05-05', final: 'true' },
    { ...candle, date: '2026-05-06', is_estimate: 'YES', adjusted_close: null },
    { ...candle, date: '2026-05-07', status: 'forecast' },
    { ...candle, date: '2026-05-08', adjusted_close: null, close: -1 },
    { ...candle, date: '2026-05-11', adjusted_close: 0, close: '12' },
    { ...candle, date: '2026-05-12', adjusted_close: 1e13, close: 1e13 },
    { ...candle, date: '2026-05-13', adjusted_close: null },
    { ...candle, date: '2026-05-14', final: false },
    { ...candle, date: '2026-05-15', final: false, adjusted_close: null },
    { ...candle, date: '2026-05-14' },
    { ...candle, date: '2026-05-13', adjusted_close: 47 },
    { ...candle, timestamp: Date.parse(day), volume: 900 },
    { ...candle, date: undefined, timestamp: Date.parse('2024-02-29'), close: -1, volume: -1 },
    { ...candle, date: '2021-05-18', close: undefined, volume: undefined },
  ]
  assert.deepEqual(await history('1ABB.MI'), {
    code: '1ABB.MI',
    isin: 'CH0012221716',
    currency: 'EUR',
    basis: 'adjusted',
    history: [
      { date: '2021-05-18', adjusted: 80, close: null, volume: null },
      { date: '2024-02-29', adjusted: 80, close: null, volume: null },
      { date: day, adjusted: 80, close: 100, volume: 900 },
    ],
  })
  assert.deepEqual(mock.calls, ['https://api.eulerpool.com/api/1/equity/candles/1ABB.MI?range=5y'])
})

test('rettifiche assenti o parziali: solo close su tutta la serie, mai un campo adjusted', async (t) => {
  const mock = fixture(t)
  for (const adjusted_close of [undefined, 82]) {
    mock.now += 900_000
    mock.data = [
      { ...candle, adjusted_close: null },
      { ...candle, date: '2026-05-15', adjusted_close, close: 97, volume: undefined },
      { ...candle, date: '2026-05-14', adjusted_close, close: 0 },
      { ...candle, date: '2026-05-13', adjusted_close, close: 96, volume: 800 },
    ]
    assert.deepEqual(await history('1NESN.MI'), {
      code: '1NESN.MI',
      isin: 'CH0038863350',
      currency: 'EUR',
      basis: 'close',
      history: [
        { date: '2026-05-13', close: 96, volume: 800 },
        { date: '2026-05-15', close: 97, volume: null },
        { date: day, close: 100, volume: 0 },
      ],
    })
  }
  assert.equal(mock.calls.length, 2)
})

test('identità discordanti anche su righe parziali, date incoerenti e serie inutilizzabili sono respinte', async (t) => {
  const mock = fixture(t)
  const conflicts = [
    { currency: 'USD' },
    { currency: undefined },
    { isin: 'DE0007164600' },
    { symbol: 'SIE.F' },
    { ticker: 'SIE.F' },
    { ticker: 'SIE' },
    { mic: 'XFRA' },
    { exchange: 'F' },
    { venue: 'XFRA' },
    { market: 'Frankfurt Stock Exchange' },
    { feed: 'F' },
    { code: 'SIE.F' },
    { date: '2026-05-19' },
    { date: '2026-05-17' },
    { date: '2026-02-30' },
    { timestamp: Date.parse(day) },
    { timestamp: Date.parse('2026-05-15') / 1000 },
    { timestamp: Date.parse('2026-05-15') + 1 },
  ]
  const cases = [
    {},
    [],
    [candle, candle],
    [{ ...candle, estimated: true }],
    [{ ...candle, adjusted_close: null, close: 0 }],
    ...conflicts.map((patch) => [candle, { ...candle, date: '2026-05-15', final: false, ...patch }]),
  ]
  for (const data of cases) {
    mock.now += 900_000
    mock.data = data
    await assert.rejects(history('SIE.XETRA'), { status: 422 })
  }
  assert.equal(mock.calls.length, cases.length)
})

test('errori di accesso e quota sanitizzati, senza cache degli errori né ripiego su EODHD', async (t) => {
  const mock = fixture(t)
  for (const status of [401, 402, 403, 429, 200]) {
    mock.status = status
    mock.data = { error: status === 200 ? 'insufficient_quota' : 'Bearer synthetic' }
    await assert.rejects(history('PRY.MI'), (e) => {
      assert.ok(e instanceof EulerError)
      assert.equal(e.status, status === 200 ? 402 : status)
      assert.doesNotMatch(e.message, /synthetic|https?:|Bearer/)
      return true
    })
  }
  mock.data = [candle]
  assert.ok('history' in (await history('PRY.MI')))
  assert.equal(mock.calls.length, 6)
  assert.ok(
    mock.calls.every((url) => url === 'https://api.eulerpool.com/api/1/equity/candles/PRY.MI?range=5y'),
  )
})
