import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook, type Book, type Stock } from '../src/book.ts'
import { opportunities } from '../src/opportunities.ts'
import { ideaScenarios, manualThresholds, portfolioFit } from '../src/opportunityTools.tsx'
import type { Candidate, Report } from '../src/market.ts'
import { OpportunityOutcomes } from '../src/opportunityOutcomes.tsx'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('/opportunities.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { Opportunities } = await import('../src/opportunityBoard.tsx')
css.deregister()

const unexpected = () => assert.fail('Chiamata inattesa')
const date = '2026-05-18'
const stock: Candidate = {
  code: 'A.MI',
  isin: 'ZZ0000000008',
  name: 'Alfa',
  date,
  sector: 'Software',
  price: 12,
  cap: 1e9,
  eps: 1,
  week: 3,
  yieldPct: null,
}

function render(
  rows: Candidate[],
  checks: Record<string, Report | string> = {},
  euler = false,
  missing: Record<string, string> = {},
  book?: Book,
) {
  return renderToStaticMarkup(
    createElement(Opportunities, {
      rows,
      book,
      missing,
      checks,
      euler,
      venue: 'MI',
      saved: [],
      demo: false,
      busy: false,
      children: null,
      checking: unexpected,
      record: unexpected,
      report: unexpected,
      toggle: unexpected,
    }),
  )
}

test('EODHD: righe incomplete o duplicate restano analizzabili, non sono scarti economici', (t) => {
  t.mock.method(Date, 'now', () => Date.parse(date))
  const fetch = t.mock.method(globalThis, 'fetch', unexpected)
  const html = render([stock, stock, { ...stock, code: '' }, { ...stock, code: 'B.MI', eps: null }])
  assert.match(html, /<b>0<\/b>Scartati in preselezione/)
  assert.match(html, /<b>4<\/b>Analisi da completare/)
  assert.match(html, /A\.MI.*Righe con ticker duplicato/)
  assert.match(html, /B\.MI.*Da recuperare: utile per azione \(EPS\)/)
  assert.match(html, /Analizza anche con dati parziali · 2/)
  assert.doesNotMatch(html, /Nascosti dai filtri|>Verifica</)
  assert.equal(fetch.mock.callCount(), 0)
})

test('valutazione: ipotesi modificabili, valore attuale e scarti sulla chiusura, mai sul prezzo intraday', () => {
  const idea = opportunities([stock], 'MI', date).ideas[0]
  const form = { growth: '9,5', multiple: '15', years: '5', discount: '9,5' }
  const [low, base, high] = ideaScenarios(idea, form)
  assert.equal(base.value, 15)
  assert.equal(base.gap, 25)
  assert.ok(low.gap < base.gap && high.gap > base.gap)
  assert.equal(ideaScenarios(idea, { ...form, discount: '10' })[1].gap < 25, true)
  for (const patch of [{ growth: '' }, { years: '1,5' }, { multiple: '-1' }, { discount: '1e2' }])
    assert.deepEqual(ideaScenarios(idea, { ...form, ...patch }), [])
  assert.deepEqual(ideaScenarios({ ...idea, eps: null }, form), [])
})

test('controlli manuali: dati mancanti, confini inclusivi e combined ratio strettamente sotto 100', () => {
  assert.match(manualThresholds('bank', ['13,5', '11,5', '5']), /Entro/)
  assert.match(manualThresholds('bank', ['13', '11,5', '6']), /CET1.*crediti/)
  assert.match(manualThresholds('insurance', ['150', '100']), /combined/)
  assert.match(manualThresholds('life', ['150']), /Entro/)
  assert.match(manualThresholds('property', ['45', '90', '0']), /Entro/)
  assert.match(manualThresholds('property', ['46', '89', '-1']), /LTV.*occupazione.*FFO/)
  for (const m of ['property', 'bank', 'insurance', 'life'] as const)
    assert.match(manualThresholds(m, ['']), /Completa/)
})

test('solo schede confermate: simulatore, peso per ISIN anche su altra piazza e settore a cambi omogenei', (t) => {
  t.mock.method(Date, 'now', () => Date.parse(date))
  const held: Stock = {
    symbol: 'ALT',
    exchange: 'PA',
    currency: 'EUR',
    name: 'Alfa',
    isin: stock.isin,
    price: 10,
    cost: 10,
    sector: 'Software',
    quantity: 1,
  }
  const book = makeBook(
    [
      held,
      {
        ...held,
        symbol: 'B',
        exchange: 'NASDAQ',
        currency: 'USD',
        isin: undefined,
        sector: 'Altro',
        price: 60,
      },
    ],
    2,
    date,
  )
  const report: Report = {
    code: stock.code,
    name: stock.name,
    isin: stock.isin,
    exchange: 'MI',
    asOf: date,
    pe: 12,
    growth: null,
    margin: null,
    roe: null,
    quarterly: [],
    yearly: ['2025-12-31', '2024-12-31'].map((date) => ({
      date,
      currency: 'EUR',
      filed: null,
      revenue: 100,
      operating: 10,
      income: 5,
      fcf: 4,
      assets: 50,
      netDebt: 1,
      equity: 20,
      operatingCash: 8,
    })),
  }
  const html = render([stock], { [stock.code]: report }, false, {}, book)
  assert.match(html, /Già in portafoglio · 25,00%.*Software: 25,00%/)
  assert.match(html, /Simula il valore.*Ipotesi illustrative.*Prudente.*Base.*Espansivo/)
  const other = makeBook([{ ...held, symbol: 'A', exchange: 'MI', isin: 'IT0003128367' }], 2, date)
  assert.match(
    portfolioFit(opportunities([stock], 'MI', date).ideas[0], analyze(other)),
    /Nessuna corrispondenza.*verifica la classe/,
  )
  for (const sector of ['Banche', 'Assicurazioni', 'REIT']) {
    const partial = render([{ ...stock, sector }], { [stock.code]: report }, false, {}, book)
    assert.match(partial, /<b>0<\/b>Confermate.*Verifica manuale facoltativa.*Analisi parziale/)
    assert.doesNotMatch(partial, /Simula il valore/)
  }
})

test('Eulerpool: candidati in attesa, errore riprovabile e modello non applicabile restano distinti', (t) => {
  t.mock.method(Date, 'now', () => Date.parse(date))
  const fetch = t.mock.method(globalThis, 'fetch', unexpected)
  const html = render(
    [stock, { ...stock, code: 'B.MI' }, { ...stock, code: 'C.MI', sector: 'Banche' }],
    { 'B.MI': 'Dati non disponibili' },
    true,
  )
  assert.match(html, /Chiusure giornaliere storiche, non quotazioni intraday/)
  assert.match(html, /Chiusura del 18 mag 2026 · 12,00 € · P\/E/)
  assert.match(html, /<b>1<\/b>Da verificare/)
  assert.match(html, /<b>0<\/b>Non confermate/)
  assert.match(html, /<b>2<\/b>Analisi da completare/)
  assert.match(html, /<b>0<\/b>Confermate/)
  assert.match(html, /Errore di caricamento.*Dati non disponibili.*Riprova/)
  assert.match(render([{ ...stock, sector: 'Banche' }]), /Banche · Verifica CET1.*crediti deteriorati/)
  assert.match(html, /Quality Growth.*GARP.*Compounder.*Special Situations.*Tattica/)
  assert.match(
    render([{ ...stock, sector: 'n.d.' }]),
    /<b>1<\/b>Analisi da completare.*Settore non identificato/,
  )
  assert.equal(fetch.mock.callCount(), 0)
})

test('senza prezzo rimangono leggibili gli elementi del bilancio con fonte, rischi e verifiche', (t) => {
  t.mock.method(Date, 'now', () => Date.parse(date))
  const report: Report = {
    code: stock.code,
    name: stock.name,
    asOf: date,
    source: 'Eulerpool',
    pe: null,
    growth: null,
    margin: null,
    roe: null,
    quarterly: [],
    yearly: [
      {
        date: '2025-12-31',
        currency: 'EUR',
        filed: null,
        revenue: 100,
        operating: 10,
        income: 5,
        fcf: -2,
        assets: null,
        netDebt: null,
        equity: null,
        operatingCash: 3,
      },
    ],
  }
  const html = render([], { [stock.code]: report }, true, { [stock.code]: 'Chiusura non disponibile' })
  assert.match(html, /1<\/b>Analisi da completare/)
  assert.match(html, /Eulerpool · A.MI · Esercizio/)
  assert.match(html, /Utile positivo ma cassa libera negativa/)
  assert.match(html, /0<\/b>Confermate/)
  assert.doesNotMatch(html, /NaN|undefined/)
})

test('i filtri non gonfiano gli scarti; le confermate si aprono per prime', () => {
  const html = renderToStaticMarkup(
    createElement(OpportunityOutcomes, {
      total: 10,
      invalid: false,
      counts: { screened: 4, pending: 2, rejected: 1, selected: 1, quality: 0 },
      children: (active) => `Dettaglio: ${active}`,
    }),
  )
  assert.match(html, /Nascosti dai filtri: 2/)
  assert.match(html, /<b>4<\/b>Scartati in preselezione/)
  assert.match(html, /Dettaglio: selected/)
})
