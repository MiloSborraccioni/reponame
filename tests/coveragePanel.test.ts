import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Coverage } from '../src/coverage.ts'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('/coveragePanel.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { CoveragePanel, CoverageMetrics, checkCoverage } = await import('../src/coveragePanel.tsx')
css.deregister()

const unexpected = () => assert.fail('Chiamata inattesa')
const items = Array.from({ length: 5 }, (_, i) => ({
  code: `TEST${i}.MI`,
  isin: 'XX0000000000',
  currency: 'EUR',
  name: 'Nome locale',
}))
function fixture(code: string): Coverage {
  return {
    code,
    checkedAt: Date.UTC(2026, 2, 18),
    listing: { code, name: 'Nome pubblicato', currency: 'EUR', isin: null },
    quote: { code, price: 12.5, timestamp: 0, previous: null, closeDate: '2026-03-17' },
    history: { count: 90, last: '2026-03-17' },
    report: { name: 'Nome pubblicato', quarterly: 5, yearly: 3 },
    news: 0,
    earnings: null,
    issues: { earnings: 'Calendario non disponibile' },
  }
}

test('nessuna richiesta al montaggio; limite da 1 a 15 e consenso esplicito', (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', unexpected)
  const render = (list: typeof items, disabled = false) =>
    renderToStaticMarkup(createElement(CoveragePanel, { items: list, disabled, onConflict: unexpected }))
  assert.match(render(items), /Verifica copertura/)
  assert.match(render(items), /6 richieste per codice/)
  assert.doesNotMatch(render(items), /disabled/)
  assert.match(render([], false), /disabled/)
  assert.match(render(Array(16).fill(items[0])), /disabled/)
  assert.match(render(items, true), /disabled/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('due richieste alla volta, solo ticker, errori isolati e conflitti solo su dati presenti', async (t) => {
  const queue = new AbortController()
  const seen: string[] = []
  let inFlight = 0,
    max = 0
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const query = JSON.parse(String(init.body))
    assert.deepEqual(query, { action: 'coverage', code: items[seen.length].code })
    assert.equal(init.signal, queue.signal)
    const index = seen.push(query.code) - 1
    max = Math.max(max, ++inFlight)
    await new Promise<void>((done) => setImmediate(done))
    inFlight--
    if (index === 1) return Response.json({ error: 'Errore del titolo' }, { status: 404 })
    const data = fixture(query.code)
    if (index === 2) data.listing!.isin = 'XX0000000001'
    if (index === 3) data.listing!.currency = 'USD'
    if (index === 4) data.listing = null
    return Response.json(data)
  })
  const results = new Map<string, Coverage | null>()
  const conflicts: string[] = []
  const error = await checkCoverage(
    items,
    queue,
    (code, data) => results.set(code, data),
    (codes) => conflicts.push(...codes),
  )
  assert.equal(error, '')
  assert.equal(max, 2)
  assert.equal(results.size, items.length)
  assert.deepEqual(
    [...results].filter(([, data]) => !data),
    [[items[1].code, null]],
  )
  assert.deepEqual(conflicts.sort(), [items[2].code, items[3].code])
})

test('annullamento e limiti globali fermano la coda e ignorano risposte tardive', async (t) => {
  for (const message of ['', 'EODHD: quota esaurita', 'Troppe richieste.']) {
    const queue = new AbortController()
    const fetch = t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ error: message }, { status: 429 }),
    )
    const task = checkCoverage(items, queue, unexpected, unexpected)
    if (!message) queue.abort()
    assert.equal(await task, message)
    assert.equal(queue.signal.aborted, true)
    assert.equal(fetch.mock.callCount(), 2)
    fetch.mock.restore()
  }
})

test('chiusura senza orario, periodi, zero notizie e dati mancanti distinti', () => {
  const item = items[0]
  const data = fixture(item.code)
  const render = () => renderToStaticMarkup(createElement(CoverageMetrics, { item, data }))
  const html = render()
  assert.match(html, /Nome pubblicato/)
  assert.match(html, /chiusura EOD/)
  assert.match(html, /12,50 EUR · 17 mar 2026/)
  assert.doesNotMatch(html, /1970|Roma|class="red"/)
  assert.match(html, /Trimestrali: 5 · Annuali: 3/)
  data.report!.statementCode = 'RR.LSE'
  assert.match(render(), /Infrannuali: 5 · Annuali: 3/)
  assert.match(render(), /Bilanci da RR.LSE/)
  assert.match(html, /Notizie<\/dt><dd>0/)
  assert.match(html, /Calendario non disponibile/)
  data.quote = null
  assert.match(render(), /Prezzo assente/)
  data.issues.quote = 'Prezzo scaduto'
  assert.match(render(), /Prezzo scaduto/)
})

test('Milano mostra il prezzo indipendente dal punteggio nullo di EODHD', () => {
  const item = items[0]
  const data: Coverage = {
    code: item.code,
    checkedAt: Date.now(),
    listing: null,
    quote: null,
    report: null,
    history: null,
    news: null,
    earnings: null,
    issues: { quote: 'Errore EODHD' },
    milan: {
      ...item,
      unavailable: false,
      quote: {
        source: 'Euronext',
        segment: 'MTAA',
        code: item.code,
        price: 17.24,
        timestamp: Date.now(),
        previous: null,
      },
    },
  }
  const html = renderToStaticMarkup(createElement(CoverageMetrics, { item, data }))
  assert.match(html, /Euronext · ultimo scambio differito · MTAA/)
  assert.match(html, /17,24 €/)
  assert.match(html, /EODHD · 0\/6/)
  assert.doesNotMatch(html, /Errore EODHD|Non trovato/)
})
