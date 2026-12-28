import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook } from '../src/book.ts'
import { offline } from '../src/procurement.ts'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context)
  },
})
Object.assign(globalThis, { window: {} })
const { Positions } = await import('../src/panels.tsx')
const { Dossier } = await import('../src/forms.tsx')
Reflect.deleteProperty(globalThis, 'window')
css.deregister()

const stock = {
  name: 'Alfa',
  symbol: 'A',
  exchange: 'BIT',
  sector: 'Industria',
  price: 12,
  cost: 10,
  quantity: 1,
  currency: 'EUR' as const,
}
const book = makeBook([stock, { ...stock, symbol: 'B' }], 1, '2026-03-02', '2026-03-02')
const stats = analyze(book)
const marketMark = { source: 'EODHD', timestamp: Date.parse('2026-07-16T09:42:13Z') }
const current = { ...stats.rows[0], marketMark }
const fallback = { ...stats.rows[1], archived: true }
const unexpected = () => assert.fail('Azione inattesa')

test('Prezzi locali: nessun avviso di copertura a fonti spente, data del prezzo e non del diario', () => {
  const html = renderToStaticMarkup(
    createElement(Positions, { book: { ...book, asOf: '2026-03-24' }, stats, open: unexpected }),
  )
  assert.match(html, /Locale · 2 mar 2026/)
  assert.doesNotMatch(html, /Intraday|24 mar 2026/)
})

test('Home e Portafoglio: fonte e ora di Roma nella cella visibile anche su mobile, archivio distinto', (t) => {
  t.mock.method(Date, 'now', () => marketMark.timestamp + 60_000)
  for (const more of [undefined, unexpected]) {
    const html = renderToStaticMarkup(
      createElement(Positions, {
        book,
        stats: { ...stats, rows: [current, fallback] },
        more,
        open: unexpected,
      }),
    )
    assert.match(html, /Intraday · EODHD · 11:42:13 Roma.*?holding-figures/)
    assert.match(html, /Locale · 2 mar 2026 · Intraday non disponibile.*?holding-figures/)
  }
})

test('Dossier: fonte del prezzo in testata separata dal prezzo archiviato della tesi', (t) => {
  t.mock.method(Date, 'now', () => marketMark.timestamp + 60_000)
  const html = renderToStaticMarkup(
    createElement(Dossier, {
      book: {
        ...book,
        evidence: { [`${current.id}:`]: 'Fonte esaminata', [`${fallback.id}:`]: 'Altra fonte' },
      },
      s: { ...current, price: 14 },
      services: offline,
      expanded: false,
      dirty: { current: false },
      commit: unexpected,
      trade: unexpected,
      research: unexpected,
      documents: unexpected,
    }),
  )
  assert.match(html, /Ultimo · EUR<b>14,00<\/b>.*?Intraday · EODHD · 11:42:13 Roma/)
  assert.match(html, /Prezzo archiviato: 12,000 EUR · 2026-03-02/)
  assert.match(html, /Fonte esaminata/)
  assert.doesNotMatch(html, /Altra fonte/)
})
