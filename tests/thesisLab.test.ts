import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook } from '../src/book.ts'

const css = registerHooks({
  load(url, context, next) {
    if (url.endsWith('/thesisLab.css')) return { format: 'module', source: '', shortCircuit: true }
    return next(url, context)
  },
})
const { ThesisLab } = await import('../src/thesisLab.tsx')
css.deregister()

const day = '2026-03-02'
const book = makeBook(
  [
    {
      name: 'Impresa',
      symbol: 'TEST',
      exchange: 'NASDAQ',
      sector: 'Industria',
      currency: 'USD',
      quantity: 12,
      price: 101.4,
      cost: 50,
    },
  ],
  1,
  day,
  day,
)
const s = analyze(book).rows[0]
const thesis = {
  idea: '',
  watch: '',
  invalid: '',
  state: 'Da definire',
  strategy: 'Growth',
  floor: '',
  target: '',
  review: '',
}
const props = {
  book: { ...book, asOf: '2026-03-12' },
  s,
  thesis,
  services: { market: true, eulerpool: true, ai: true },
  apply: () => assert.fail('Nessuna modifica automatica'),
}

test('senza ISIN né tesi: prezzo storico, percorso di collegamento e bozza locale, nessuna richiesta generica', (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail())
  const html = renderToStaticMarkup(createElement(ThesisLab, props))
  assert.match(html, /Prezzo archiviato: 101,400 USD · 2026-03-02/)
  assert.match(html, /Cerca società e listino/)
  assert.match(html, /Proposta locale/)
  assert.match(html, /Il solo profilo non basta/)
  assert.match(html, /disabled="">Invia per revisione/)
  assert.equal(html.match(/Usa in bozza/g)?.length, 3)
  assert.doesNotMatch(html, /<form|Verifica bilanci|<button(?! type="button")/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('Dossier: verifica manuale e consenso inizialmente spento anche con tesi; nessuna fonte reale in demo', (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail())
  const render = (demo: boolean) =>
    renderToStaticMarkup(
      createElement(ThesisLab, {
        ...props,
        book: { ...book, demo },
        s: { ...s, isin: 'US0378331005' },
        thesis: { ...thesis, idea: 'Bozza privata' },
      }),
    )
  const html = render(false)
  assert.match(html, /Verifica bilanci · TEST.US/)
  assert.match(html, /Confronto con la bozza/)
  assert.doesNotMatch(html, /<pre[^>]*>[^<]*Bozza privata|checked=""|<button(?! type="button")/)
  assert.doesNotMatch(render(true), /Verifica bilanci/)
  assert.equal(fetch.mock.callCount(), 0)
})
