import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook, readCSV, scenarios, stress, total } from '../src/book.ts'
import ecb from '../src/ecb.json' with { type: 'json' }
import { contributions } from '../src/flows.ts'
import { usdTranslation } from '../src/macroHistory.ts'
import { contributionNote, macroNote, riskNote, thesisNote, valuationNote } from '../src/portfolioNotes.ts'
import { valuationPaths } from '../src/valuationPaths.ts'

const book = makeBook(
  readCSV(`symbol;exchange;name;currency;sector;cost;price;quantity;dayEUR
AAA;BIT;A;EUR;Tech;7;10;10;-4
BBB;NYSE;B;USD;Tech;22;20;10;9
CCC;NYSE;C;USD;Altro;19;20;20;`),
  2,
  '',
)
const stats = analyze(book)
const { rows } = stats

test('contributi: filtri, peso sui guadagni, saldo senza il primo titolo e seduta incompleta', () => {
  const flow = contributions(rows, false)
  const note = contributionNote(flow, false, 'Tutti')
  assert.match(note.title, /\+30,00 €/)
  assert.match(note.positives[0], /BIT:AAA.*75,0%/)
  assert.match(note.risks[0], /NYSE:BBB.*-10,00 €/)
  assert.match(note.watch, /Senza BIT:AAA.* 0,00 €/)
  assert.deepEqual(contributionNote(flow, false, 'Negativi').positives, [])
  const partial = contributionNote(contributions(rows, true), true, 'Tutti')
  assert.match(partial.title, /2 su 3/)
  assert.doesNotMatch(partial.title, /€/)
  assert.match(partial.risks[0], /BIT:AAA.*-4,00 €/)
  assert.match(contributionNote(contributions([rows[0]], true), true, 'Tutti').title, /non disponibili/)
})

test('tesi: gli avvisi hanno precedenza e i pesi filtrati restano sul totale', () => {
  const thesis = {
    state: 'Valida',
    idea: 'Idea',
    invalid: 'Limite',
    watch: '',
    strategy: '',
    review: '',
    target: '',
    floor: '',
  }
  const note = thesisNote(rows, { 'BIT:AAA': thesis }, 'Tutte', (s) =>
    s.symbol === 'AAA' ? 'Obiettivo raggiunto' : '',
  )
  assert.match(note.title, /1 su 3/)
  assert.match(note.watch, /BIT:AAA.*25,0%.*Obiettivo raggiunto/)
  assert.match(note.risks[1], /75,0%/)
  const filtered = thesisNote([rows[0]], {}, 'Da definire', () => '')
  assert.match(filtered.risks[0], /50,0%/)
  assert.deepEqual(filtered.positives, [])
})

test('stress: il cambio include l’interazione con i prezzi e i titoli fuori settore', () => {
  const positions = stress(rows, 'Tech', -10, 10).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
  const note = riskNote(positions, 'Tech', -10, 10, total(positions.map((s) => s.impact)))
  assert.match(note.title, /\+9,00 €/)
  assert.match(note.positives[0], /\+29,00 €/)
  assert.match(note.risks[0], /-20,00 €/)
  assert.match(note.watch, /NYSE:CCC.*\+20,00 €/)
  assert.match(riskNote(stress(rows, 'Tutti', 0, 0), 'Tutti', 0, 0, 0).title, /azzerato/)
  assert.match(riskNote([], 'Tutti', 10, 10, 0).title, /Nessuna posizione/)
})

test('BCE: inversione del cambio, punti base e inflazione in calo ma ancora positiva', () => {
  const fx = (a: number, b: number) => macroNote(ecb[0], 'BCE', b, a, usdTranslation(1000, a, b))
  assert.match(fx(1, 1.25).risks[0], /200,00 €/)
  assert.match(fx(1.25, 1).positives[0], /250,00 €/)
  assert.deepEqual(fx(1, 1).risks, [])
  const single = { ...ecb[0], points: ecb[0].points.slice(0, 1) }
  assert.match(macroNote(single, 'BCE', 1, 1, null).title, /insufficiente/)
  assert.match(macroNote(ecb[0], 'BCE', 1, 0, null).title, /non valido/)
  assert.match(macroNote(ecb[1], 'BCE', 2.5, 2, null).title, /\+50,00 punti base/)
  assert.match(macroNote(ecb[3], 'BCE', 2, 3, null).risks[0], /superiori a un anno prima/)
})

test('una sola lettura per la serie BCE selezionata, anche senza rilevazioni, senza rete', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Richiesta inattesa'))
  const css = registerHooks({
    load: (url, context, next) =>
      url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context),
  })
  const { MacroScope } = await import('../src/macroScope.tsx')
  css.deregister()
  for (const item of [...ecb, null]) {
    const html = renderToStaticMarkup(
      createElement(MacroScope, {
        series: item ? ecb : [],
        stats,
        selected: item?.key,
        setSelected: () => {},
      }),
    )
    assert.equal(html.match(/class="analyst-note"/g)?.length, 1)
    assert.ok(html.includes(`<h3>${item?.name ?? 'Nessuna rilevazione'}`))
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('multipli: segue lo scenario selezionato, distingue pareggio e valore attuale dal prezzo futuro', () => {
  const s = rows[0]
  const model = { eps: 2, years: 1, multiple: 10, growth: 10, discount: 10, source: '', date: '' }
  const estimates = scenarios(model, s.price)
  const paths = valuationPaths(model, s.price, 'exit')
  const base = valuationNote(s, model, estimates, paths[1])
  assert.match(base.title, /20,00 USD/)
  assert.match(base.risks.join(' '), /Fonte/)
  const high = valuationNote(s, model, estimates, paths[2])
  assert.match(high.context, /Espansivo/)
  assert.match(high.watch, /15,0%.*12,0×/)
  const empty = { ...model, eps: NaN }
  const threshold = valuationNote(s, empty, [], valuationPaths(empty, s.price, 'requiredEPS')[1])
  assert.match(threshold.title, /EPS iniziale di 2,00 USD/)
  assert.deepEqual(threshold.positives, [])
})
