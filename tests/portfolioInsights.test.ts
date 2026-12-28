import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, readCSV, scenarios, stress, total } from '../src/book.ts'
import { contributions } from '../src/flows.ts'
import { contributionNote, macroNote, riskNote, valuationNote } from '../src/portfolioNotes.ts'
import { valuationPaths } from '../src/valuationPaths.ts'

const { rows } = analyze(
  makeBook(
    readCSV(`symbol;exchange;name;currency;sector;cost;price;quantity;dayEUR
AAA;BIT;A;EUR;Tech;7;10;10;-4
BBB;NYSE;B;USD;Tech;22;20;10;9
CCC;NYSE;C;USD;Altro;19;20;20;`),
    2,
    '',
  ),
)

test('contributi: distingue copertura, saldo parziale e peso sul portafoglio anche con filtri', () => {
  const partial = contributionNote(contributions(rows, true), true, 'Tutti')
  assert.match(partial.summary!, /1 in guadagno \(\+9,00 €\).*1 in perdita \(-4,00 €\)/)
  assert.match(partial.limit!, /50,0%/)
  assert.match(partial.watch, /NYSE:CCC/)
  assert.match(partial.checks!.tactical, /NYSE:BBB.*1,00 €/)
  const down = contributionNote(contributions(rows, false), false, 'Negativi')
  assert.match(down.summary!, /1 su 3.*-10,00 €/)
  assert.doesNotMatch(JSON.stringify(down), /AAA|CCC/)
  assert.match(down.checks!.growth, /-9,09%/)
})

test('stress: compensa solo la parte comune agli effetti e non dipende dall’ordine delle righe', () => {
  const stressed = stress(rows, 'Tech', -10, 10).reverse()
  const note = riskNote(stressed, 'Tech', -10, 10, total(stressed.map((s) => s.impact)))
  assert.match(note.title, /9,00 €.*2,25%/)
  assert.match(note.summary!, /20,00 €.*-20,00 €/)
  assert.match(note.watch, /NYSE:CCC.*-11,00 €/)
  assert.match(note.limit!, /probabilità/)
  assert.match(note.checks!.growth, /cambia solo il controvalore/)
  const local = riskNote(stress(rows, 'Tech', -10, 0), 'Tech', -10, 0, -20)
  assert.match(local.checks!.growth, /-10,00% del P\/E/)
  assert.match(local.checks!.tactical, /perdita simulata/)
})

test('BCE: cambio inverso e pareggio locale, impatto ipotetico sul debito, flusso a dieci anni', () => {
  const read = (key: string, unit: string, base: number, current: number) => {
    const points = [base, current].map((value, i) => ({ date: `2026-01-0${i + 1}`, value }))
    return macroNote({ key, name: 'Serie', unit, points }, 'Prova', current, base, null)
  }
  const fx = read('EXR/', 'CHF', 1, 1.25)
  assert.match(fx.summary!, /-20,00%/)
  assert.match(fx.checks!.tactical, /\+25,00%/)
  assert.match(read('FM/', '%', 2, 1.5).summary!, /100\.000 €.*-500,00 €/)
  assert.match(read('YC/', '%', 0, 2).summary!, /82,03 €.*100,00 €/)
  assert.match(read('HICP/', '%', 1, -0.1).summary!, /su base annua i prezzi scendono/i)
  assert.deepEqual(read('HICP/', '%', -1, -0.1).risks, [])
})

test('valutazione: soglia EPS annua al multiplo selezionato e sensibilità al solo sconto', () => {
  const s = rows[0]
  const model = { eps: 2, years: 1, multiple: 10, growth: 10, discount: 10, source: '', date: '' }
  const estimates = scenarios(model, s.price)
  const notes = valuationPaths(model, s.price, 'exit').map((p) => valuationNote(s, model, estimates, p))
  assert.match(notes[0].summary!, /\+37,50%.*32,50 punti.*sotto/)
  assert.match(notes[1].summary!, /coincide/)
  assert.match(notes[1].checks!.tactical, /19,82 USD/)
  assert.match(notes[2].summary!, /-8,33%.*23,33 punti.*sopra/)
  assert.match(notes[2].checks!.growth, /2,00 USD a 2,30 USD/)
  const empty = { ...model, eps: NaN }
  const threshold = valuationNote(s, empty, [], valuationPaths(empty, s.price, 'requiredEPS')[1])
  assert.match(threshold.limit!, /non un utile osservato/)
  assert.equal(threshold.checks, undefined)
})
