import test from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST } from '../api/market.ts'
import { milanDirectory } from '../server/directory.ts'
import { eulerCandidate, eulerReport } from '../server/eulerpool.ts'
import { opportunities } from '../src/opportunities.ts'
import { reviewOpportunity } from '../src/opportunityReview.ts'

// Synthetic values in the units of the Eulerpool OpenAPI examples.
const item = milanDirectory().find((i) => i.symbol === 'PRY.MI')!
const day = '2026-05-18'
const metrics = {
  isin: item.isin,
  ticker: 'PRY.MI',
  currency: 'EUR',
  valuation: { marketCap: 3100, pe: 12.4 },
  perShare: { eps: 1, dividendYield: 3.5 },
}
const prices = ['11', '12', '13', '14', '15', '18'].map((d, i) => ({
  date: `2026-05-${d}`,
  final: true,
  adjusted_close: 12 + i / 10,
  currency: 'EUR',
}))
const kpi = [2024, 2025].map((y, i) => ({
  period: `${y}-12-31`,
  currency: 'EUR',
  revenue: (100 + i * 10) * 1e6,
  ebit: (15 + i * 2) * 1e6,
  netIncome: (10 + i) * 1e6,
  debt: 24e6,
  cashShortTermInvestments: 12e6,
  equity: 40e6,
}))
const bundle = { isin: item.isin, ticker: 'PRY', kpi }
const cash = kpi.map(({ period }, i) => ({
  period,
  ticker: 'PRY',
  netIncomeStartingLine: 10 + i,
  fcf: 8,
  netOperatingCashFlow: 13,
}))
const quarters = [2025, 2026].map((y) => ({ period: `${y}-03-31`, revenue: 30, ebit: 5, earnings: 4 }))

test('flussi storici: riconcilia direttamente i due importi quando l’utile di partenza è diverso', () => {
  const accounts = { ...kpi[1], netOperatingCashFlow: 13e6, fcf: 8e6 }
  const flow = { ...cash[1], netIncomeStartingLine: 18 }
  const read = (patch = {}) =>
    eulerReport(item, metrics, { ...bundle, kpi: [accounts] }, [{ ...flow, ...patch }], [], day).yearly[0]
  assert.equal(read().fcf, 8e6)
  assert.equal(read().operatingCash, 13e6)
  assert.equal(read({ fcf: 5 }).fcf, null)
  assert.equal(read({ netOperatingCashFlow: 13e6 }).operatingCash, null)
  assert.equal(read({ final: false }).fcf, null)
  assert.equal(read({ estimated: true }).fcf, null)
})

test('Milano: prezzi definitivi, dividendo già percentuale, capitale e flussi riconciliati in euro', () => {
  const candidate = eulerCandidate(
    item,
    metrics,
    [...prices.toReversed(), { ...prices[0], date: '2026-05-19', final: false, adjusted_close: 1 }],
    '2026-05-19',
  )
  assert.equal(candidate.price, 12.5)
  assert.equal(candidate.yieldPct, 3.5)
  assert.equal(candidate.cap, 3.1e9)
  assert.ok(Math.abs(candidate.week! - 100 / 24) < 1e-8)
  const report = eulerReport(
    item,
    metrics,
    { ...bundle, kpi: [...kpi, { ...kpi[0], period: '2027-12-31' }] },
    cash,
    quarters,
    day,
  )
  assert.equal(report.yearly[0].netDebt, 12e6)
  assert.equal(report.yearly[0].fcf, 8e6)
  assert.equal(report.quarterly[0].revenue, 30e6)
  assert.equal(report.source, 'Eulerpool')
  const { ideas } = opportunities([candidate], 'MI', day)
  assert.equal(reviewOpportunity(ideas[0], report, day).status, 'qualified')
  assert.equal(opportunities([candidate], 'MI', '2026-05-26').excluded.stale, 1)
})

test('Milano: il campione Eulerpool distingue la mancanza di confronti dalle esclusioni per titolo', () => {
  const candidate = eulerCandidate(item, metrics, prices, day)
  const growth = { ...candidate, eps: 0.5 }
  const loss = { ...candidate, code: 'LOSS.MI', eps: -2 }
  const peers = Array.from({ length: 5 }, (_, i) => ({ ...candidate, code: `P${i}.MI`, eps: 0.4 }))
  const first = opportunities([growth, loss, ...peers.slice(0, 4)], 'MI', day)
  assert.equal(first.rejected.get(growth.code), 'peers')
  assert.equal(first.rejected.get(loss.code), 'valuation')
  assert.equal(first.ideas.length, 0)
  const next = opportunities([growth, loss, ...peers], 'MI', day)
  assert.equal(next.ideas[0].code, growth.code)
  assert.equal(next.rejected.has(growth.code), false)
  assert.equal(next.rejected.get(peers[0].code), undefined)
})

test('Milano: dati non verificabili, sedute parziali o doppie e stime non diventano opportunità', () => {
  for (const patch of [{ isin: 'IT0003128367' }, { currency: 'USD' }, { ticker: 'PRY.F' }])
    assert.throws(() => eulerCandidate(item, { ...metrics, ...patch }, prices, day))
  for (const patch of [
    { date: prices[1].date },
    { date: '2026-04-30' },
    { date: '2026-06-01' },
    { adjusted_close: null },
    { currency: 'CHF' },
    { final: false },
  ])
    assert.throws(() => eulerCandidate(item, metrics, [{ ...prices[0], ...patch }, ...prices.slice(1)], day))
  assert.throws(() =>
    eulerCandidate(
      item,
      metrics,
      [{ ...prices[0], date: '2026-05-08' }, ...prices.map((p, i) => ({ ...p, final: i !== 3 }))],
      day,
    ),
  )
  assert.throws(() => eulerReport(item, metrics, { ...bundle, isin: 'X' }, cash, quarters, day))
  assert.throws(() => eulerReport(item, metrics, bundle, cash, [{ ...quarters[0], ticker: 'OTHER' }], day))
  const report = eulerReport(
    item,
    metrics,
    bundle,
    [...cash, { ...cash[1] }],
    [{ ...quarters[0], estimated: true }],
    day,
  )
  assert.equal(report.yearly[0].fcf, null)
  assert.equal(report.quarterly.length, 0)
  assert.equal(
    eulerReport(item, metrics, bundle, [{ ...cash[1], netIncomeStartingLine: 55 }], quarters, day).yearly[0]
      .operatingCash,
    null,
  )
})

const request = (body: unknown, site = 'same-origin') =>
  new Request('http://localhost/api/market', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'sec-fetch-site': site },
    body: JSON.stringify(body),
  })
test('prova privata senza EODHD: solo titoli del catalogo, chiave lato server, cache e quota', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  delete process.env.EODHD_API_TOKEN
  delete process.env.EULERPOOL_API_TOKEN
  delete process.env.EULERPOOL_API_KEY
  const calls: string[] = []
  const responses: Record<string, unknown> = {
    metrics,
    candles: prices,
    kpi: bundle,
    cashflowstatement: cash,
    'fundamentals-quarterly': quarters,
  }
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url)
    assert.equal(path.origin, 'https://api.eulerpool.com')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer fixture-euler')
    assert.equal(init.redirect, 'error')
    assert.ok(!url.includes('fixture-euler'))
    calls.push(path.pathname)
    const resource = path.pathname.split('/')[4]
    if (path.pathname.endsWith('IT0003128367'))
      return Response.json({ error: 'fixture-euler' }, { status: 429 })
    assert.equal(
      path.pathname,
      `/api/1/equity/${resource}/${resource === 'candles' ? item.symbol : item.isin}`,
    )
    return Response.json(responses[resource])
  })
  const q = { action: 'eulerScreen', code: item.symbol }
  assert.equal((await POST(request(q))).status, 503)
  process.env.EULERPOOL_API_TOKEN = ' fixture-euler '
  const flags = await (await GET(request({}))).json()
  assert.ok(flags.eulerpool && !flags.market)
  assert.equal((await POST(request(q, 'cross-site'))).status, 403)
  for (const input of [
    { ...q, code: 'AAPL.US' },
    { ...q, code: 'NXUNKNOWN.MI' },
    { ...q, quantity: 50 },
  ])
    assert.equal((await POST(request(input))).status, 400)
  assert.equal((await POST(request({ action: 'milan', prices: false }))).status, 200)
  assert.equal(calls.length, 0)
  const screen = await POST(request(q))
  assert.equal(screen.status, 200)
  assert.equal((await screen.json()).code, item.symbol)
  assert.equal(screen.headers.get('cache-control'), 'private, no-store')
  assert.equal(calls.length, 2)
  assert.equal((await POST(request({ ...q, action: 'eulerReport' }))).status, 200)
  assert.equal(calls.length, 5)
  const denied = await POST(request({ ...q, code: 'ENEL.MI' }))
  assert.equal(denied.status, 429)
  assert.doesNotMatch(await denied.text(), /fixture-euler/)
  assert.equal(calls.length, 6)
})

test('Eulerpool: il token ha precedenza, la chiave precedente funziona anche con token vuoto', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  process.env.EULERPOOL_API_KEY = ' fixture-key '
  const headers: (string | null)[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    headers.push(new Headers(init.headers).get('Authorization'))
    return Response.json({}, { status: 401 })
  })
  for (const token of ['fixture-token', '  ', undefined]) {
    if (token === undefined) delete process.env.EULERPOOL_API_TOKEN
    else process.env.EULERPOOL_API_TOKEN = token
    const flags = await (await GET(request({}))).json()
    assert.equal(flags.eulerpool, true)
    assert.doesNotMatch(JSON.stringify(flags), /fixture-/)
    const res = await POST(request({ action: 'eulerScreen', code: 'ENEL.MI' }))
    assert.equal(res.status, 401)
    assert.doesNotMatch(await res.text(), /fixture-/)
  }
  assert.deepEqual(headers, ['Bearer fixture-token', 'Bearer fixture-key', 'Bearer fixture-key'])
})
