import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Book } from '../src/book.ts'
import { offline } from '../src/procurement.ts'
import { initialStatus, ServiceContext } from '../src/serviceStatus.ts'

const hooks = registerHooks({
  load(url, context, next) {
    if (url.endsWith('/sources.css')) return { format: 'module', source: '', shortCircuit: true }
    // Keep native file export and the iOS bridge out of the renderer.
    if (url.endsWith('/forms.tsx'))
      return { format: 'module', source: 'export function saveFile() { throw Error() }', shortCircuit: true }
    return next(url, context)
  },
})
const { EodUsage, Sources } = await import('../src/sources.tsx')
hooks.deregister()

const book: Book = {
  demo: false,
  stocks: [],
  fx: 1,
  fxDate: '',
  asOf: '',
  theses: {},
  trades: [],
  snapshots: [],
}
const unexpected = () => assert.fail('Azione non richiesta')

test('Fonti distingue le due chiavi e non interroga il mercato alla prima visualizzazione', (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', unexpected)
  for (const market of [true, false]) {
    for (const eulerpool of [true, false]) {
      const services = { ...offline, market, eulerpool }
      const value = { ...initialStatus('verified'), access: services, last: { market, eulerpool } }
      const html = renderToStaticMarkup(
        createElement(
          ServiceContext,
          { value },
          createElement(Sources, {
            book,
            services,
            explore: unexpected,
            navigate: unexpected,
          }),
        ),
      )
      assert.match(html, /non confermano la copertura dei singoli titoli/)
      assert.deepEqual(
        Array.from(html.matchAll(/data-configured="(true|false)"/g), (m) => m[1]),
        [String(market), String(eulerpool)],
      )
      assert.equal(html.includes('Apri Eulerpool'), eulerpool)
      assert.match(html, /otto listini europei/)
      assert.equal(html.includes('Verifica quota'), market)
      assert.equal(html.includes('Apri Radar'), market)
      assert.equal(html.includes('Verifica copertura'), market)
      assert.match(html, /EULERPOOL_API_TOKEN oppure EULERPOOL_API_KEY/)
      assert.match(html, /Commercial Internal Use – API trial/)
    }
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('in demo senza navigazione restano i percorsi e Radar, non pulsanti inattivi', () => {
  const html = renderToStaticMarkup(
    createElement(Sources, {
      book: { ...book, demo: true },
      services: { ...offline, market: true, eulerpool: true },
      explore: unexpected,
    }),
  )
  assert.match(html, /Verifica dei servizi in corso/)
  assert.doesNotMatch(html, /Chiave non configurata|data-configured=/)
  assert.match(html, /importa prima le posizioni/)
  assert.match(html, /Opportunità → Eulerpool/)
  assert.match(html, /Apri Radar/)
  assert.doesNotMatch(html, /Apri Eulerpool|>Quotazioni<|>Opportunità</)
})

test('quota EODHD: zero, data assente e superamento non diventano copertura o disponibilità di oggi', () => {
  const render = (used: number, date: string | null) =>
    renderToStaticMarkup(createElement(EodUsage, { used, limit: 100, date }))
  const zero = render(0, null)
  assert.match(zero, /0 \/ 100 chiamate/)
  assert.match(zero, /Intero account · data non indicata/)
  assert.doesNotMatch(zero, /limite giornaliero|oggi|copertura/)
  const over = render(110, '2025-02-28')
  assert.match(over, /110 \/ 100 chiamate/)
  assert.match(over, /value="100"/)
  assert.match(over, /28 feb 2025 \(UTC\)/)
  assert.match(over, /raggiunto il limite giornaliero/)
})
