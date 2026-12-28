import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, execute, makeBook, stockKey, stress, type Stock } from '../src/book.ts'
import {
  feedIdentity,
  feedMapping,
  markedBook,
  reconcileFeed,
  validMapping,
  type Feed,
  type QuoteMap,
} from '../src/market.ts'
import { agenda } from '../src/priorities.ts'
import { quoteCoverage } from '../src/quoteCoverage.ts'

const a: Stock = {
  exchange: 'MI',
  symbol: 'AAA',
  isin: 'IT0003128367',
  name: 'Alpha',
  currency: 'EUR',
  quantity: 10,
  price: 80,
  cost: 85,
  sector: 'Energia',
}
const b = { ...a, symbol: 'BBB', name: 'Beta', isin: undefined }
const book = makeBook([a, b], 1, '2026-01-05', '2026-01-05')
const sale = {
  symbol: stockKey(b),
  type: 'Vendita' as const,
  date: '2026-01-06',
  price: 100,
  qty: 10,
  fee: 0,
  fx: 1,
  tactical: false,
  note: '',
}
const sold = execute(book, sale)
const now = Date.parse('2026-01-06T16:00:00Z')
const quote = { code: 'CUSTOM.MI', price: 100, previous: 98, timestamp: now }
const selected = { 'MI:AAA': quote.code }
const full: Feed = { id: feedIdentity(book.stocks), mapping: { ...selected, 'MI:BBB': 'BBB.MI' } }
const mixed: Feed = { ...full, mapping: selected, allowLocal: true, selectedOnly: true }

test('copertura: il subtotale fresco rimane disponibile senza consenso a un totale misto', () => {
  const result = quoteCoverage(book, full, [quote], now)
  assert.equal(result.marked, null)
  assert.deepEqual(result.missing, ['BBB.MI'])
  assert.deepEqual(result.used, [quote])
  assert.equal(result.subtotal, 1000)
  const partial = quoteCoverage(book, mixed, [quote], now)
  assert.equal(partial.subtotal, 1000)
  assert.equal(analyze(partial.marked!).nav, 1800)
  assert.deepEqual(partial.missing, [])
  const mismatch = { ...quote, source: 'Eulerpool' as const, isin: 'IT0004176001', session: 'open' as const }
  for (const invalid of [mismatch, { ...quote, timestamp: now - 900001 }]) {
    const rejected = quoteCoverage(book, full, [invalid], now)
    assert.equal(rejected.subtotal, null)
    assert.deepEqual(rejected.missing, [quote.code, 'BBB.MI'])
  }
})

test('avvisi: un prezzo di archivio nel flusso non fa scattare soglie, le revisioni restano attive', () => {
  const marked = markedBook(book, selected, [quote], now, true)!
  const rows = analyze(marked, marked.marks).rows
  const day = '2026-01-06'
  const thesis = {
    strategy: 'Growth',
    idea: 'A',
    watch: 'B',
    invalid: 'C',
    target: '95',
    floor: '85',
    state: 'Valida',
    review: day,
  }
  const plan = agenda(rows, { 'MI:AAA': thesis, 'MI:BBB': thesis }, day)
  assert.match(plan.items[0].label, /Obiettivo raggiunto/)
  assert.match(plan.items[1].label, /Revisione oggi/)
  assert.doesNotMatch(plan.items[1].label, /inferiore/)
  const expired = agenda(
    analyze(book, new Map()).rows,
    { 'MI:AAA': { ...thesis, target: '70', floor: '' } },
    day,
  )
  assert.doesNotMatch(expired.items[0].label, /Obiettivo raggiunto/)
})

test('la vendita totale conserva solo i codici già autorizzati e il rischio delle posizioni rimaste', () => {
  for (const feed of [full, mixed]) {
    const next = reconcileFeed(book, sold, feed)!
    assert.deepEqual(next, { ...feed, id: feedIdentity([a]), mapping: selected })
    assert.equal(reconcileFeed(sold, sold, next), next)
    const marked = markedBook(sold, next.mapping, [quote], now, next.allowLocal)!
    const { rows, day } = analyze(marked)
    assert.equal(day, null)
    assert.equal(Math.round(stress(rows, 'Energia', -10, 0)[0].impact), -100)
    assert.equal(
      agenda(
        rows,
        {
          'MI:AAA': {
            idea: 'A',
            target: '95',
            review: '',
            floor: '',
            invalid: '',
            watch: '',
            state: '',
            strategy: '',
          },
        },
        sale.date,
      ).active,
      1,
    )
    assert.ok(reconcileFeed(sold, book, next)?.suspended)
  }
  assert.equal(full.mapping['MI:BBB'], 'BBB.MI')
  assert.equal(reconcileFeed(book, execute(book, { ...sale, qty: 1 }), full), full)
  assert.equal(reconcileFeed(book, sold, null), null)
})

test('nessuna attivazione su aggiunte, rimozioni non provate, identità cambiate o codici corretti', () => {
  const changed = [
    { ...sold, trades: [] },
    { ...sold, trades: [{ ...sold.trades[0], qty: 1 }] },
    { ...sold, demo: true },
    ...[
      { isin: undefined },
      { isin: 'US0378331005' },
      { name: 'Altra' },
      { symbol: 'XYZ' },
      { currency: 'USD' as const },
    ].map((change) => ({ ...sold, stocks: [{ ...a, ...change }] })),
    { ...book, stocks: [...book.stocks, { ...b, symbol: 'CCC' }] },
  ]
  for (const next of changed) {
    const suspended = reconcileFeed(book, next, mixed)!
    assert.ok(suspended.suspended)
    assert.ok(reconcileFeed(next, book, suspended)?.suspended)
  }
  assert.ok(reconcileFeed(book, sold, { ...mixed, mapping: { 'MI:BBB': 'BBB.MI' } })?.suspended)
  assert.ok(reconcileFeed(book, sold, { ...mixed, selectedOnly: undefined })?.suspended)
  assert.ok(reconcileFeed(sold, sold, full)?.suspended)
  const legacy = makeBook([{ ...b, exchange: 'EPA', symbol: 'ENGIE', name: 'Engie' }], 1, '')
  assert.ok(
    reconcileFeed(legacy, legacy, {
      id: feedIdentity(legacy.stocks),
      mapping: { 'EPA:ENGIE': 'ENGIE.PA' },
    })?.suspended,
  )
})

test('solo il consenso misto ammette 1–50 codici distinti per una parte delle posizioni', () => {
  const stocks = Array.from({ length: 16 }, (_, i) => ({ ...b, symbol: `S${i}` }))
  const many = makeBook([...stocks, { ...b, exchange: 'LSE' }], 1, '')
  const first15 = feedMapping({ ...many, stocks: stocks.slice(0, 15) })
  assert.equal(validMapping(many, first15), false)
  assert.equal(validMapping(many, first15, true), true)
  const invalidMappings: QuoteMap[] = [
    {},
    { 'MI:S0': 'X.MI', 'MI:S1': 'X.MI' },
    { 'MI:S0': '' },
    { 'MI:S0': 'X.PA' },
    { 'MI:OTHER': 'X.MI' },
    { 'LSE:BBB': 'BBB.MI' },
  ]
  for (const invalid of invalidMappings) assert.equal(validMapping(many, invalid, true), false)
  const fiftyOne = makeBook(
    Array.from({ length: 51 }, (_, i) => ({ ...b, symbol: `S${i}` })),
    1,
    '',
  )
  assert.equal(validMapping(fiftyOne, feedMapping(fiftyOne)), false)
  const top50 = feedMapping({ ...fiftyOne, stocks: fiftyOne.stocks.slice(0, 50) })
  assert.ok(validMapping(fiftyOne, top50, true))
  const consent = { id: feedIdentity(fiftyOne.stocks), mapping: top50, allowLocal: true, selectedOnly: true }
  assert.ok(reconcileFeed(fiftyOne, fiftyOne, consent)?.suspended)
  assert.ok(!reconcileFeed(fiftyOne, fiftyOne, { ...consent, intraday: true })?.suspended)
  const subset = { 'MI:S0': 'S0.MI' }
  const prices = ['S0.MI', 'S1.MI'].map((code) => ({ ...quote, code }))
  assert.equal(markedBook(many, subset, prices, now), null)
  const marked = markedBook(many, subset, prices, now, true)!
  assert.equal(marked.stocks[0].price, 100)
  assert.equal(marked.stocks[1].price, 80)
  assert.equal(marked.local.length, 16)
  assert.ok(marked.local.includes('LSE:BBB'))
  assert.equal(analyze(marked).day, null)
  assert.equal(markedBook(book, selected, [{ ...quote, timestamp: 0 }], now, true), null)
  assert.equal(
    markedBook(book, selected, [{ ...quote, source: 'Euronext', isin: 'US0378331005' }], now, true),
    null,
  )
})

test('il pannello distingue locale, sospeso e misto senza inviare richieste al montaggio', async (t) => {
  const css = registerHooks({
    load(url, context, next) {
      return url.endsWith('.css')
        ? { format: 'module', source: '', shortCircuit: true }
        : next(url, context)
    },
  })
  const { FeedPanel, useQuotes } = await import('../src/quotes.tsx')
  css.deregister()
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Chiamata inattesa'))
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  function render(saved: Feed | null) {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: () => JSON.stringify(saved) },
    })
    function Panel() {
      const feed = useQuotes(book, true)
      return createElement(FeedPanel, { book, feed, enabled: true })
    }
    return renderToStaticMarkup(createElement(Panel))
  }
  assert.match(render(null), /Aggiornamento automatico non attivo/)
  assert.match(render({ ...full, id: feedIdentity([a]) }), /Automazione sospesa/)
  const html = render(mixed)
  assert.match(html, /Dettagli copertura/)
  assert.match(html, /Totale di archivio/)
  assert.match(html, /Selezionati: 1 \/ 50 · Solo locali: 1/)
  assert.match(html, /Solo locale/)
  assert.match(html, /CUSTOM.MI/)
  assert.equal(fetch.mock.callCount(), 0)
})
