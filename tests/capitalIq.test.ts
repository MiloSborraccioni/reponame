import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { capitalIq, capitalIqConfigured, CapitalIqError } from '../server/capitalIq.ts'

const isin = 'IT0003128367'
const base = 'https://api-ciq.marketintelligence.spglobal.com/gdsapi/rest'
const auth = base + '/authenticate/api/v1/token'
const data = base + '/v3/clientservice.json'
const token = { token_type: 'Bearer', expires_in_seconds: '3600', access_token: 'fake-token' }
const properties = {
  currencyId: 'EUR',
  currencyConversionModeId: 'Historical',
  filingMode: 'P',
  restatementTypeId: 'LFR',
}
const periods = ['IQ_FY', 'IQ_FY-1', 'IQ_FY-2', 'IQ_FY-3', 'IQ_FY-4']
const metrics = ['IQ_TOTAL_REV', 'IQ_EBITDA', 'IQ_NI']
const point = (Mnemonic: string, periodType: string, value: unknown) => ({
  Identifier: isin,
  Function: 'GDSP',
  Mnemonic,
  Properties: { periodType, ...properties },
  Headers: [Mnemonic],
  NumCols: '1',
  NumRows: '1',
  Rows: [{ Row: [value] }],
  ErrMsg: '',
})

function configure(t: TestContext) {
  const env = process.env
  t.after(() => {
    process.env = env
  })
  process.env = { ...env, CAPITAL_IQ_USERNAME: 'test-user', CAPITAL_IQ_PASSWORD: 'fake+password&=' }
}

test('Capital IQ: solo ISIN verificati, token condiviso e rinnovo dopo revoca, nessun segreto nei risultati', async (t) => {
  configure(t)
  const calls: [string, RequestInit][] = []
  let login: unknown = { ...token, expires_in_seconds: '0' }
  let status = 200
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push([url, init])
    if (url === auth) return Response.json(login)
    if (status !== 200) return new Response('fake+password&=', { status })
    const points = periods.flatMap((p, i) => metrics.map((m, j) => point(m, p, String(100 * i + j))))
    return Response.json({ GDSSDKResponse: points.reverse(), unused: 'fake-token' })
  })
  process.env.CAPITAL_IQ_USERNAME = ' '
  assert.equal(capitalIqConfigured(), false)
  await assert.rejects(capitalIq(isin), CapitalIqError)
  process.env.CAPITAL_IQ_USERNAME = 'test-user'
  assert.equal(capitalIqConfigured(), true)
  for (const invalid of ['IT0003128368', 'it0003128367', 'IBM:NYSE', isin + ' '])
    await assert.rejects(capitalIq(invalid), CapitalIqError)
  assert.equal(calls.length, 0)
  await assert.rejects(capitalIq(isin), /Autenticazione/)
  login = { ...token, access_token: 'wrong\nheader' }
  await assert.rejects(capitalIq(isin), /Autenticazione/)
  login = token
  const [result] = await Promise.all([capitalIq(isin), capitalIq(isin)])
  assert.deepEqual(
    calls.map(([url]) => url),
    [auth, auth, auth, data, data],
  )
  for (const [url, init] of calls) {
    assert.equal(init.method, 'POST')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.ok(init.signal instanceof AbortSignal)
    const headers = new Headers(init.headers)
    if (url === auth) {
      assert.equal(headers.get('authorization'), null)
      assert.equal(headers.get('content-type'), 'application/x-www-form-urlencoded')
      assert.deepEqual(Object.fromEntries(init.body as URLSearchParams), {
        username: 'test-user',
        password: 'fake+password&=',
      })
    } else {
      assert.equal(headers.get('authorization'), 'Bearer fake-token')
      assert.equal(headers.get('content-type'), 'application/json')
      assert.deepEqual(JSON.parse(String(init.body)), {
        inputRequests: periods.flatMap((periodType) =>
          metrics.map((mnemonic) => ({
            identifier: isin,
            mnemonic,
            function: 'GDSP',
            properties: { periodType, ...properties },
          })),
        ),
      })
    }
  }
  assert.doesNotMatch(JSON.stringify(result), /fake|test-user/)
  assert.equal(result.isin, isin)
  assert.equal(result.currency, 'EUR')
  assert.match(result.unit, /EUR/)
  assert.equal(result.partial, false)
  assert.deepEqual(
    result.rows.map((row) => row.period),
    ['FY', 'FY-1', 'FY-2', 'FY-3', 'FY-4'],
  )
  assert.deepEqual(result.rows[0], { period: 'FY', revenue: 0, ebitda: 1, netIncome: 2 })
  assert.deepEqual(result.rows[4], { period: 'FY-4', revenue: 400, ebitda: 401, netIncome: 402 })
  status = 401
  await assert.rejects(capitalIq(isin), /Accesso Capital IQ negato/)
  status = 429
  await assert.rejects(capitalIq(isin), /Limite Capital IQ/)
  assert.deepEqual(
    calls.slice(-3).map(([url]) => url),
    [data, auth, data],
  )
})

test('Capital IQ: mantiene gli esercizi parziali senza inventare valori o riempire i buchi', async (t) => {
  configure(t)
  const points = [
    point('IQ_NI', 'IQ_FY-3', '-0.23'),
    point('IQ_TOTAL_REV', 'IQ_FY', 0),
    point('IQ_NI', 'IQ_FY', ''),
    point('IQ_EBITDA', 'IQ_FY-1', '12,400.3'),
    { ...point('IQ_NI', 'IQ_FY-1', null), NumRows: '0', Rows: [] },
    { ...point('IQ_TOTAL_REV', 'IQ_FY-3', 10), Properties: { PeriodType: 'IQ_FY-3', CurrencyId: 'EUR' } },
    { ...point('IQ_EBITDA', 'IQ_FY', 120), ErrMsg: 'Not Entitled' },
    { ErrMsg: 'Data Unavailable' },
  ]
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(url === auth ? token : { GDSSDKResponse: points }),
  )
  const result = await capitalIq(isin)
  assert.equal(result.partial, true)
  assert.deepEqual(result.rows, [
    { period: 'FY', revenue: 0, ebitda: null, netIncome: null },
    { period: 'FY-3', revenue: 10, ebitda: null, netIncome: -0.23 },
  ])
  points.splice(0, points.length, { ErrMsg: 'Data Unavailable' })
  assert.deepEqual((await capitalIq(isin)).rows, [])
  points.push({ ErrMsg: 'Not Entitled: fake-token' })
  await assert.rejects(capitalIq(isin), /Verifica copertura e diritti/)
})

test('Capital IQ: rifiuta risultati ambigui o estranei e non propaga errori grezzi', async (t) => {
  configure(t)
  const good = point('IQ_EBITDA', 'IQ_FY', 12)
  let response: unknown
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === auth) return Response.json(token)
    if (response === undefined) throw new Error('fake-token')
    return Response.json(response)
  })
  await assert.rejects(capitalIq(isin), /Capital IQ non disponibile/)
  for (const bad of [
    null,
    { Identifier: 'US0378331005' },
    { Function: 'GDSHE' },
    { Mnemonic: 'constructor' },
    { Properties: { ...properties, periodType: 'IQ_FY+1' } },
    { Properties: { ...properties } },
    { Properties: { ...good.Properties, PeriodType: 'IQ_FY-1' } },
    { Properties: { ...good.Properties, currencyId: 'USD' } },
    { Properties: { ...good.Properties, currencyConversionModeId: 'SpotRate' } },
    { Headers: ['IQ_NI'] },
    { NumRows: '2' },
    { Rows: [{ Row: [12, 23] }] },
    { Rows: [{ Row: [12] }, { Row: [23] }] },
  ]) {
    response = { GDSSDKResponse: [bad && { ...good, ...bad }] }
    await assert.rejects(capitalIq(isin), /non coerente/)
  }
  response = { GDSSDKResponse: [good, good] }
  await assert.rejects(capitalIq(isin), /non coerente/)
  response = { ErrMsg: 'fake-token', GDSSDKResponse: [good] }
  await assert.rejects(capitalIq(isin), /non coerente/)
})
