import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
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
) {
  return renderToStaticMarkup(
    createElement(Opportunities, {
      rows,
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
