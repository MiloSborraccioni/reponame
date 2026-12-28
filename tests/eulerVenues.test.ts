import test from 'node:test'
import assert from 'node:assert/strict'
import { eulerDirectory } from '../server/directory.ts'
import { eulerQuery, eulerCandidate, eulerReport } from '../server/eulerpool.ts'
import { directoryCode } from '../src/listingSearch.ts'
import { venues } from '../src/market.ts'

test('cataloghi europei: solo ISIN verificabili e ticker univoci della sede richiesta', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  process.env.EULERPOOL_API_TOKEN = 'fixture'
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Nessuna chiamata esterna'))
  for (const venue of Object.keys(venues).filter((v) => v !== 'US')) {
    const result = await eulerQuery({ action: 'eulerCatalog', venue })
    assert.ok('items' in result && result.items.length)
    const codes = result.items.map(directoryCode)
    assert.equal(codes.length, new Set(codes).size)
    assert.ok(
      result.items.every((i) => i.currency === 'EUR' && i.isin && directoryCode(i).endsWith('.' + venue)),
    )
  }
  for (const venue of ['US', 'DE', '__proto__', 'MI/', ''])
    await assert.rejects(eulerQuery({ action: 'eulerCatalog', venue }))
  await assert.rejects(eulerQuery({ action: 'eulerScreen', code: 'ASML.PA' }))
  assert.equal(fetch.mock.callCount(), 0)
})

test('Xetra usa SAP.DE per le chiusure e SAP.XETRA per Meridian; Francoforte non è Xetra', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  process.env.EULERPOOL_API_TOKEN = 'fixture'
  const item = eulerDirectory('XETRA').get('SAP.XETRA')!
  const metrics = { isin: item.isin, ticker: 'SAP', currency: 'EUR', valuation: { marketCap: 30 } }
  const candles = ['11', '12', '13', '14', '15', '18'].map((d) => ({
    date: `2026-05-${d}`,
    final: true,
    currency: 'EUR',
    ticker: 'SAP.DE',
    adjusted_close: 100,
  }))
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(new URL(url).pathname)
    return Response.json(url.includes('candles') ? candles : metrics)
  })
  const result = await eulerQuery({ action: 'eulerScreen', code: 'SAP.XETRA' })
  assert.ok('code' in result && result.code === 'SAP.XETRA')
  assert.deepEqual(urls, ['/api/1/equity/metrics/DE0007164600', '/api/1/equity/candles/SAP.DE'])
  assert.throws(() => eulerCandidate(item, { ...metrics, ticker: 'SAP.F' }, candles, '2026-05-18'))
  const frankfurt = eulerDirectory('F').get('RRU.F')!
  assert.equal(
    eulerCandidate(
      frankfurt,
      { ...metrics, isin: frankfurt.isin, ticker: 'RRU' },
      candles.map((c) => ({ ...c, ticker: 'RRU.F' })),
      '2026-05-18',
    ).code,
    'RRU.F',
  )
})

test('un bilancio statunitense identificato resta in USD, senza conversione implicita', () => {
  const item = eulerDirectory('US').get('AAPL.US')!
  const metrics = { isin: item.isin, currency: 'USD', ticker: 'AAPL' }
  const kpi = [{ period: '2025-09-30', currency: 'USD', revenue: 2e8 }]
  const report = eulerReport(item, metrics, { isin: item.isin, kpi }, [], [], '2026-01-10')
  assert.equal(report.yearly[0].currency, 'USD')
  assert.equal(report.code, 'AAPL.US')
  assert.equal(report.exchange, 'US')
  assert.throws(() =>
    eulerReport(item, { ...metrics, currency: 'EUR' }, { isin: item.isin, kpi }, [], [], '2026-01-10'),
  )
})
