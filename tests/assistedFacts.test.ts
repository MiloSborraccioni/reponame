import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { assistedFacts } from '../src/assistedFacts.ts'
import { analyze, makeBook, today, type Stock } from '../src/book.ts'
import type { Period, Report } from '../src/market.ts'
import { statementKey } from '../src/statementHistory.ts'

const day = '2026-05-03'
const stock: Stock = {
  symbol: 'TEST',
  exchange: 'NASDAQ',
  name: 'Società riservata',
  sector: 'Industria',
  currency: 'USD',
  isin: 'US0378331005',
  price: 7213,
  cost: 8744,
  quantity: 9541,
}
const period = (date: string, patch: Partial<Period> = {}): Period => ({
  date,
  filed: date,
  currency: 'USD',
  revenue: 1000000,
  income: 100000,
  operating: 200000,
  fcf: 50000,
  equity: 840000,
  assets: 900000,
  netDebt: 264000,
  operatingCash: 97000,
  ...patch,
})
const annual = period('2025-12-31', { revenue: 1250000 })
const report: Report = {
  name: stock.name,
  code: 'TEST.US',
  exchange: 'US',
  isin: stock.isin,
  asOf: day,
  pe: 5782,
  growth: 7325,
  roe: null,
  margin: null,
  yearly: [annual, period('2024-12-31')],
  quarterly: [period('2026-03-31', { income: 90000 }), period('2025-03-31')],
  warnings: ['Nota privata della fonte'],
}
const both = { market: true, eulerpool: true }
const onlyMarket = { ...both, eulerpool: false }
const noop = () => {}

function fixture(t: TestContext, stocks: Stock[] = [stock, { ...stock, symbol: 'ALT' }]) {
  t.mock.method(Date, 'now', () => Date.parse(day + 'T17:00Z'))
  const book = makeBook(stocks, 1, day, day)
  const rows = analyze(book).rows
  const controller = new AbortController()
  const calls: {
    url: string
    payload: unknown
    signal?: AbortSignal | null
  }[] = []
  const responses: Response[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({
      url,
      payload: JSON.parse(String(init.body)),
      signal: init.signal,
    })
    return responses.shift() ?? Response.json({}, { status: 500 })
  })
  return {
    book,
    rows,
    controller,
    signal: controller.signal,
    calls,
    responses,
  }
}

test('solo posizioni selezionate, solo rapporti derivati nel riepilogo, nessuna scrittura', async (t) => {
  const { book, rows, signal, calls, responses } = fixture(t)
  const s = rows[0]
  book.theses[s.id] = {
    strategy: 'Growth',
    state: 'Da definire',
    idea: 'Idea privata',
    watch: 'Nota riservata',
    invalid: 'Soglia privata',
    review: '',
    target: '',
    floor: '',
  }
  const before = structuredClone(book)
  responses.push(Response.json(report))
  const progress: string[] = []
  const facts = await assistedFacts(book, [s], both, signal, (message) => progress.push(message))
  assert.equal(facts.length, 1)
  const [fact] = facts
  assert.equal(fact.s, s)
  assert.equal(fact.id, s.id)
  assert.equal(fact.verified, true)
  assert.match(fact.summary, /EODHD 2026-05-03 parziale/)
  assert.match(fact.summary, /Anno 2025-12-31 vs 2024-12-31; ricavi a\/a 25\.00%/)
  assert.match(fact.summary, /margine op\. 16\.00%; Δ a\/a -4\.00 pp/)
  assert.match(fact.summary, /Trimestre 2026-03-31 vs 2025-03-31; .*utile a\/a -10\.00%/)
  assert.match(fact.summary, /FCF\/utile 55\.56%/)
  assert.ok(fact.summary.length <= 440)
  assert.doesNotMatch(
    fact.summary,
    /TEST|NASDAQ|riservata|privata|US0378331005|7213|8744|9541|1250000|5782|7325/,
  )
  assert.match(fact.draft.idea, /Società riservata/)
  assert.match(fact.draft.watch, /Base EODHD trimestrale 2026-03-31/)
  assert.match(fact.draft.invalid, /Ipotesi smentita/)
  assert.match(progress[0], /1\/1/)
  assert.deepEqual(calls, [
    {
      url: '/api/market',
      payload: { action: 'report', code: report.code },
      signal,
    },
  ])
  assert.equal(calls[0].signal, signal)
  assert.deepEqual(book, before)
})

test('un errore di copertura non blocca la coda; le lacune non diventano zeri', async (t) => {
  const { book, rows, signal, calls, responses } = fixture(t)
  responses.push(
    Response.json({ error: 'Errore privato' }, { status: 422 }),
    Response.json({ ...report, yearly: [annual], quarterly: [] }),
  )
  const facts = await assistedFacts(book, rows.reverse(), onlyMarket, signal, noop)
  assert.equal(calls.length, 2)
  assert.deepEqual(
    facts.map((r) => r.id),
    rows.map((s) => s.id),
  )
  assert.ok(facts[0].draft.idea && !facts[0].verified)
  assert.doesNotMatch(facts[0].summary, /privato/)
  assert.equal(facts[1].verified, true)
  assert.match(facts[1].summary, /senza omologo; ricavi a\/a n\.d\./)
  assert.match(facts[1].summary, /Trimestre n\.d\./)
})

test('ISIN, sede, data e discordanza fra fornitori escludono gli indicatori', async (t) => {
  const { book, rows, signal, responses } = fixture(t)
  for (const change of [
    { isin: 'US5949181045' },
    { exchange: 'MI' },
    { asOf: '2026-05-04' },
    { source: 'Fonte privata' },
    { statementCode: 'ALT.SW' },
  ]) {
    responses.push(Response.json({ ...report, ...change }))
    const [fact] = await assistedFacts(book, [rows[0]], onlyMarket, signal, noop)
    assert.equal(fact.verified, false)
    assert.doesNotMatch(fact.summary, /%|privata/)
  }
  responses.push(
    Response.json({ ...report, pe: null }),
    Response.json({
      ...report,
      source: 'Eulerpool',
      yearly: [{ ...annual, revenue: 56789 }, report.yearly[1]],
    }),
  )
  const [conflict] = await assistedFacts(book, [rows[0]], both, signal, noop)
  assert.equal(conflict.verified, false)
  assert.match(conflict.summary, /discordanti/)
  assert.doesNotMatch(conflict.draft.watch, /EODHD|Eulerpool/)
})

test('un’altra sede vale solo per il bilancio e solo col medesimo ISIN nel catalogo e nella risposta', async (t) => {
  const { book, rows, signal, calls, responses } = fixture(t, [
    { ...stock, exchange: 'ALTRO', symbol: 'LOCAL', currency: 'EUR' },
  ])
  const item = {
    symbol: 'ALT.MI',
    mic: 'XMIL',
    currency: 'EUR',
    isin: stock.isin,
  }
  const other = { ...item, isin: 'US5949181045' }
  const listing = {
    ...report,
    code: 'ALT.MI',
    exchange: 'MI',
    source: 'Eulerpool',
    yearly: [{ ...annual, currency: 'EUR' }],
    quarterly: [],
  }
  responses.push(
    Response.json({ items: [other] }),
    Response.json({ items: [item] }),
    Response.json({ ...listing, isin: other.isin }),
    Response.json({ items: [other, item] }),
    Response.json(listing),
  )
  const load = async () =>
    (await assistedFacts(book, rows, { market: false, eulerpool: true }, signal, noop))[0]
  assert.equal((await load()).verified, false)
  assert.equal((await load()).verified, false)
  const fact = await load()
  assert.equal(fact.verified, true)
  assert.equal(fact.issuerCode, 'ALT.MI')
  assert.equal(fact.s, rows[0])
  assert.equal(fact.id, 'ALTRO:LOCAL')
  assert.match(fact.summary, /Eulerpool .*emittente/)
  assert.doesNotMatch(fact.summary, /ALT|LOCAL|US0378331005/)
  assert.deepEqual(
    calls.map((c) => c.url),
    ['/api/directory', '/api/directory', '/api/market', '/api/directory', '/api/market'],
  )
  assert.deepEqual(calls[0].payload, { q: stock.isin })
  assert.deepEqual(calls[4].payload, { action: 'eulerReport', code: 'ALT.MI' })
  assert.ok(calls.every((c) => c.signal === signal))
})

test('401/402/403/429 e annullamento fermano le richieste ma non eliminano le bozze', async (t) => {
  const { book, rows, controller, signal, calls, responses } = fixture(t)
  for (const status of [401, 402, 403, 429]) {
    calls.length = 0
    responses.push(new Response(null, { status }))
    const facts = await assistedFacts(book, rows, both, signal, noop)
    assert.equal(calls.length, 1)
    assert.ok(facts[0].stopped)
    assert.equal(facts.length, 2)
    assert.ok(facts.every((r) => !r.verified && r.draft.idea && r.draft.watch && r.draft.invalid))
  }
  calls.length = 0
  responses.push(Response.json({ ...report, yearly: [annual] }), new Response(null, { status: 429 }))
  const [first, second] = await assistedFacts(book, rows, both, signal, noop)
  assert.equal(calls.length, 2)
  assert.ok(first.verified && first.stopped && !second.verified)
  calls.length = 0
  responses.push(Response.json(report))
  const cancelled = await assistedFacts(book, rows, both, signal, (text) => {
    if (text.includes('2/2')) controller.abort()
  })
  assert.equal(calls.length, 1)
  assert.ok(cancelled[0].verified && !cancelled[1].verified)
  assert.ok(cancelled.every((r) => r.draft.idea))
})

test('al massimo 15 titoli interrogati con due fonti, una bozza per ogni riga', async (t) => {
  const stocks = Array.from({ length: 16 }, (_, i) => ({ ...stock, symbol: `SYM${i}` }))
  const { book, rows, signal, calls, responses } = fixture(t, stocks)
  for (const row of rows) {
    responses.push(
      new Response(null, { status: 422 }),
      Response.json({ ...report, code: `${row.symbol}.US`, source: 'Eulerpool' }),
    )
  }
  const facts = await assistedFacts(book, rows, both, signal, noop)
  assert.equal(calls.length, 30)
  assert.ok(calls.every((c) => c.signal === signal))
  assert.equal(facts.length, 16)
  assert.equal(facts.filter((f) => f.verified).length, 15)
  assert.ok(facts.every((f) => f.summary.length <= 440 && f.draft.idea))
  assert.match(facts[15].summary, /Limite/)
})

test('nessuna richiesta per demo, ISIN non valido o fonti assenti; archivio solo locale', async (t) => {
  const { book, rows, signal, calls } = fixture(t)
  const key = statementKey(rows[0])
  const date = today()
  book.statementHistory = {
    [key]: [
      {
        key,
        asOf: date,
        captured: date,
        source: 'EODHD',
        partial: true,
        rules: [],
        annual: null,
        quarter: {
          date,
          previous: null,
          salesYoY: null,
          operatingMargin: 15,
          incomeYoY: null,
          marginChangePP: null,
          fcfToIncome: null,
          fcfMargin: null,
        },
      },
    ],
  }
  const [archive] = await assistedFacts(book, rows, { market: false, eulerpool: false }, signal, noop)
  assert.ok(!archive.verified && archive.statements?.quarter)
  assert.doesNotMatch(archive.summary, /%|EODHD/)
  const [demo] = await assistedFacts({ ...book, demo: true }, rows, both, signal, noop)
  assert.equal(demo.statements, undefined)
  const [invalid] = await assistedFacts(book, [{ ...rows[0], isin: 'US0378331006' }], both, signal, noop)
  assert.match(invalid.summary, /ISIN/)
  assert.equal(calls.length, 0)
})
