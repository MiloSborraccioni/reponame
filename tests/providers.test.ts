import test from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST } from '../api/market.ts'
import { POST as ask } from '../api/analyst.ts'
import { marketQuery, parseReport, parseScreen } from '../server/eod.ts'
import { listing, markedBook } from '../src/market.ts'
import { makeBook, type Stock } from '../src/book.ts'

const stock: Stock = {
  symbol: 'TEST',
  name: 'Società',
  currency: 'EUR',
  exchange: 'BIT',
  price: 100,
  cost: 80,
  quantity: 3,
  sector: 'Industria',
}
const book = makeBook([stock], 1.2, '2025-01-01', '2025-01-01')
const mapping = { 'BIT:TEST': 'TEST.MI' }
const now = Date.parse('2025-01-03T14:00Z')
const price = { code: 'TEST.MI', price: 105, previous: 100, timestamp: now }
test('i prezzi esterni non riscrivono registro, costo o rilevazioni; niente listini errati e parziali', () => {
  assert.equal(listing(stock), 'TEST.MI')
  assert.equal(listing({ ...stock, currency: 'USD' }), '')
  const overlay = markedBook(book, mapping, [price], now)!
  assert.equal(overlay.stocks[0].dayEUR, 15)
  assert.equal(book.stocks[0].price, 100)
  assert.equal(overlay.snapshots[0].value, 300)
  for (const q of [
    { ...price, timestamp: 0 },
    { ...price, timestamp: now + 999999 },
    { ...price, code: 'TEST.US' },
    { ...price, price: NaN },
  ]) {
    assert.equal(markedBook(book, mapping, [q], now), null)
  }
  assert.equal(markedBook(book, mapping, [], now), null)
  assert.equal(markedBook({ ...book, quoteDate: '2025-01-04' }, mapping, [price], now), null)
})
test('il bilancio non mescola date o valute e mantiene i dati assenti', () => {
  const date = '2025-06-30'
  const report = parseReport(
    {
      General: { Code: 'TEST', Name: 'Test' },
      Highlights: { QuarterlyRevenueGrowthYOY: 0.125 },
      Financials: {
        Income_Statement: {
          quarterly: { [date]: { date, currency_symbol: 'EUR', totalRevenue: '1800', netIncome: 0 } },
        },
        Balance_Sheet: { quarterly: { [date]: { date, currency_symbol: 'USD', totalAssets: '500' } } },
        Cash_Flow: {
          quarterly: { '2025-03-31': { date: '2025-03-31', currency_symbol: 'EUR', freeCashFlow: 500 } },
        },
      },
    },
    'TEST.MI',
  )
  assert.equal(report.growth, 12.5)
  assert.equal(report.quarterly[0].assets, null)
  assert.equal(report.quarterly[0].income, 0)
  assert.equal(report.quarterly[0].fcf, null)
})
test('screener: date, dividendi in percentuale e valuta del listino', () => {
  const item = {
    code: 'TEST',
    exchange: 'MI',
    currency_symbol: '€',
    market_capitalization: 10e9,
    adjusted_close: 40,
    dividend_yield: 0.032,
    last_day_data_date: '2025-01-01',
  }
  const result = parseScreen({ data: [item, { ...item, currency_symbol: '$' }] }, 'MI')
  assert.equal(result.length, 1)
  assert.equal(result[0].yieldPct, 3.2)
  assert.equal(result[0].eps, null)
  assert.equal(marketQuery({ action: 'report', code: 'BAD.CC' }), null)
  assert.equal(marketQuery({ action: 'quotes', codes: Array(16).fill('A.US') }), null)
})
const req = (body: unknown, site = 'same-origin') =>
  new Request('http://localhost/api/', {
    method: 'POST',
    headers: { 'sec-fetch-site': site, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
test('nessuna chiamata senza chiavi, consenso di origine e formato obbligatori', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  delete process.env.EODHD_API_TOKEN
  delete process.env.EULERPOOL_API_TOKEN
  delete process.env.EULERPOOL_API_KEY
  delete process.env.OPENAI_API_KEY
  delete process.env.OPENAI_KEY
  delete process.env.FACTSET_API_KEY
  delete process.env.LSEG_CLIENT_SECRET
  delete process.env.SIX_CLIENT_CERT
  delete process.env.CAPITAL_IQ_USERNAME
  delete process.env.TRADING_ECONOMICS_API_KEY
  assert.deepEqual(await (await GET(req({}))).json(), {
    preview: true,
    market: false,
    eulerpool: false,
    ai: false,
    institutional: false,
    lseg: false,
    six: false,
    capitalIq: false,
    calendar: false,
  })
  assert.equal((await POST(req({}))).status, 503)
  assert.equal((await ask(req({}))).status, 503)
  assert.equal((await ask(req({}, 'cross-site'))).status, 403)
  process.env.OPENAI_KEY = ' fixture-alias '
  assert.equal((await (await GET(req({}))).json()).ai, true)
  process.env.EODHD_API_TOKEN = 'fixture'
  assert.equal((await ask(req({ question: 'x'.repeat(1001), context: 'demo' }))).status, 400)
  const timestamp = Math.floor(Date.now() / 1000)
  let modelAccess = true
  const auth: (string | null)[] = []
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.includes('openai.com')) {
      auth.push(new Headers(init.headers).get('authorization'))
      const body = JSON.parse(String(init.body))
      assert.equal(body.store, false)
      assert.equal(body.model, 'gpt-6.3-astra')
      assert.equal(body.reasoning.effort, 'high')
      assert.deepEqual(JSON.parse(body.input), { question: 'test', context: 'demo' })
      if (!modelAccess) return new Response(null, { status: 403 })
      return Response.json({
        status: 'completed',
        model: 'gpt-6.3-astra-2026-12-11',
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'Analisi' }] }],
      })
    }
    return Response.json({ code: 'TEST.MI', close: 105, previousClose: 100, timestamp })
  })
  assert.deepEqual(await (await POST(req({ action: 'quotes', codes: ['TEST.MI'] }))).json(), [
    { ...price, timestamp: timestamp * 1000 },
  ])
  const question = { question: 'test', context: 'demo', model: 'override' }
  assert.deepEqual(await (await ask(req(question))).json(), {
    answer: 'Analisi',
    model: 'gpt-6.3-astra-2026-12-11',
  })
  process.env.OPENAI_API_KEY = 'fixture'
  modelAccess = false
  const denied = await ask(req(question))
  assert.equal(denied.status, 502)
  assert.match((await denied.json()).error, /GPT-6.3 Astra/)
  assert.deepEqual(auth, ['Bearer fixture-alias', 'Bearer fixture'])
  assert.equal(mock.mock.callCount(), 3)
})
