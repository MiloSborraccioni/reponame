import assert from 'node:assert/strict'
import test from 'node:test'
import { marketQuery, parseScreen } from '../server/eod.ts'

const env = { ...process.env }
test.before(() => {
  process.env.EODHD_API_TOKEN = 'fixture'
})
test.after(() => {
  process.env = env
})

const item = {
  code: 'NOVA',
  name: 'Nova',
  exchange: 'mi',
  currency_symbol: 'EUR',
  adjusted_close: 20,
  market_capitalization: 1500000,
  last_day_data_date: '2026-06-10',
}

test('Milano: screener e diagnostica condividono la richiesta e ogni scarto ha una sola causa', async (t) => {
  const data = [
    item,
    { ...item, exchange: 'US', currency_symbol: '$', adjusted_close: 0 },
    { ...item, currency_symbol: 'USD', market_capitalization: 0 },
    { ...item, market_capitalization: undefined },
    { ...item, market_capitalization: 0 },
    { ...item, adjusted_close: -1 },
    { ...item, last_day_data_date: '' },
    { ...item, code: '../user' },
    { ...item, currency_symbol: null },
    null,
  ]
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const { pathname, searchParams } = new URL(url)
    assert.equal(pathname, '/api/screener')
    assert.deepEqual(JSON.parse(searchParams.get('filters')!), [['exchange', '=', 'mi']])
    assert.equal(searchParams.get('sort'), 'market_capitalization.desc')
    assert.equal(searchParams.get('limit'), '100')
    return Response.json({ data })
  })
  const [rows, coverage] = await Promise.all([
    marketQuery({ action: 'screen', venue: 'MI' }),
    marketQuery({ action: 'screenCoverage', venue: 'MI' }),
  ])
  assert.deepEqual(rows, parseScreen({ data: [item] }, 'MI'))
  assert.ok(Array.isArray(rows) && rows.length === 1 && rows[0].code === 'NOVA.MI')
  assert.deepEqual(coverage, { rows, received: 10, wrongVenue: 1, wrongCurrency: 1, invalid: 7 })
  assert.equal(mock.mock.callCount(), 1)
})

test('USA: non nasconde le capitalizzazioni assenti e conta al massimo le prime 100 righe', async (t) => {
  const stock = { ...item, exchange: 'US', currency_symbol: '$' }
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.deepEqual(JSON.parse(new URL(url).searchParams.get('filters')!), [['exchange', '=', 'us']])
    return Response.json({ data: [stock, ...Array(99).fill({ ...stock, currency_symbol: '€' }), stock] })
  })
  const rows = parseScreen({ data: [stock] }, 'US')
  assert.equal(rows.length, 1)
  assert.deepEqual(await marketQuery({ action: 'screenCoverage', venue: 'US' }), {
    rows,
    received: 100,
    wrongVenue: 0,
    wrongCurrency: 99,
    invalid: 0,
  })
  assert.deepEqual(await marketQuery({ action: 'screen', venue: 'US' }), rows)
  assert.equal(mock.mock.callCount(), 1)
})

test('conserva una volta i codici recuperabili ma non importa valori ambigui o di altre borse', async (t) => {
  const french = { ...item, exchange: 'PA', code: 'MC', adjusted_close: null }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      data: [
        french,
        french,
        { ...french, code: 'OR', currency_symbol: 'USD' },
        { ...french, exchange: 'MI', code: 'ENEL' },
        { ...french, exchange: '', code: 'SAP' },
      ],
    }),
  )
  assert.deepEqual(await marketQuery({ action: 'screenCoverage', venue: 'PA' }), {
    rows: [],
    received: 5,
    wrongVenue: 1,
    wrongCurrency: 1,
    invalid: 3,
    recoverable: ['MC.PA', 'OR.PA'],
  })
})

test('la diagnostica valida il listino e distingue una risposta malformata da un campione vuoto', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => Response.json(calls++ ? { data: [] } : {}))
  for (const venue of ['toString', 'mi', null]) {
    assert.equal(marketQuery({ action: 'screenCoverage', venue }), null)
  }
  assert.equal(calls, 0)
  const query = { action: 'screenCoverage', venue: 'BR' }
  await assert.rejects(Promise.resolve(marketQuery(query)))
  assert.deepEqual(await marketQuery(query), {
    rows: [],
    received: 0,
    wrongVenue: 0,
    wrongCurrency: 0,
    invalid: 0,
  })
})
