import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, type Stock, type Thesis } from '../src/book.ts'
import { portfolioTheses, proposalsText, reviewGroups } from '../src/portfolioTheses.ts'
import { statementKey, type StatementObservation } from '../src/statementHistory.ts'
import { thesisEvidence } from '../src/thesisEvidence.ts'

const day = '2026-05-03'
const blank: Thesis = {
  strategy: 'Growth',
  state: 'Da definire',
  idea: '',
  watch: '',
  invalid: '',
  review: '',
  target: '',
  floor: '',
}
const stock: Stock = {
  symbol: 'TEST',
  name: 'Società Test',
  exchange: 'NASDAQ',
  currency: 'USD',
  sector: 'Industria',
  quantity: 12,
  price: 100,
  cost: 50,
  isin: 'US0378331005',
}

test('bozze progressive su tutto il registro, senza rete, filtri, troncamento o riscrittura', (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Rete inattesa')
  })
  const book = makeBook(
    [
      stock,
      { ...stock, exchange: 'NYSE', sector: 'Finanza', isin: undefined },
      ...Array.from({ length: 20 }, (_, i) => ({
        ...stock,
        symbol: `S${i}`,
        name: `Società ${i}`,
        isin: undefined,
      })),
    ],
    1,
    day,
    day,
  )
  const saved = { ...blank, idea: 'Tesi privata', watch: 'Ordini riservati', strategy: 'Tattica' }
  book.theses['NASDAQ:TEST'] = saved
  book.revisions = { 'NASDAQ:TEST': [{ ...saved, date: day }] }
  book.models = {
    'NASDAQ:TEST': {
      growth: 8,
      discount: 10,
      eps: 5,
      years: 5,
      multiple: 20,
      source: 'Fonte privata',
      date: day,
    },
  }
  const before = structuredClone(book)
  const iterator = portfolioTheses(book, blank, day)
  const first = iterator.next()
  assert.ok(!first.done)
  const rows = [first.value, ...iterator]
  assert.equal(rows.length, 22)
  assert.deepEqual(
    rows.map(({ s }) => s.id),
    analyze(book).rows.map((s) => s.id),
  )
  for (const { s, sections } of rows) {
    const draft = thesisEvidence(book, s, book.theses[s.id] ?? blank, undefined, day).draft
    assert.deepEqual(
      sections.slice(0, 3).map(([, value]) => value),
      [draft.idea, draft.watch, draft.invalid],
    )
  }
  assert.equal(rows.filter((r) => r.existing).length, 1)
  assert.equal(rows.filter((r) => r.supported).length, 1)
  const text = proposalsText(rows, false)
  assert.match(text, /catalizzatore/)
  assert.match(text, /capitale regolamentare/)
  assert.match(text, /nuovi ordini/)
  assert.match(text, /NASDAQ:TEST/)
  assert.match(text, /NYSE:TEST/)
  assert.match(text, /NASDAQ:S19/)
  assert.doesNotMatch(text, /Tesi privata|Ordini riservati|Fonte privata|undefined|NaN|Infinity/)
  const groups = reviewGroups(rows, false)
  assert.equal(groups.length, 3)
  assert.equal(groups.flatMap((g) => g.titles).length, 22)
  assert.equal(groups.find((g) => g.titles.includes('NASDAQ:S0'))?.titles.length, 20)
  for (const { request } of groups) {
    assert.equal(request.shareReports, false)
    assert.doesNotMatch(
      request.input,
      /Società|TEST|US0378331005|NASDAQ|Tesi privata|Ordini riservati|Fonte privata|quantity|weight|cost/,
    )
  }
  assert.deepEqual(book, before)
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual([...portfolioTheses(makeBook([], 1, day, day), blank, day)], [])
})

test('verifiche solo per identità e periodo validi, mai nella demo o per un ticker omonimo', () => {
  const book = makeBook([stock, { ...stock, exchange: 'NYSE' }], 1, day, day)
  const key = statementKey(analyze(book).rows[0])
  const observation: StatementObservation = {
    key,
    source: 'EODHD',
    captured: day,
    asOf: day,
    partial: true,
    rules: [],
    annual: null,
    quarter: {
      date: '2026-03-31',
      previous: '2025-03-31',
      salesYoY: -10,
      operatingMargin: 11,
      marginChangePP: null,
      incomeYoY: null,
      fcfToIncome: null,
      fcfMargin: null,
    },
  }
  book.statementHistory = { [key]: [observation] }
  const rows = [...portfolioTheses(book, blank, day)]
  assert.deepEqual(
    rows.map((r) => r.supported),
    [true, false],
  )
  const first = proposalsText([rows[0]], false)
  assert.match(first, /Base EODHD trimestrale 2026-03-31: ricavi -10,00%/)
  assert.match(first, /Copertura di bilancio parziale/)
  assert.doesNotMatch(first, /utile 0,00|margine operativo 0,00/)
  assert.doesNotMatch(proposalsText([rows[1]], false), /EODHD/)
  assert.ok(reviewGroups(rows, true).every(({ request }) => !request.input.includes('EODHD')))
  assert.ok([...portfolioTheses({ ...book, demo: true }, blank, day)].every((r) => !r.supported))
  assert.ok([...portfolioTheses(book, blank, '2027-01-01')].every((r) => !r.supported))
  observation.key = 'identità diversa'
  assert.ok([...portfolioTheses(book, blank, day)].every((r) => !r.supported))
})

test('la revisione usa i rapporti di bilancio solo con consenso separato e riscontro recente', () => {
  const book = makeBook([stock], 1, day, day)
  const date = new Date().toISOString().slice(0, 10)
  const report = {
    source: 'Eulerpool' as const,
    asOf: date,
    gaps: [],
    quarter: {
      date,
      previous: null,
      salesYoY: null,
      operatingMargin: 22,
      marginChangePP: null,
      incomeYoY: null,
      fcfToIncome: null,
      fcfMargin: null,
    },
  }
  const rows = [...portfolioTheses(book, blank, date, new Map([['NASDAQ:TEST', report]]))]
  assert.match(proposalsText(rows, false), /Eulerpool/)
  assert.doesNotMatch(reviewGroups(rows, false)[0].request.input, /Eulerpool|operatingMargin/)
  const payload = reviewGroups(rows, true)[0].request
  assert.equal(payload.shareReports, true)
  assert.equal(JSON.parse(payload.input).T.operatingMargin, 22)
})
