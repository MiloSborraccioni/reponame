import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook, readCSV } from '../src/book.ts'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('/chartFocus.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { ChartDesk, chartDialogFocus } = await import('../src/chartDesk.tsx')
css.deregister()

test('Grafici: il pannello normale non è modale e non carica il widget senza consenso', () => {
  const stocks = readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price
SAP;SAP;ETR;Tech;EUR;1;100;110`)
  const { rows } = analyze(makeBook(stocks, 1, '2026-03-01'))
  const id = rows[0].id
  const html = renderToStaticMarkup(
    createElement(ChartDesk, {
      rows,
      id,
      mapping: { [id]: 'SAP.XETRA' },
      select: () => assert.fail('Cambio di titolo inatteso'),
      market: false,
      ai: false,
    }),
  )
  assert.match(html, /aria-label="Espandi grafico" aria-haspopup="dialog"/)
  assert.match(html, /Apri widget interattivo/)
  assert.doesNotMatch(html, /role="dialog"|aria-modal|<iframe/)
})

test('Grafico espanso: focus ciclico, Esc e ripristino anche con elementi già inerti', (t) => {
  const doc = Object.assign(new EventTarget(), { activeElement: null as ElementStub | null })
  class ElementStub {
    inert = false
    children: ElementStub[] = []
    ownerDocument = doc
    constructor(readonly parentElement?: ElementStub) {
      parentElement?.children.push(this)
    }
    focus() {
      doc.activeElement = this
    }
    contains(node: ElementStub) {
      return this.children.includes(node)
    }
    querySelectorAll() {
      return this.children
    }
  }
  const body = new ElementStub()
  const nav = new ElementStub(body)
  const desk = new ElementStub(body)
  const profile = new ElementStub(desk)
  profile.inert = true
  const panel = new ElementStub(desk)
  const first = new ElementStub(panel)
  const toggle = new ElementStub(panel)
  const last = new ElementStub(panel)
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'HTMLElement', previous)
    else Reflect.deleteProperty(globalThis, 'HTMLElement')
  })
  Object.assign(globalThis, { HTMLElement: ElementStub })
  function key(key: string, shiftKey = false) {
    return doc.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key, shiftKey }))
  }
  const restore = chartDialogFocus(
    panel as unknown as HTMLElement,
    toggle as unknown as HTMLButtonElement,
    () => restore(),
  )
  assert.equal(doc.activeElement, toggle)
  assert.ok(nav.inert && profile.inert && !desk.inert)
  assert.ok(key('Tab'))
  last.focus()
  assert.equal(key('Tab'), false)
  assert.equal(doc.activeElement, first)
  assert.equal(key('Tab', true), false)
  assert.equal(doc.activeElement, last)
  assert.equal(key('Escape'), false)
  assert.equal(doc.activeElement, toggle)
  assert.ok(!nav.inert && profile.inert)
  assert.ok(key('Escape'))
})
