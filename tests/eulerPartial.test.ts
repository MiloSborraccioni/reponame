import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { eulerDirectory } from '../server/directory.ts'
import { EulerError, eulerQuery, eulerReport } from '../server/eulerpool.ts'
import { financialSeries } from '../src/financialMetrics.ts'

const day = '2026-05-18'
const item = eulerDirectory('MI').get('PRY.MI')!
const kpi = {
  period: '2025-12-31',
  currency: 'EUR',
  revenue: 120e6,
  netIncome: 10e6,
}
const bundle = { isin: item.isin, kpi }
const flow = {
  period: kpi.period,
  netIncomeStartingLine: 10,
  fcf: 6,
  netOperatingCashFlow: 8,
}
const quarter = { period: '2026-03-31', revenue: 20 }

test('KPI singolo: resta un solo esercizio, senza generare confronti né recuperare P/E anonimi', () => {
  for (const metrics of [undefined, null, {}, { currency: 'EUR', valuation: { pe: 14 } }]) {
    const report = eulerReport(item, metrics, bundle, null, undefined, day)
    assert.equal(report.yearly.length, 1)
    assert.equal(report.yearly[0].revenue, kpi.revenue)
    assert.equal(report.yearly[0].operatingCash, null)
    assert.equal(report.pe, null)
    assert.equal(report.growth, null)
    assert.deepEqual(report.quarterly, [])
    assert.equal(financialSeries(report.yearly, 'revenue').points[0].change, null)
    assert.ok('warnings' in report && Array.isArray(report.warnings) && report.warnings.length)
  }
})

test('stima retrodatata o futura: non entra nei KPI, nei flussi né nei trimestri', () => {
  const estimates = [
    { isEstimate: true },
    { estimated: true },
    { isEstimated: true },
    { estimate: 'true' },
    { isForecast: 1 },
    { type: 'FORECAST' },
    { period: '2026-12-31' },
  ]
  const report = eulerReport(
    item,
    { isin: item.isin, currency: 'EUR', valuation: { pe: 12 } },
    {
      ...bundle,
      kpi: [kpi, ...estimates.map((p) => ({ ...kpi, period: '2024-12-31', ...p }))],
    },
    [flow, ...estimates.map((p) => ({ ...flow, ...p }))],
    [quarter, ...estimates.map((p) => ({ ...quarter, ...p }))],
    day,
  )
  assert.equal(report.pe, 12)
  assert.equal(report.yearly.length, 1)
  assert.equal(report.yearly[0].fcf, 6e6)
  assert.equal(report.quarterly.length, 1)
  assert.equal(report.quarterly[0].revenue, 20e6)
  for (const patch of estimates)
    assert.throws(
      () => eulerReport(item, null, { ...bundle, kpi: { ...kpi, ...patch } }, [], [], day),
      EulerError,
    )
})

test('dati mancanti e identità discordanti non sono equivalenti', () => {
  for (const conflict of [{ isin: 'ALTRO' }, { ticker: 'PRY.F' }, { currency: 'USD' }]) {
    assert.throws(() => eulerReport(item, conflict, bundle, [], [], day), EulerError)
    assert.throws(
      () => eulerReport(item, null, { ...bundle, kpi: { ...kpi, ...conflict } }, [], [], day),
      EulerError,
    )
    assert.throws(() => eulerReport(item, null, bundle, [{ ...flow, ...conflict }], [], day), EulerError)
    assert.throws(() => eulerReport(item, null, bundle, [], [{ ...quarter, ...conflict }], day), EulerError)
  }
  assert.throws(() => eulerReport(item, null, { kpi }, null, null, day), EulerError)
  const partial = { ...kpi, currency: null }
  assert.throws(() => eulerReport(item, null, { ...bundle, kpi: partial }, [], [], day), EulerError)
  const verified = eulerReport(item, null, { ...bundle, currency: 'EUR', kpi: partial }, [], [], day)
  assert.equal(verified.yearly[0].revenue, kpi.revenue)
})

function fixture(t: TestContext, respond: (resource: string, isin: string) => Response) {
  t.mock.method(Date, 'now', () => Date.parse(day + 'T12:00:00Z'))
  process.env.EULERPOOL_API_TOKEN = 'synthetic'
  t.after(() => {
    delete process.env.EULERPOOL_API_TOKEN
  })
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const [, , , , resource, isin] = new URL(url).pathname.split('/')
    calls.push(resource)
    return respond(resource, isin)
  })
  return calls
}

const report = (code: string) => eulerQuery({ action: 'eulerReport', code })
const resources = ['metrics', 'kpi', 'cashflowstatement', 'fundamentals-quarterly']

test('404 sui supplementi: conserva ogni altra serie verificata', async (t) => {
  const calls = fixture(t, (resource, isin) => {
    if (resource === 'metrics') return Response.json({})
    if (resource === 'kpi') return Response.json({ isin, kpi })
    if (resource === 'cashflowstatement') return Response.json({ error: 'synthetic' }, { status: 404 })
    return Response.json([quarter])
  })
  const result = await report('PRY.MI')
  assert.deepEqual(calls, resources)
  assert.ok('yearly' in result)
  assert.equal(result.yearly[0].income, kpi.netIncome)
  assert.equal(result.yearly[0].fcf, null)
  assert.equal(result.pe, null)
  assert.equal(result.quarterly[0].revenue, 20e6)
  assert.doesNotMatch(JSON.stringify(result), /synthetic/)
})

test('metriche temporaneamente assenti e trimestri vuoti non cancellano i flussi riconciliati', async (t) => {
  fixture(t, (resource, isin) => {
    if (resource === 'metrics') return new Response(null, { status: 503 })
    if (resource === 'kpi') return Response.json({ isin, kpi: [kpi] })
    if (resource === 'cashflowstatement') return Response.json([flow])
    return new Response(null, { status: 204 })
  })
  const result = await report('ENI.MI')
  assert.ok('yearly' in result)
  assert.equal(result.yearly[0].fcf, 6e6)
  assert.deepEqual(result.quarterly, [])
})

test('autenticazione, quota e identità bloccano subito le chiamate successive', async (t) => {
  const cases: [string, string, Response, number][] = [
    ['ENEL.MI', 'metrics', new Response('synthetic', { status: 401 }), 401],
    ['BAMI.MI', 'metrics', new Response('synthetic', { status: 402 }), 402],
    ['BMED.MI', 'kpi', new Response('synthetic', { status: 403 }), 403],
    ['ENI.MI', 'metrics', new Response(null, { status: 403 }), 403],
    ['UCG.MI', 'cashflowstatement', Response.json({ error: 'synthetic' }, { status: 403 }), 403],
    ['STLAM.MI', 'metrics', Response.json({ statusCode: 403 }), 403],
    ['BPE.MI', 'cashflowstatement', new Response('synthetic', { status: 429 }), 429],
    ['G.MI', 'cashflowstatement', new Response('quota exceeded synthetic', { status: 403 }), 403],
    ['ISP.MI', 'metrics', Response.json({ error: { code: 'RATE_LIMIT', message: 'synthetic' } }), 429],
    ['MB.MI', 'cashflowstatement', Response.json([{ ...flow, isin: 'synthetic' }]), 422],
    ['MONC.MI', 'metrics', Response.json({ ticker: 'synthetic' }), 422],
    ['PST.MI', 'kpi', Response.json({ ...bundle, isin: 'synthetic' }), 422],
  ]
  let failure: string, response: Response
  const calls = fixture(t, (resource, isin) => {
    if (resource === failure) return response
    return Response.json(resource === 'kpi' ? { isin, kpi } : {})
  })
  for (const [code, resource, res, status] of cases) {
    failure = resource
    response = res
    await assert.rejects(report(code), (e) => {
      assert.ok(e instanceof EulerError)
      assert.equal(e.status, status)
      assert.doesNotMatch(e.message, /synthetic/)
      return true
    })
    assert.deepEqual(calls.splice(0), resources.slice(0, resources.indexOf(resource) + 1))
  }
})
