import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { eulerDirectory } from '../server/directory.ts'
import { eulerCandidate, eulerClose, EulerError, eulerQuery } from '../server/eulerpool.ts'
import { venues } from '../src/market.ts'

const day = '2026-05-18'
const close = {
  date: day,
  timestamp: Date.parse(day),
  final: true,
  close: 100,
  adjusted_close: null,
  currency: 'EUR',
}
const item = eulerDirectory('XETRA').get('SAP.XETRA')!
const metrics = { isin: item.isin, currency: 'EUR', valuation: { marketCap: 600 }, perShare: { eps: 8 } }
const candles = ['11', '12', '13', '14', '15', '18'].map((d, i) => ({
  ...close,
  date: `2026-05-${d}`,
  timestamp: Date.parse(`2026-05-${d}`),
  adjusted_close: 80 + i,
}))

function fixture(t: TestContext, respond: (url: URL) => Response, now = day + 'T12:00:00Z') {
  const original = process.env
  process.env = { EULERPOOL_API_TOKEN: 'synthetic', EODHD_API_TOKEN: 'synthetic' }
  t.after(() => {
    process.env = original
  })
  t.mock.method(Date, 'now', () => Date.parse(now))
  const calls: { url: string; init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return respond(new URL(url))
  })
  return calls
}

function failure(status: number, message: RegExp) {
  return (e: unknown) => {
    assert.ok(e instanceof EulerError)
    assert.equal(e.status, status)
    assert.match(e.message, message)
    assert.doesNotMatch(e.message, /synthetic|https?:|Bearer/)
    return true
  }
}

test('diagnosi manuale: configurazione e codice esatto prima di qualsiasi chiamata', async (t) => {
  const calls = fixture(t, () => Response.json([close]))
  for (const code of ['SAP.DE', 'sap.xetra', 'SAP.XETRA ', 'ASML.PA', 'NXUNKNOWN.MI', 'synthetic/..'])
    await assert.rejects(eulerClose(code), failure(400, /codice|catalogo/i))
  const catalog = t.mock.method(eulerDirectory('XETRA'), 'get', () => ({ ...item, isin: 'synthetic' }))
  await assert.rejects(eulerClose('SAP.XETRA'), failure(400, /catalogo/i))
  catalog.mock.restore()
  delete process.env.EULERPOOL_API_TOKEN
  await assert.rejects(eulerClose('SAP.XETRA'), failure(503, /configura/i))
  assert.equal(calls.length, 0)
})

test('UE e USA: una sola richiesta candles per simbolo nativo, valuta e ISIN da catalogo', async (t) => {
  let response: unknown
  const calls = fixture(t, () => Response.json(response))
  for (const venue of Object.keys(venues)) {
    const [code, listing] = eulerDirectory(venue).entries().next().value!
    const currency = venue === 'US' ? 'USD' : 'EUR'
    response = [
      {
        ...close,
        date: '2026-05-15',
        timestamp: undefined,
        currency,
        isin: listing.isin,
        ticker: listing.symbol,
      },
      { ...close, currency, final: false, close: 999 },
    ]
    assert.deepEqual(await eulerClose(code), { price: 100, date: '2026-05-15', isin: listing.isin })
    assert.equal(calls.length, 1)
    const { url, init } = calls.pop()!
    assert.equal(url, `https://api.eulerpool.com/api/1/equity/candles/${listing.symbol}?range=1m`)
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer synthetic')
  }
})

test('la diagnosi non legge né aggiorna la cache dello screener, anche con adjusted_close nullo', async (t) => {
  let data: unknown = candles
  const calls = fixture(t, (url) => Response.json(url.pathname.includes('/metrics/') ? metrics : data))
  const query = { action: 'eulerScreen', code: 'SAP.XETRA' }
  const candidate = await eulerQuery(query)
  assert.ok('price' in candidate)
  assert.equal(candidate.price, candles[5].adjusted_close)
  assert.equal(candidate.week, (85 / 80 - 1) * 100)
  assert.equal(calls.length, 2)
  data = [{ ...close, close: 101, adjusted_close: 77 }]
  assert.deepEqual(await eulerClose(query.code), { price: 101, date: day, isin: item.isin })
  data = [{ ...close, date: undefined, close: 102 }]
  assert.deepEqual(await eulerClose(query.code), { price: 102, date: day, isin: item.isin })
  data = []
  await assert.rejects(eulerClose(query.code), failure(422, /vuota/i))
  assert.deepEqual(await eulerQuery(query), candidate)
  assert.equal(calls.length, 5)
  assert.ok(calls.slice(2).every(({ url }) => url.endsWith('/candles/SAP.DE?range=1m')))
})

test('nessun rendimento da prezzi non rettificati per dividendi o date incoerenti', () => {
  for (const patch of [{ adjusted_close: null }, { timestamp: Date.parse(day) + 1 }, { close: -1 }])
    assert.throws(
      () => eulerCandidate(item, metrics, [...candles.slice(0, 5), { ...candles[5], ...patch }], day),
      EulerError,
    )
})

test('chiusure vuote, datate, ambigue, incoerenti o non definitive: nessuna sostituzione né seconda richiesta', async (t) => {
  let data: unknown
  const calls = fixture(t, () => Response.json(data))
  const cases: [unknown, RegExp][] = [
    [[], /vuota/],
    [[{ ...close, final: false }], /definitiva/],
    [[{ ...close, final: 'true' }], /definitiva/],
    [[close, close], /duplicata/],
    [[{ ...close, date: '2026-05-12', timestamp: undefined }], /datata/],
    [[{ ...close, date: '2026-05-19', timestamp: undefined }], /data/i],
    [[{ ...close, date: '2026-05-17', timestamp: undefined }], /data/i],
    [[{ ...close, date: '2026-02-30', timestamp: undefined }], /data/i],
    [[{ ...close, date: '2026-05-15' }], /discordanti/],
    [[{ ...close, timestamp: Date.parse(day) + 1 }], /timestamp/i],
    [[{ ...close, timestamp: Date.parse(day) / 1000 }], /timestamp/i],
    [[{ ...close, timestamp: 1e30 }], /timestamp/i],
    [[{ ...close, isin: 'synthetic' }], /ISIN/],
    [[{ ...close, ticker: 'SAP.F' }], /ticker/],
    [[{ ...close, symbol: 'SAP.F' }], /ticker/],
    [[{ ...close, code: 'SAP.F' }], /codice/i],
    [[{ ...close, currency: 'USD' }], /valuta/i],
    [[{ ...close, currency: undefined }], /valuta/i],
    [[{ ...close, close: undefined, adjusted_close: 20 }], /prezzo/i],
    [[{ ...close, close: 0 }], /prezzo/i],
    [[{ ...close, close: '100' }], /prezzo/i],
  ]
  for (const [value, reason] of cases) {
    data = value
    await assert.rejects(eulerClose('SAP.XETRA'), failure(422, reason))
  }
  assert.equal(calls.length, cases.length)
})

test('USA: calendario di New York e prezzo in USD senza conversione', async (t) => {
  let data = [{ ...close, currency: 'USD' }]
  const calls = fixture(t, () => Response.json(data), '2026-05-18T01:00:00Z')
  await assert.rejects(eulerClose('AAPL.US'), failure(422, /timestamp/i))
  data = [{ ...close, currency: 'USD', date: '2026-05-15', timestamp: Date.parse('2026-05-15') }]
  assert.deepEqual(await eulerClose('AAPL.US'), {
    price: 100,
    date: '2026-05-15',
    isin: eulerDirectory('US').get('AAPL.US')!.isin,
  })
  assert.equal(calls.length, 2)
  assert.ok(calls.every(({ url }) => url.endsWith('/candles/AAPL?range=1m')))
  assert.deepEqual(await eulerClose('BRK-B.US'), {
    price: 100,
    date: '2026-05-15',
    isin: eulerDirectory('US').get('BRK-B.US')!.isin,
  })
  assert.ok(calls[2].url.endsWith('/candles/BRK-B?range=1m'))
  data[0].currency = 'EUR'
  await assert.rejects(eulerClose('BRK-B.US'), failure(422, /valuta/i))
})

test('screener: su ISIN discordante o quota esaurita non contatta EODHD né richiede candles', async (t) => {
  let response = new Response('synthetic', { status: 429 })
  const calls = fixture(t, () => response)
  const screen = () => eulerQuery({ action: 'eulerScreen', code: 'SIE.XETRA' })
  await assert.rejects(screen(), failure(429, /limite/i))
  response = Response.json({ isin: 'synthetic' })
  await assert.rejects(screen(), failure(422, /ISIN/))
  assert.equal(calls.length, 2)
  assert.ok(calls.every(({ url }) => url.startsWith('https://api.eulerpool.com/api/1/equity/metrics/')))
})

test('errori sanitizzati anche per JSON invalido, rete, autorizzazione e quota', async (t) => {
  let response: Response | undefined
  const calls = fixture(t, () => {
    if (!response) throw Error('https://synthetic')
    return response
  })
  await assert.rejects(eulerClose('SAP.XETRA'), failure(502, /raggiungibile/))
  for (const status of [200, 401, 402, 403, 429]) {
    response = new Response('Bearer synthetic', { status })
    await assert.rejects(eulerClose('SAP.XETRA'), failure(status === 200 ? 502 : status, /candles/))
  }
  assert.equal(calls.length, 6)
})
