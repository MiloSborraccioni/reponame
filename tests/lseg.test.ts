import assert from 'node:assert/strict'
import test from 'node:test'
import { POST } from '../api/lseg.ts'
import { parseGrid } from '../server/lseg.ts'
import { makeBook, type Stock } from '../src/book.ts'
import { queries } from '../src/lsegData.ts'
import { coverage, trialRequest } from '../src/procurement.ts'

const isin = 'IT0003128367'
const request = (body: unknown, site = 'same-origin') =>
  POST(
    new Request('http://localhost/api/lseg', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'sec-fetch-site': site },
      body: JSON.stringify(body),
    }),
  )
const fixture = (dataset: string, values: unknown[]) => ({
  headers: [
    { name: 'instrument' },
    { name: 'TR.ISIN' },
    ...queries[dataset].columns.map(([name]) => ({ name })),
  ],
  data: [[isin, isin, ...values]],
})

test('la matrice è facoltativa, senza importi, ticker, nomi, pesi, note o titoli demo', () => {
  const stock: Stock = {
    isin,
    symbol: 'TEST',
    name: 'Privato',
    sector: 'Industria',
    currency: 'EUR',
    exchange: 'BIT',
    cost: 123,
    quantity: 90,
    price: 456,
  }
  const book = makeBook(
    [stock, { ...stock, isin: undefined, symbol: 'OTHER' }, { ...stock, exchange: '=cmd' }],
    1.2,
    '2026-01-01',
  )
  assert.equal(coverage({ ...book, demo: true }).count, 0)
  const { count, csv } = coverage(book)
  const [header, line] = csv.split('\r\n')
  assert.equal(count, 1)
  assert.equal(line, `${isin};BIT;EUR` + ';'.repeat(11))
  assert.equal(header.split(';').length, line.split(';').length)
  assert.ok(!trialRequest.includes(isin))
  for (const q of Object.values(queries))
    for (const [field] of q.columns) assert.ok(trialRequest.includes(field))
})

test('DataGrid scarta righe incoerenti, segnala lacune e non scambia dati assenti per zero', () => {
  const data = fixture('fundamentals', ['2024-12-31', 'EUR', 1500, 0, -210, null])
  data.data.push([isin, null, '2023-12-31', null, 1700, 100, 45, 50])
  const result = parseGrid(data, isin, 'fundamentals')
  assert.equal(result.partial, true)
  assert.deepEqual(result.rows, [
    ['2024-12-31', 'EUR', 1500, 0, -210, null],
    ['2023-12-31', null, null, null, null, null],
  ])
  data.data[1][1] = 'US0378331005'
  assert.throws(() => parseGrid(data, isin, 'fundamentals'), /ISIN/)
  data.headers.reverse()
  assert.throws(() => parseGrid(data, isin, 'fundamentals'), /colonne/)
  const price = fixture('close', ['TEST.MI', '2025-02-30', 'EUR', 80])
  assert.deepEqual(parseGrid(price, isin, 'close').rows, [])
  const eps = fixture('FY1', ['2028-12-31', '2025-09-01', 'USD', 3, 4, 2, 0])
  assert.deepEqual(parseGrid(eps, isin, 'FY1').rows[0].slice(3), [null, null, null, 0])
})

test('sette moduli identificati, anche con attributi nome/titolo RDP', () => {
  const samples: Record<string, unknown[]> = {
    close: ['TEST.MI', '2025-10-01', 'EUR', 15],
    owners: ['Fondo', '2025-08-05', 'Pensione', 1.25, 540],
    insiders: ['2025-08-05', 'Test', 'CEO', 'Purchase', 125],
    geography: ['EMEA', 'FY2025', 'EUR', 965],
    fundamentals: ['2024-12-31', 'EUR', 12200, -20, 0, 100],
    FY1: ['2027-06-30', '2025-10-01', 'USD', 1.4, 1.6, 0.2, 14],
    FY2: ['2028-06-30', '2025-10-01', 'USD', 1.6, 1.7, 0.3, 8],
  }
  for (const key in queries) {
    const response = fixture(key, samples[key])
    if (key === 'close') Object.assign(response.headers[3], { name: 'TR.PRICECLOSE', title: 'Date' })
    const result = parseGrid(response, isin, key)
    assert.equal(result.partial, false)
    assert.deepEqual(result.rows[0], samples[key])
  }
})

test('accesso LSEG privato: credenziali solo al servizio OAuth, richieste fisse, rinnovo dopo revoca', async (t) => {
  const env = process.env
  t.after(() => {
    process.env = env
  })
  process.env = { ...env, LSEG_CLIENT_ID: 'test-client', LSEG_CLIENT_SECRET: '' }
  const params = { isin, dataset: 'close' }
  let auth = 0,
    calls = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(init.redirect, 'error')
    assert.equal(init.method, 'POST')
    assert.equal(init.cache, 'no-store')
    if (url.endsWith('/token')) {
      assert.equal(url, 'https://api.refinitiv.com/auth/oauth2/v2/token')
      assert.deepEqual(Object.fromEntries(init.body as URLSearchParams), {
        scope: 'trapi',
        grant_type: 'client_credentials',
        client_id: 'test-client',
        client_secret: 'test-secret',
      })
      auth++
      return Response.json({ access_token: `test-token-${auth}`, expires_in: 600 })
    }
    assert.equal(url, 'https://api.refinitiv.com/data/datagrid/beta1/')
    assert.equal(new Headers(init.headers).get('authorization'), `Bearer test-token-${auth}`)
    assert.deepEqual(JSON.parse(String(init.body)), {
      universe: [isin],
      fields: ['TR.ISIN', 'TR.RIC', 'TR.PRICECLOSE.DATE', 'TR.PRICECLOSE.CURRENCY', 'TR.PRICECLOSE'],
      parameters: {},
    })
    calls++
    if (calls === 3) return new Response('test-secret', { status: 401 })
    return Response.json(fixture('close', ['TEST.MI', '2025-10-01', 'EUR', 15]))
  })
  assert.equal((await request(params)).status, 503)
  process.env.LSEG_CLIENT_SECRET = 'test-secret'
  assert.equal((await request(params, 'cross-site')).status, 403)
  for (const body of [
    { ...params, quantity: 100 },
    { ...params, isin: 'IT0003128368' },
    { ...params, dataset: 'constructor' },
    { ...params, fields: [] },
  ])
    assert.equal((await request(body)).status, 400)
  assert.equal(auth, 0)
  const results = await Promise.all([request(params), request(params)])
  assert.equal(auth, 1)
  for (const response of results) {
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.doesNotMatch(await response.text(), /test-token|test-secret/)
  }
  const denied = await request(params)
  assert.equal(denied.status, 502)
  assert.doesNotMatch(await denied.text(), /test-secret/)
  assert.equal((await request(params)).status, 200)
  assert.equal(auth, 2)
})
