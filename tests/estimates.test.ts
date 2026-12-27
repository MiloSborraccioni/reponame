import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { estimates } from '../server/estimates.ts'

const eps = {
  requestId: 'AAPL-USA',
  fsymId: 'MH33D6-R',
  periodicity: 'ANN',
  metric: 'EPS',
  fiscalPeriod: 1,
  fiscalYear: 2027,
  fiscalEndDate: '2027-09-25',
  relativePeriod: 1,
  estimateDate: '2026-10-30',
  currency: 'ESTIMATE',
  estimateCurrency: 'USD',
  mean: 9,
  median: 8.8,
  standardDeviation: 0.42,
  low: 7.5,
  high: 10.3,
  estimateCount: 33,
  up: 12,
  down: 3,
}
const month = { ...eps, relativePeriod: 2, estimateDate: '2026-09-30', mean: 8 }
const quarter = { ...month, estimateDate: '2026-07-31', mean: 10 }

function fixture(t: TestContext, id = eps.requestId) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-01T10:00:00Z') })
  const env = process.env
  process.env = { ...env, FACTSET_USERNAME_SERIAL: 'fixture', FACTSET_API_KEY: 'fixture' }
  t.after(() => {
    process.env = env
  })
  let response: unknown
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL, options: RequestInit) => {
    assert.equal(options.method, 'GET')
    assert.equal(
      url.origin + url.pathname,
      'https://api.factset.com/content/factset-estimates/v2/rolling-consensus',
    )
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      ids: id,
      metrics: 'EPS,SALES,EBITDA',
      frequency: 'D',
      periodicity: 'ANN',
      currency: 'ESTIMATE',
      relativeFiscalStart: '1',
      relativeFiscalEnd: '3',
      startDate: '2026-07-20',
      endDate: '2026-11-01',
    })
    return Response.json(response)
  })
  return async (...data: unknown[]) => {
    response = { data }
    const before = fetch.mock.callCount()
    const result = await estimates(id)
    assert.equal(fetch.mock.callCount(), before + 1)
    return result
  }
}

test('una sola richiesta giornaliera; confronti ancorati alla rilevazione, anche dopo il cambio di esercizio', async (t) => {
  const fy2 = { ...eps, fiscalYear: 2028, fiscalEndDate: '2028-09-30', relativePeriod: 2, mean: 11 }
  const run = fixture(t)
  const result = await run(
    quarter,
    { ...eps, estimateDate: '2026-11-02' },
    { ...month, estimateDate: '2026-10-01', mean: 42 },
    { ...quarter, estimateDate: '2026-08-03', mean: 31 },
    fy2,
    month,
    { ...fy2, relativePeriod: 3, estimateDate: month.estimateDate, mean: 10 },
    eps,
    { ...eps, metric: 'SALES', mean: 412345.5, currency: 'USD' },
    { ...eps, metric: 'EBITDA', mean: 130987.5 },
  )
  assert.equal(result.id, 'AAPL-USA')
  assert.equal(result.asOf, eps.estimateDate)
  assert.deepEqual(
    result.rows.map((r) => [r.relativePeriod, r.metric, r.mean]),
    [
      [1, 'EPS', 9],
      [1, 'SALES', 412345.5],
      [1, 'EBITDA', 130987.5],
      [2, 'EPS', 11],
    ],
  )
  assert.deepEqual(result.rows[0], {
    fsymId: 'MH33D6-R',
    metric: 'EPS',
    relativePeriod: 1,
    fiscalEndDate: eps.fiscalEndDate,
    estimateDate: eps.estimateDate,
    currency: 'USD',
    mean: 9,
    median: 8.8,
    low: 7.5,
    high: 10.3,
    standardDeviation: 0.42,
    estimateCount: 33,
    revision30: { estimateDate: month.estimateDate, mean: 8, changePct: 12.5 },
    revision90: { estimateDate: quarter.estimateDate, mean: 10, changePct: -10 },
  })
  assert.equal(result.rows[1].revision30, null)
  assert.equal(result.rows[3].revision30?.changePct, 10)
  assert.equal(result.rows[3].revision90, null)
})

test('nessuna revisione fra date fiscali, titoli, periodicità, metriche o valute diverse', async (t) => {
  const run = fixture(t)
  for (const patch of [
    { fiscalEndDate: '2027-09-30' },
    { fiscalEndDate: '2027-02-30' },
    { fsymId: '123456-R' },
    { requestId: 'MSFT-USA' },
    { periodicity: 'QTR' },
    { metric: 'SALES' },
    { estimateCurrency: 'EUR' },
    { currency: 'EUR' },
    { estimateCurrency: null },
    { estimateDate: '2026-09-22' },
    { estimateDate: '2026-10-01' },
    { mean: null },
    { mean: 0 },
    { mean: '8' },
    { estimateCount: 0 },
  ]) {
    const { rows } = await run(eps, { ...month, ...patch })
    assert.equal(rows[0].revision30, null, JSON.stringify(patch))
  }
  assert.equal((await run(eps, month, { ...month, mean: 13 })).rows[0].revision30, null)
})

test('non riempie i vuoti con valori precedenti; mantiene gli zeri e scarta valori non finiti', async (t) => {
  const run = fixture(t)
  const result = await run(
    null,
    {},
    { ...month, metric: 'EBITDA', estimateDate: '2026-10-29' },
    { ...eps, high: Infinity, low: null, standardDeviation: -1, median: 0, mean: NaN, estimateCount: 3.5 },
    { ...eps, metric: 'SALES', estimateCount: 0, mean: 0, estimateCurrency: null },
    month,
  )
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result)
  assert.equal(result.rows.length, 2)
  const [a, b] = result.rows
  assert.equal(a.mean, null)
  assert.equal(a.high, null)
  assert.equal(a.low, null)
  assert.equal(a.median, 0)
  assert.equal(a.estimateCount, null)
  assert.equal(a.standardDeviation, null)
  assert.equal(a.revision30, null)
  assert.equal(b.estimateCount, 0)
  assert.equal(b.currency, null)
  assert.equal(b.mean, null)
})

test('il passaggio da una perdita a zero è una revisione positiva', async (t) => {
  const run = fixture(t)
  const { rows } = await run({ ...eps, mean: 0 }, { ...month, mean: -1.5 }, { ...quarter, mean: 0 })
  assert.equal(rows[0].revision30?.changePct, 100)
  assert.equal(rows[0].revision90, null)
})

test('esclude combinazioni di titoli diversi nella stessa rilevazione', async (t) => {
  const run = fixture(t)
  await assert.rejects(run(eps, { ...eps, metric: 'SALES', fsymId: '123456-R' }), /non univoco/)
})

test('con un ID regionale richiede corrispondenza esatta del titolo corrente', async (t) => {
  const run = fixture(t, eps.fsymId)
  const current = { ...eps, requestId: eps.fsymId }
  const { rows } = await run(current, { ...month, requestId: eps.fsymId })
  assert.equal(rows[0].revision30?.changePct, 12.5)
  await assert.rejects(run({ ...current, fsymId: '123456-R' }), /diverso/)
})

test('nessuna copertura recente', async (t) => {
  const run = fixture(t)
  const empty = { id: 'AAPL-USA', asOf: null, rows: [] }
  assert.deepEqual(await run(), empty)
  assert.deepEqual(await run(month, quarter, { ...eps, relativePeriod: 3 }), empty)
})
