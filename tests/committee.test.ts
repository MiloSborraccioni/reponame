import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook, type Book, type Stock } from '../src/book.ts'
import { marketBrief, portfolioBrief } from '../src/brief.ts'
import { desks } from '../src/analystModel.ts'
import { committeeContext, committeeEvidence, deskBrief } from '../src/committee.ts'
import { CommitteeAnswer, CommitteePanel } from '../src/committeePanel.tsx'

const date = '2026-01-12'
const stock: Stock = {
  symbol: 'ALFA',
  exchange: 'MIL',
  name: 'Nome privato',
  sector: 'Industria',
  currency: 'EUR',
  price: 100,
  cost: 78.2468,
  quantity: 5,
}
const book = makeBook(
  [
    stock,
    { ...stock, currency: 'USD', exchange: 'NY', quantity: 3.75 },
    { ...stock, symbol: 'BETA', sector: 'Salute', quantity: 2 },
  ],
  1.25,
  date,
  date,
  true,
)
const model = { eps: 5.5, multiple: 20, growth: 10, years: 2, discount: 10, source: 'Fonte privata', date }
book.models = {
  'MIL:ALFA': model,
  'NY:ALFA': { ...model, eps: 7.5 },
  'MIL:BETA': { ...model, eps: 0 },
}
const thesis = {
  idea: 'Idea privata',
  strategy: 'Growth',
  watch: 'Monitoraggio privato',
  invalid: 'Criterio privato',
  state: 'Valida',
  target: '',
  floor: '',
  review: '',
}
book.theses = {
  'MIL:ALFA': { ...thesis, state: 'In revisione', invalid: '  ' },
  'NY:ALFA': { ...thesis, watch: '' },
}
const brief = (book: Book) =>
  portfolioBrief(book, analyze(book), (_, thesis) => (thesis?.state === 'In revisione' ? thesis.state : ''))
const b = brief(book)
const e = committeeEvidence(book, b)
const markets = marketBrief(
  [{ name: 'EUR/USD', key: 'EXR/USD', unit: 'USD', points: [{ date, value: 1.25 }] }],
  [{ title: 'Meeting', link: 'https://www.federalreserve.gov/test', source: 'Fed', date }],
)
const near = (value: number, expected: number) => assert.ok(Math.abs(value - expected) < 1e-8)

test('crescita implicita a sconto invariato, multiplo compresso e confronto limitato ai modelli validi', () => {
  assert.equal(e.lead?.id, 'MIL:ALFA')
  near(e.lead!.required, 100 * (Math.sqrt(100 / 110) * 1.1 - 1))
  near(e.lead!.compressed, 100 * (Math.sqrt(100 / 88) * 1.1 - 1))
  assert.equal(e.growth, 80)
  assert.equal(e.monitored, 50)
  assert.equal(e.vulnerable, 50)
  assert.equal(e.fragile, 50)
  near(e.gaps[1], (10 * 50 + 50 * 30) / 80)
  assert.ok(e.gaps[0] < e.gaps[1] && e.gaps[1] < e.gaps[2])
})

test('rischio congiunto senza doppio conteggio, concentrazione e asimmetria del cambio inverso', () => {
  assert.equal(e.overlap, 30)
  near(e.effective!, 1 / (0.5 ** 2 + 0.3 ** 2 + 0.2 ** 2))
  near(e.stress!, -0.15 * 50 - 0.235 * 30)
  near(e.fx[0].value, 30 / 0.9 - 30)
  near(e.fx[3].value, 30 / 1.1 - 30)
  const euro = makeBook([stock], 1, date)
  const euroMetrics = committeeEvidence(euro, brief(euro))
  assert.ok(euroMetrics.fx.every(({ value }) => value === 0))
  assert.equal(euroMetrics.effective, 1)
  assert.equal(euroMetrics.stress, -15)
})

test('la controtesi incrocia avvisi e campi mancanti; il comitato conta una sola volta ogni titolo', () => {
  assert.equal(e.blind, 70)
  assert.equal(e.exposed, 50)
  assert.equal(e.unmonitored, 50)
  assert.equal(e.counterexample?.s.id, 'MIL:ALFA')
  assert.equal(e.contested, 50)
  assert.match(deskBrief('committee', b, book, e).finding, /50,0%/)
  const updated = { ...book, theses: { ...book.theses, 'MIL:ALFA': thesis } }
  assert.equal(committeeEvidence(updated, brief(updated)).contested, 0)
})

test('la controtesi evidenzia il prezzo non giustificato neppure nello scenario espansivo', () => {
  const costly = { ...book, models: { ...book.models, 'NY:ALFA': { ...model, eps: 1 } } }
  const local = brief(costly)
  const metrics = committeeEvidence(costly, local)
  assert.equal(metrics.evenOptimistic, 30)
  assert.equal(metrics.lead?.id, 'MIL:ALFA')
  assert.match(deskBrief('challenge', local, costly, metrics).finding, /NY:ALFA/)
  const context = committeeContext(local, markets, false, 'challenge', metrics)
  assert.match(context, /espansivo/)
  assert.doesNotMatch(context, /ALFA|NY:|BETA|Fonte privata/)
})

test('contesto selettivo, riferimenti datati e nessuna sorgente privata nemmeno con i simboli abilitati', () => {
  const all = committeeContext(b, markets, false, 'committee', e)
  for (const label of ['C', 'G', 'V', 'R', 'FX', 'D', 'P', 'N1', 'M1']) assert.ok(all.includes(`[${label}]`))
  assert.match(all, /Portafoglio simulato/)
  assert.match(all, /BCE · EUR\/USD · 2026-01-12/)
  assert.doesNotMatch(all, /ALFA|BETA|Industria|Salute/)
  const risk = committeeContext(b, markets, true, 'risk', e)
  assert.match(risk, /ALFA · Industria · 50,0%/)
  assert.match(risk, /\[R\]/)
  assert.doesNotMatch(risk, /\[G\]|\[C\]|\[D\]/)
  for (const desk of desks) {
    const text = committeeContext(b, markets, true, desk, e)
    const { prompt } = deskBrief(desk, b, book, e)
    assert.doesNotMatch(prompt, /ALFA|BETA|Industria/)
    for (const field of [stock.name, model.source, thesis.idea, thesis.watch, thesis.invalid])
      assert.ok(!text.includes(field) && !prompt.includes(field))
    assert.doesNotMatch(text, /revisione|MIL:|NY:|78[.,]2468|3[.,]75|https:|5[.,]5\b/)
  }
})

test('solo una selezione esplicita aggiunge rapporti individuali, senza note o importi', () => {
  const context = (focus: string, symbols = false) =>
    committeeContext(b, markets, symbols, 'committee', e, focus)
  assert.doesNotMatch(context(''), /\[T\]/)
  assert.doesNotMatch(context('CHIUSA'), /\[T\]/)
  const anon = context('NY:ALFA')
  assert.match(anon, /\[T\].*30,0%.*USD/)
  assert.match(anon, /Crescita EPS annua implicita/)
  assert.doesNotMatch(anon, /ALFA|privat|78[.,]2468|3[.,]75|7[.,]5\b/)
  assert.match(context('MIL:ALFA', true), /\[T\].*MIL:ALFA/)
  assert.match(context('MIL:BETA'), /Modello non disponibile/)
  const noSource = brief({ ...book, models: { 'MIL:ALFA': { ...model, source: ' ' } } })
  assert.equal(noSource.coverage, 0)
})

test('le sei viste locali hanno domande, grafici e verifiche proprie e funzionano anche senza posizioni o modelli', (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Accesso inatteso')
  })
  const reports = desks.map((desk) => deskBrief(desk, b, book, e))
  assert.equal(new Set(reports.map((r) => r.prompt)).size, 6)
  assert.equal(new Set(reports.flatMap((r) => r.checks)).size, 18)
  for (const portfolio of [book, { ...book, models: {} }, makeBook([], 1, date)]) {
    const local = brief(portfolio)
    const metrics = committeeEvidence(portfolio, local)
    for (const desk of desks) {
      const report = deskBrief(desk, local, portfolio, metrics)
      const html = renderToStaticMarkup(
        createElement(CommitteePanel, {
          desk,
          select: () => {},
          book: portfolio,
          report,
        }),
      )
      assert.doesNotMatch(html, /undefined|NaN|Infinity/)
      assert.equal(html.match(/aria-pressed="true"/g)?.length, 1)
      assert.equal(html.match(/type="checkbox"/g)?.length, 3)
      if (portfolio === book) assert.match(html, /<figure/)
      if (!portfolio.stocks.length) {
        assert.doesNotMatch(html, /<figure/)
        assert.equal(
          committeeContext(local, marketBrief([], []), true, desk, metrics),
          '[P] Nessuna posizione aperta.',
        )
      }
    }
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('risposta leggibile anche senza sezioni; i risultati del modello restano testo semplice', () => {
  const render = (answer: string) => renderToStaticMarkup(createElement(CommitteeAnswer, { answer }))
  assert.equal(render('Analisi'), '<p>Analisi</p>')
  const html = render('## Growth\n[F] <img src="test">\n## Sintesi del comitato\nVerifica')
  assert.match(html, /<h3>Growth<\/h3>/)
  assert.match(html, /<h3>Sintesi del comitato<\/h3>/)
  assert.doesNotMatch(html, /<img/)
})
