import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test, { type TestContext } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { europeResearch, type EuropeResearchData } from '../server/europeResearch.ts'
import { exchanges } from '../src/europe.ts'
import { validCode } from '../src/market.ts'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('/europeResearch.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { EuropeResearch, ResearchResult, requestEuropeResearch } = await import('../src/europeResearch.tsx')
css.deregister()

const isin = 'GB00B63H8491'
const other = 'CH0012221716'
const selection = { exchange: 'LSE', code: 'RR.LSE', isin, currency: 'GBX' } as const
const request = { action: 'europeResearch', exchange: 'LSE', code: 'RR.LSE', isin, kind: 'history' }
const row = {
  ...selection,
  name: 'Privato',
  close: 55,
  open: 51,
  low: 50,
  high: 56,
  previous: 52,
  volume: 12,
}
const days = ['2026-12-15', '2026-12-16']
const prices = days.map((date, i) => ({ date, close: 20 + i, adjusted_close: 16 + i, volume: 100 * i }))
const report = (exchange: string, ticker: string, currency: string) => ({
  General: {
    Exchange: exchange,
    Code: ticker,
    Name: 'Azioni',
    ISIN: isin,
    CurrencyCode: currency,
    UpdatedAt: days[0],
  },
  Highlights: { PERatio: 99 },
  Financials: {
    Income_Statement: {
      currency_symbol: 'GBP',
      yearly: {
        forecast: { date: '2026-06-30', totalRevenue: 999, isEstimate: 1 },
        current: { date: '2025-12-31', totalRevenue: 120e6, operatingIncome: 18e6 },
        prior: { date: '2024-12-31', totalRevenue: 100e6 },
        older: { date: '2023-12-31', totalRevenue: 50e6, currency_symbol: 'USD' },
      },
    },
    Cash_Flow: { currency_symbol: 'USD', yearly: { current: { date: '2025-12-31', freeCashFlow: 9e6 } } },
  },
})

function provider(t: TestContext, read: (url: URL) => Response) {
  const env = process.env
  process.env = { ...env, EODHD_API_TOKEN: 'fixture' }
  t.after(() => {
    process.env = env
  })
  let now = Date.parse('2026-12-16T22:00Z')
  let directoryIsin = isin
  t.mock.method(Date, 'now', () => now)
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (path: string, options: RequestInit) => {
    const url = new URL(path)
    calls.push(url.pathname)
    assert.equal(url.origin, 'https://eodhd.com')
    assert.doesNotMatch(path, /fixture|GB00|CH00|Privato/)
    assert.equal(options.redirect, 'error')
    if (url.pathname.includes('exchange-details'))
      return Response.json({
        data: {
          Code: url.pathname.split('/').at(-1),
          Timezone: 'Europe/London',
          TradingHours: { Close: '16:30:00' },
          ExchangeHolidays: {},
        },
      })
    if (url.pathname.includes('exchange-symbol-list')) {
      const Exchange = url.pathname.split('/').at(-1)
      const item = {
        Exchange,
        Isin: directoryIsin,
        Type: 'Common Stock',
        Currency: Exchange === 'LSE' ? 'GBX' : 'EUR',
      }
      return Response.json([
        { ...item, Code: 'RR' },
        { ...item, Code: 'A.B' },
        { ...item, Code: 'ETF', Type: 'ETF' },
        { ...item, Code: 'FX', Currency: '' },
        { ...item, Code: 'DUP' },
        { ...item, Code: 'DUP', Isin: other },
      ])
    }
    return read(url)
  })
  return {
    calls,
    changeListing: () => {
      directoryIsin = other
      now += 3600001
    },
  }
}

test('Europa · 20 piazze: prezzi e bilanci solo dove il listino EODHD conferma l’azione', async (t) => {
  const { calls } = provider(t, (url) => {
    const exchange = url.pathname.split('.').at(-1)!
    if (url.pathname === `/api/fundamentals/RR.${exchange}`)
      return Response.json(report(exchange, 'RR', exchange === 'LSE' ? 'GBX' : 'EUR'))
    assert.equal(url.pathname, `/api/eod/RR.${exchange}`)
    assert.equal(url.searchParams.get('period'), 'd')
    assert.equal(url.searchParams.get('to'), days[1])
    assert.equal(url.searchParams.get('from'), '2021-12-16')
    return Response.json(prices)
  })
  assert.equal(Object.keys(exchanges).length, 20)
  for (const exchange of Object.keys(exchanges)) {
    const code = `RR.${exchange}`
    for (const kind of ['history', 'statements']) {
      const before = calls.length
      const response = await europeResearch({ ...request, exchange, code, kind })
      if (exchange === 'MI') {
        // Milan/GEM is excluded from the EODHD directory; no substitute venue.
        assert.equal(response.status, 404)
        assert.equal(calls.length, before)
        continue
      }
      assert.equal(response.status, 200, `${kind} · ${exchange}`)
      assert.match(response.headers.get('cache-control')!, /private, no-store/)
      const data = await response.json()
      assert.equal(data.code, code)
      assert.equal(data.kind, kind)
      assert.equal(data.isin, isin)
      assert.equal(data.currency, exchange === 'LSE' ? 'GBX' : 'EUR')
      assert.equal(calls.at(-1), `/api/${kind === 'history' ? 'eod' : 'fundamentals'}/${code}`)
    }
  }
  assert.equal(calls.filter((path) => path.includes('symbol-list')).length, 19)
  assert.equal(validCode(request.code), false)
})

test('Europa · parametri, demo, sede, ISIN e anagrafica ambigua bloccano approfondimenti e fallback', async (t) => {
  const { calls } = provider(t, () => assert.fail('Chiamata a pagamento inattesa'))
  for (const patch of [
    { action: 'history' },
    { kind: 'report' },
    { quantity: 100 },
    { exchange: 'US', code: 'RR.US' },
    { exchange: 'constructor' },
    { code: 'RR.SW' },
    { code: '../RR.LSE' },
    { isin: 'GB00B63H8492' },
    { isin: '' },
  ])
    assert.equal((await europeResearch({ ...request, ...patch })).status, 400)
  process.env.EODHD_API_TOKEN = 'DeMo'
  assert.equal((await europeResearch(request)).status, 503)
  assert.equal(calls.length, 0)
  process.env.EODHD_API_TOKEN = 'fixture'
  for (const patch of [
    { isin: other },
    ...['ETF', 'FX', 'DUP', 'UNKNOWN'].map((ticker) => ({ code: ticker + '.LSE' })),
  ])
    assert.equal((await europeResearch({ ...request, ...patch })).status, 422)
  assert.ok(calls.every((path) => path.endsWith('/exchange-symbol-list/LSE')))
})

test('Europa · storico in pence, sedi e unità discordanti, sedute incomplete e serie non rettificata', async (t) => {
  let source: unknown = [
    ...prices.toReversed(),
    ...[
      { code: 'RR.F' },
      { currency: 'GBP' },
      { Exchange: 'MI' },
      { isin: other },
      { forecast: true },
      { final: false },
    ].map((patch, i) => ({
      ...prices[0],
      date: `2026-12-${['01', '02', '03', '04', '07', '08'][i]}`,
      ...patch,
    })),
    ...['2026-12-09', '2026-12-09', '2026-12-12', '2026-12-17', '2026-02-30'].map((date) => ({
      ...prices[0],
      date,
    })),
  ]
  provider(t, () => Response.json(source))
  const result = await (await europeResearch(request)).json()
  assert.equal(result.through, days[1])
  assert.equal(result.basis, 'adjusted')
  assert.deepEqual(result.bars, [
    { date: days[0], adjusted: 16, close: 20, volume: 0 },
    { date: days[1], adjusted: 17, close: 21, volume: 100 },
  ])
  const html = renderToStaticMarkup(createElement(ResearchResult, { result }))
  assert.match(html, /role="img"/)
  assert.match(html, /type="range"/)
  assert.match(html, /aria-valuetext="[^"]*17 GBX[^"]*6,25%/)
  source = [{ date: '2026-12-14', close: 19 }, prices[0]]
  const raw = await (await europeResearch(request)).json()
  assert.equal(raw.basis, 'close')
  assert.match(raw.warnings.join(' '), /2026-12-16/)
  source = [prices[0]]
  assert.equal((await europeResearch(request)).status, 422)
})

test('Europa · ticker puntato, conti GBP distinti da GBX, confronti omogenei e invalidazione dei dati', async (t) => {
  const query = { ...request, kind: 'statements', code: 'A.B.LSE' }
  const data = report('LSE', 'A.B', 'GBX')
  let patch = {}
  let status = 200
  const { calls } = provider(t, (url) => {
    assert.equal(url.pathname, '/api/fundamentals/A.B.LSE')
    return Response.json({ ...data, General: { ...data.General, ...patch } }, { status })
  })
  const result = await (await europeResearch(query)).json()
  assert.equal(result.yearly[0].currency, 'GBP')
  assert.equal(result.yearly[0].fcf, null)
  assert.equal(result.yearly.length, 3)
  assert.equal(result.pe, undefined)
  const html = renderToStaticMarkup(createElement(ResearchResult, { result }))
  assert.match(html, /\+20,00%/)
  assert.match(html, /15,00%/)
  assert.doesNotMatch(html, /100,00%|999/)
  for (patch of [
    { Exchange: 'F' },
    { Code: 'A' },
    { CurrencyCode: 'GBP' },
    { ISIN: other },
    { UpdatedAt: '2027-01-01' },
  ])
    assert.equal((await europeResearch(query)).status, 422)
  patch = {}
  data.Financials.Income_Statement.yearly.current.operatingIncome = 0
  assert.equal((await (await europeResearch(query)).json()).yearly[0].operating, 0)
  status = 429
  assert.equal((await europeResearch(query)).status, 429)
  assert.equal(
    calls.some((p) => p.includes('exchange-details') || p.includes('/eod/')),
    false,
  )
})

test('Europa · nessuna chiamata al montaggio; selezione, unità e risposta tardiva invalidano il risultato', async (t) => {
  const payloads: unknown[] = []
  const history: EuropeResearchData = {
    ...selection,
    kind: 'history',
    basis: 'close',
    through: days[1],
    warnings: [],
    bars: days.map((date) => ({ date, close: 10, volume: null })),
  }
  let reply = {}
  t.mock.method(globalThis, 'fetch', async (path: string, options: RequestInit) => {
    assert.equal(path, '/api/market')
    payloads.push(JSON.parse(String(options.body)))
    return Response.json({ ...history, ...reply })
  })
  const props = { exchange: selection.exchange, row }
  const html = renderToStaticMarkup(createElement(EuropeResearch, props))
  assert.match(html, /Storico · 1 credito/)
  assert.match(html, /Bilanci · 10 crediti/)
  const panel = EuropeResearch(props)
  for (const patch of [{ code: 'A.B.LSE' }, { isin: other }, { currency: 'GBP' }])
    assert.notEqual(EuropeResearch({ ...props, row: { ...row, ...patch } }).key, panel.key)
  assert.equal(payloads.length, 0)
  const controller = new AbortController()
  const late = requestEuropeResearch(row, 'history', controller.signal)
  controller.abort()
  await assert.rejects(late, { name: 'AbortError' })
  await assert.rejects(requestEuropeResearch(row, 'history', controller.signal), { name: 'AbortError' })
  assert.deepEqual(payloads, [request])
  for (reply of [
    { isin: other },
    { exchange: 'F' },
    { currency: 'GBP' },
    { code: 'ZZ.LSE' },
    { kind: 'statements' },
    { bars: [] },
  ])
    await assert.rejects(requestEuropeResearch(row, 'history', new AbortController().signal), /EODHD/)
})

test('Europa · un solo esercizio, bilancio assente e copertura storica indipendente', async (t) => {
  const data = report('LSE', 'RR', 'GBX')
  const { yearly } = data.Financials.Income_Statement
  let financials = { Income_Statement: { currency_symbol: 'GBP', yearly: { current: yearly.current } } }
  provider(t, (url) =>
    Response.json(url.pathname.includes('fundamentals') ? { ...data, Financials: financials } : prices),
  )
  const query = { ...request, kind: 'statements' }
  const result = await (await europeResearch(query)).json()
  assert.equal(result.yearly.length, 1)
  assert.match(result.warnings.join(' '), /crescita non calcolabile/)
  financials = {
    Income_Statement: {
      currency_symbol: 'GBP',
      yearly: { current: { ...yearly.current, date: '2027-01-01' } },
    },
  }
  assert.equal((await europeResearch(query)).status, 422)
  assert.equal((await europeResearch(request)).status, 200)
})

test('Europa · un cambio di ISIN alla scadenza dell’anagrafica impedisce il riuso dello storico', async (t) => {
  const { calls, changeListing } = provider(t, () => Response.json(prices))
  assert.equal((await europeResearch(request)).status, 200)
  changeListing()
  assert.equal((await europeResearch(request)).status, 422)
  assert.equal(calls.at(-1), '/api/exchange-symbol-list/LSE')
  assert.equal(calls.filter((path) => path.endsWith('/eod/RR.LSE')).length, 1)
})
