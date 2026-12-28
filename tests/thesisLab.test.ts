import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook } from '../src/book.ts'
import { editSection, outline, sectionText } from '../src/thesisLabFields.ts'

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
  assert.match(html, /Traccia guidata · 0\/7/)
  assert.match(html, /Archivio locale · Nessun invio/)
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

test('la traccia strutturata aggiorna solo le righe scelte nei campi esistenti, preservando testo e test', () => {
  const original = {
    ...thesis,
    idea: 'Ipotesi iniziale\nNote',
    watch: 'Tenuta margini',
    invalid: '[Test] Trimestre · Ricavi a/a < 0%',
  }
  let draft = original
  for (const section of outline) draft = editSection(draft, section, `Bozza ${section[1]}`)
  assert.deepEqual(Object.keys(draft), Object.keys(original))
  assert.equal(draft.invalid, original.invalid)
  for (const section of outline) assert.equal(sectionText(draft, section), `Bozza ${section[1]}`)
  draft = editSection(draft, outline[0], 'Nuova\nprova')
  assert.equal(sectionText(draft, outline[0]), 'Nuova prova')
  assert.equal(draft.idea.match(/\[Vantaggio competitivo\]/g)?.length, 1)
  assert.match(
    renderToStaticMarkup(createElement(ThesisLab, { ...props, thesis: draft })),
    /Traccia guidata · 7\/7/,
  )
  for (const section of outline) draft = editSection(draft, section, '')
  assert.deepEqual(draft, original)
})
