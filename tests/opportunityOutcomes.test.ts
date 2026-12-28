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
  name: 'Alfa',
  date,
  sector: 'Software',
  price: 12,
  cap: 1e9,
  eps: 1,
  week: 3,
  yieldPct: null,
}

function render(rows: Candidate[], checks: Record<string, Report | string> = {}, euler = false) {
  return renderToStaticMarkup(
    createElement(Opportunities, {
      rows,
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

test('EODHD: nessun candidato, scarti per riga anche con ticker duplicati o assenti', (t) => {
  t.mock.method(Date, 'now', () => Date.parse(date))
  const fetch = t.mock.method(globalThis, 'fetch', unexpected)
  const html = render([stock, stock, { ...stock, code: '' }, { ...stock, code: 'B.MI', eps: null }])
  assert.match(html, /Nessun titolo supera la preselezione/)
  assert.match(html, /<b>4<\/b>Scartati in preselezione/)
  assert.match(html, /Righe con ticker duplicato.*A\.MI.*<b>2<\/b>/)
  assert.match(html, /Metriche mancanti o non valide.*B\.MI/)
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
  assert.match(html, /<b>1<\/b>Da verificare/)
  assert.match(html, /<b>2<\/b>Non confermate/)
  assert.match(html, /<b>0<\/b>Confermate/)
  assert.match(html, /Errore di caricamento.*Dati non disponibili.*Riprova/)
  assert.match(html, /Modello non applicabile.*Settore finanziario/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('i filtri non gonfiano gli scarti; le confermate si aprono per prime', () => {
  const html = renderToStaticMarkup(
    createElement(OpportunityOutcomes, {
      total: 10,
      invalid: false,
      counts: { screened: 4, pending: 2, rejected: 1, selected: 1 },
      children: (active) => `Dettaglio: ${active}`,
    }),
  )
  assert.match(html, /Nascosti dai filtri: 2/)
  assert.match(html, /<b>4<\/b>Scartati in preselezione/)
  assert.match(html, /Dettaglio: selected/)
})
