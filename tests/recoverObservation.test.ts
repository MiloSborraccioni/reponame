import assert from 'node:assert/strict'
import test from 'node:test'
import { eulerDirectory } from '../server/directory.ts'
import { eulerQuery } from '../server/eulerpool.ts'
import { marketQuery } from '../server/eod.ts'
import { opportunities } from '../src/opportunities.ts'

test('prezzi Eulerpool mancanti: ricostruisce solo serie EODHD complete e identificate, senza cambiare il paniere settoriale', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  process.env.EULERPOOL_API_TOKEN = 'fixture'
  process.env.EODHD_API_TOKEN = 'fixture'
  const day = '2026-05-18'
  t.mock.method(Date, 'now', () => Date.parse(day + 'T14:00:00Z'))
  const catalog = eulerDirectory('PA')
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const { pathname, hostname } = new URL(url)
    calls.push(pathname)
    if (hostname === 'api.eulerpool.com') return Response.json({}, { status: 404 })
    const code = pathname.split('/').at(-1)!
    const item = catalog.get(code)!
    if (pathname.includes('fundamentals'))
      return Response.json({
        General: {
          Code: code.split('.')[0],
          Name: item.name,
          Exchange: 'PA',
          CurrencyCode: 'EUR',
          ISIN: code === 'OR.PA' ? 'IT0003128367' : item.isin,
          UpdatedAt: day,
        },
        Highlights: { MarketCapitalization: 2e9, EarningsShare: 5, DividendYield: 0.02 },
        Financials: { Income_Statement: {} },
      })
    const days =
      code === 'AC.PA' ? ['18', '18', '15', '14', '13', '12', '11'] : ['18', '15', '14', '13', '12', '11']
    return Response.json(days.map((d, i) => ({ date: `2026-05-${d}`, adjusted_close: 100 - i })))
  })
  const result = await eulerQuery({ action: 'eulerScreen', code: 'MC.PA' })
  assert.ok('recoveredBy' in result && result.recoveredBy === 'EODHD')
  assert.equal(result.price, 100)
  assert.equal(result.eps, 5)
  assert.equal(result.yieldPct, 2)
  assert.equal(calls.length, 3)
  await marketQuery({ action: 'report', code: 'MC.PA' })
  assert.equal(calls.length, 3)
  const peers = Array.from({ length: 5 }, (_, i) => ({ ...result, code: `P${i}.PA`, recoveredBy: undefined }))
  assert.equal(opportunities([result, ...peers], 'PA', day).rejected.get(result.code), 'peers')
  await assert.rejects(eulerQuery({ action: 'eulerScreen', code: 'OR.PA' }))
  assert.ok(!calls.includes('/api/eod/OR.PA'))
  await assert.rejects(eulerQuery({ action: 'eulerScreen', code: 'AC.PA' }))
})

test('nessun multiplo o flusso disponibile: preserva gli esercizi identificati senza inventare gli zeri', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  process.env.EULERPOOL_API_TOKEN = 'fixture'
  const item = eulerDirectory('AS').get('ASML.AS')!
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('/kpi/')
      ? Response.json({
          isin: item.isin,
          kpi: [{ period: '2025-12-31', currency: 'EUR', revenue: 1e8, netIncome: 1e7 }],
        })
      : Response.json({}, { status: 404 }),
  )
  const result = await eulerQuery({ action: 'eulerReport', code: 'ASML.AS' })
  assert.ok('yearly' in result)
  assert.equal(result.yearly[0].income, 1e7)
  assert.equal(result.yearly[0].fcf, null)
  assert.equal(result.pe, null)
})
