import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { POST } from '../api/market.ts'
import { eulerDirectory } from '../server/directory.ts'
import { marketData, MarketError } from '../src/marketData.ts'
import { canRecover, researchReport } from '../src/sourcePriority.ts'

const day = '2026-05-18'
const code = 'MC.PA'
const denied = [401, 402, 403, 429]

function fixture(t: TestContext, provider: (url: URL) => Response) {
  const original = process.env
  process.env = { ...original, EULERPOOL_API_TOKEN: 'fixture', EODHD_API_TOKEN: 'fixture' }
  t.after(() => {
    process.env = original
  })
  t.mock.method(Date, 'now', () => Date.parse(`${day}T12:00Z`))
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/market') {
      const headers = new Headers(init.headers)
      headers.set('sec-fetch-site', 'same-origin')
      return POST(new Request('http://localhost/api/market', { ...init, headers }))
    }
    const endpoint = new URL(url)
    calls.push(endpoint.hostname)
    return provider(endpoint)
  })
  return calls
}

const failure = (status: number) => (error: unknown) => {
  assert.ok(error instanceof MarketError)
  assert.equal(error.status, status)
  assert.doesNotMatch(error.message, /fixture/)
  assert.equal(canRecover(error), !denied.includes(status))
  return true
}

test('nessun tentativo alternativo su diniego, anche attraverso API e supplementi', async (t) => {
  let status = 401
  const calls = fixture(t, () => new Response('fixture', { status }))
  for (status of denied) {
    for (const euler of [false, true]) {
      await assert.rejects(
        researchReport(code, undefined, euler, true, day, new AbortController().signal),
        failure(status),
      )
      assert.deepEqual(calls.splice(0), [euler ? 'api.eulerpool.com' : 'eodhd.com'])
    }
    await assert.rejects(marketData({ action: 'eulerScreen', code }), failure(status))
    assert.deepEqual(calls.splice(0), ['api.eulerpool.com'])
  }
})

test('screener: problemi temporanei e di rete ammettono il recupero, il diniego EODHD rimane definitivo', async (t) => {
  let status = 0
  const calls = fixture(t, (url) => {
    if (url.hostname === 'eodhd.com') return new Response('fixture', { status: 403 })
    if (!status) throw new TypeError('fixture')
    return new Response('fixture', { status })
  })
  for (status of [0, 502, 503, 504]) {
    await assert.rejects(marketData({ action: 'eulerScreen', code }), failure(403))
    assert.deepEqual(calls.splice(0), ['api.eulerpool.com', 'eodhd.com'])
  }
})

test('screener: recupero completo su 504 dei prezzi, senza riusare metriche Eulerpool', async (t) => {
  const isin = eulerDirectory('PA').get(code)!.isin
  const calls = fixture(t, (url) => {
    if (url.pathname.includes('/metrics/'))
      return Response.json({ isin, currency: 'EUR', valuation: { marketCap: 123 }, perShare: { eps: 99 } })
    if (url.pathname.includes('/candles/')) return new Response(null, { status: 504 })
    if (url.pathname.includes('/fundamentals/'))
      return Response.json({
        General: {
          Code: 'MC',
          Name: 'Esempio',
          Exchange: 'PA',
          CurrencyCode: 'EUR',
          ISIN: isin,
          UpdatedAt: day,
        },
        Highlights: { MarketCapitalization: 2e9, EarningsShare: 5 },
        Financials: { Income_Statement: {} },
      })
    return Response.json(
      ['18', '15', '14', '13', '12', '11'].map((d) => ({ date: `2026-05-${d}`, adjusted_close: 50 })),
    )
  })
  const result = await marketData<{ recoveredBy: string; eps: number }>({ action: 'eulerScreen', code })
  assert.equal(result.recoveredBy, 'EODHD')
  assert.equal(result.eps, 5)
  assert.deepEqual(calls, ['api.eulerpool.com', 'api.eulerpool.com', 'eodhd.com', 'eodhd.com'])
})

test('il client preserva gli stati HTTP anche con HTML o JSON troncato, senza esporre il contenuto', async (t) => {
  let response: Response
  t.mock.method(globalThis, 'fetch', async () => response)
  for (const status of [...denied, 502, 503, 504]) {
    for (const type of ['text/html', 'application/json']) {
      response = new Response('fixture', { status, headers: { 'Content-Type': type } })
      await assert.rejects(marketData({ action: 'report', code }), failure(status))
    }
  }
})
