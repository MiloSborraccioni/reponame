import test from 'node:test'
import assert from 'node:assert/strict'
import { marketQuery, parseReport, ProviderError } from '../server/eod.ts'
import { POST } from '../api/market.ts'
import { makeBook } from '../src/book.ts'
import { markedBook, type Quote } from '../src/market.ts'

test('la prova di EODHD per Milano non usa né Euronext né risultati precedenti', async (t) => {
  const old = process.env
  process.env = { ...old, EODHD_API_TOKEN: 'fixture' }
  t.after(() => {
    process.env = old
  })
  const code = 'PRY.MI'
  let status = 200
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(new URL(url).pathname, '/api/real-time/PRY.MI')
    return Response.json({ code, close: 17, timestamp: 1768231200 }, { status })
  })
  const check = (action: string, ticker = code) =>
    POST(
      new Request('http://localhost/api/market', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, code: ticker }),
      }),
    )
  assert.equal((await (await check('probeEod')).json()).price, 17)
  status = 403
  assert.match((await (await check('probeEod')).json()).error, /Accesso negato/)
  for (const action of ['probeEod', 'probeEuler']) assert.equal((await check(action, 'BAD.XX')).status, 400)
  assert.equal(mock.mock.callCount(), 2)
})

test('una quota esaurita non nasconde le osservazioni già riuscite', async (t) => {
  const old = process.env
  process.env = { ...old, EODHD_API_TOKEN: 'fixture' }
  t.after(() => {
    process.env = old
  })
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('GOOD.US')
      ? Response.json({ code: 'GOOD.US', close: 7, timestamp: Math.floor(Date.now() / 1000) })
      : new Response(null, { status: url.includes('CAP.US') ? 429 : 403 }),
  )
  const quotes = (await marketQuery({ action: 'quotes', codes: ['GOOD.US', 'CAP.US'] })) as Quote[]
  assert.deepEqual(
    quotes.map((q) => q.code),
    ['GOOD.US'],
  )
  await assert.rejects(
    Promise.resolve(marketQuery({ action: 'quotes', codes: ['BAD.US'] })),
    (e) => e instanceof ProviderError && e.status === 403,
  )
})

test('la valorizzazione non usa scambi estesi né chiusure di un’altra azione', () => {
  const now = Date.parse('2026-12-22T15:00:00Z')
  const fx = { rate: 1.1, timestamp: now }
  const book = makeBook(
    [
      {
        name: 'Apple',
        exchange: 'NASDAQ',
        symbol: 'AAPL',
        isin: 'US0378331005',
        currency: 'USD',
        quantity: 2,
        cost: 60,
        price: 61,
        sector: 'Tecnologia',
      },
    ],
    1.1,
    '2026-12-20',
  )
  const map = { 'NASDAQ:AAPL': 'AAPL.US' }
  const q: Quote = {
    code: 'AAPL.US',
    price: 75,
    timestamp: now,
    previous: null,
    source: 'Cboe',
    session: 'extended-hours',
  }
  assert.equal(markedBook(book, map, [q], now, false, fx), null)
  const close: Quote = {
    code: q.code,
    price: 77,
    timestamp: 0,
    previous: null,
    source: 'Eulerpool',
    closeDate: '2026-12-21',
    isin: 'US5949181045',
  }
  assert.equal(markedBook(book, map, [close], now), null)
  assert.equal(markedBook(book, map, [{ ...close, isin: book.stocks[0].isin }], now), null)
  const trade: Quote = { ...q, source: 'Eulerpool', session: 'open', isin: book.stocks[0].isin }
  assert.equal(markedBook(book, map, [trade], now, false, fx)?.stocks[0].price, 75)
  assert.equal(markedBook(book, map, [{ ...trade, isin: close.isin }], now, false, fx), null)
  assert.equal(markedBook(book, map, [trade], now + 900001, false, { ...fx, timestamp: now + 900001 }), null)
  const raw = {
    General: { Code: 'AAPL', Exchange: 'NASDAQ', Name: 'Apple', ISIN: null },
    Financials: { Income_Statement: {} },
  }
  const report = parseReport(raw, q.code)
  assert.equal(report.exchange, 'US')
  assert.equal(report.isin, '')
  assert.equal(parseReport(raw, 'AAPL.MI').exchange, 'NASDAQ')
})
