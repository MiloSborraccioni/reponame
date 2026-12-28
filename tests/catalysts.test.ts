import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test, { type TestContext } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { catalysts } from '../server/catalysts.ts'

const code = 'AAPL.US'
// Still January 31 in New York. The article timestamp crosses midnight in Rome.
const now = Date.parse('2025-02-01T00:30:00Z')
const article = {
  date: '2025-01-31T18:45:00-05:00',
  title: 'Risultati & prospettive',
  content: 'CONTESTO RISERVATO',
  symbols: ['AAPL.F', code],
  link: 'https://www.example.org/news?utm_source=feed&id=4#share',
  sentiment: { polarity: 0.987, neg: 0.007 },
}
const report = {
  code,
  report_date: '2025-01-30',
  date: '2024-12-31',
  before_after_market: 'AfterMarket',
  currency: 'USD',
  actual: 2.4,
  estimate: 2.34,
  difference: 0.06,
  percent: 2.5641,
}
const fixture =
  (news: unknown, earnings: unknown): Parameters<typeof catalysts>[1] =>
  async (path, _params, _ttl, parse) =>
    parse(path === 'news' ? news : earnings)

test('EODHD: due query per un solo ticker, date del listino, cache e campi minimi', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const calls: unknown[] = []
  const data = await catalysts(code, async (path, params, ttl, parse) => {
    calls.push({ path, params, ttl })
    return parse(path === 'news' ? [article] : { earnings: [report] })
  })
  assert.deepEqual(calls, [
    { path: 'news', params: { s: code, from: '2025-01-03', to: '2025-02-01', limit: '12' }, ttl: 900000 },
    {
      path: 'calendar/earnings',
      params: { symbols: code, from: '2024-02-01', to: '2025-07-30' },
      ttl: 900000,
    },
  ])
  assert.equal(data.code, code)
  assert.deepEqual(data.news, {
    fetchedAt: now,
    expiresAt: now + 900000,
    items: [
      {
        title: article.title,
        date: '2025-01-31T23:45:00.000Z',
        polarity: 0.987,
        link: 'https://www.example.org/news?id=4',
        source: 'example.org',
      },
    ],
  })
  assert.deepEqual(data.earnings?.items, [
    {
      reportDate: '2025-01-30',
      periodEnd: '2024-12-31',
      currency: 'USD',
      session: 'AfterMarket',
      estimate: 2.34,
      actual: 2.4,
      surprisePct: 2.5641,
      upcoming: false,
    },
  ])
})

test('notizie: esclude altri listini, date non valide, duplicati e link non sicuri', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const unsafe = [
    'javascript:alert(1)',
    'http://example.org/news',
    '//example.org',
    'https://a:b@example.org',
    'https://127.0.0.1/admin',
    'https://[::1]',
    'https://foo.localhost',
    'https://example.org/?api_token=PRIVATE',
  ]
  const items = [
    ...unsafe.map((link) => ({ ...article, link })),
    { ...article, title: '   ' },
    { ...article, symbols: ['AAPL.F'] },
    { ...article, date: '2025-01-32T01:00:00Z' },
    { ...article, date: '2025-02-01T01:00:00Z' },
    { ...article, date: '2025-01-02T10:00:00Z' },
    { ...article, date: '2025-01-07T10:00:00Z', link: 'https://example.org/a', sentiment: { polarity: 2 } },
    article,
    { ...article, link: 'https://www.example.org/news?id=4' },
    { ...article, date: '2025-02-01T00:20:00Z', link: 'https://example.org/b', sentiment: { polarity: 0 } },
  ]
  const data = await catalysts(code, fixture(items, { earnings: [] }))
  assert.deepEqual(
    data.news?.items.map((n) => n.polarity),
    [0, 0.987, null],
  )
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE|CONTESTO RISERVATO/)
})

test('utili: annunci imminenti prima dello storico, non confonde zeri, assenze e sorprese', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const earnings = [
    { ...report, code: 'AAPL.F' },
    { ...report, report_date: '2025-02-30' },
    { ...report, report_date: null },
    { ...report, report_date: '2025-09-11' },
    { ...report, report_date: '2025-05-01', actual: null, percent: 0 },
    { ...report, report_date: '2024-10-31', estimate: null, difference: 0, percent: 0 },
    { ...report, report_date: '2024-07-31', actual: '0', estimate: '0', percent: 0 },
    { ...report, report_date: '2025-01-31', actual: null, percent: 0 },
    { ...report, estimate: '2.4', percent: '0' },
  ]
  const data = await catalysts(code, fixture([], { earnings }))
  assert.deepEqual(
    data.earnings?.items.map((e) => [e.reportDate, e.upcoming, e.actual, e.surprisePct]),
    [
      ['2025-01-31', true, null, null],
      ['2025-05-01', true, null, null],
      ['2025-01-30', false, 2.4, 0],
      ['2024-10-31', false, 2.4, null],
      ['2024-07-31', false, 0, null],
    ],
  )
})

test('un errore non cancella l’altro flusso e non divulga la risposta del fornitore', async () => {
  const empty = await catalysts(code, fixture([], { message: 'PRIVATE' }))
  assert.deepEqual(empty.news?.items, [])
  assert.equal(empty.earnings, null)
  const partial = await catalysts(code, async (path, _params, _ttl, parse) => {
    if (path === 'news') throw Error('PRIVATE')
    return parse({ earnings: [] })
  })
  assert.equal(partial.news, null)
  assert.deepEqual(partial.earnings?.items, [])
  await assert.rejects(
    catalysts(code, async () => {
      throw Error('PRIVATE')
    }),
    /^Error: Dati EODHD non disponibili\.$/,
  )
})

async function panel(t: TestContext) {
  const css = registerHooks({
    load(url, context, next) {
      return url.endsWith('/catalysts.css')
        ? { format: 'module', shortCircuit: true, source: '' }
        : next(url, context)
    },
  })
  t.after(() => css.deregister())
  return import('../src/catalysts.tsx')
}

test('nessuna richiesta iniziale; demo locale riconoscibile e senza collegamenti', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => {
    throw Error()
  })
  const { CatalystsPanel } = await panel(t)
  const render = (demo: boolean) => renderToStaticMarkup(createElement(CatalystsPanel, { code, demo }))
  assert.match(render(false), /Carica notizie e utili/)
  assert.doesNotMatch(render(false), /Redazione demo/)
  const demo = render(true)
  assert.match(demo, /Demo · Notizie, date e valori simulati/)
  assert.match(demo, /AAPL: ricavi/)
  assert.match(demo, /In programma/)
  assert.match(demo, /\+5,00%/)
  assert.doesNotMatch(demo, /href=|<button/)
  assert.equal(request.mock.callCount(), 0)
})

test('pannello: link senza referrer, ora di Roma, EPS e sorpresa in percentuale', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const { CatalystsResults } = await panel(t)
  const data = await catalysts(code, fixture([article], { earnings: [report] }))
  const html = renderToStaticMarkup(createElement(CatalystsResults, { data, demo: false }))
  assert.match(html, /rel="noopener noreferrer"/)
  assert.match(html, /00:45/)
  assert.match(html, /Tono \+0,987/)
  assert.match(html, /30 gen 2025/)
  assert.match(html, /Fine periodo 31 dic 2024 · EPS · USD/)
  assert.match(html, /\+2,56%/)
})
