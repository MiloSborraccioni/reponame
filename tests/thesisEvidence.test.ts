import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, type Thesis } from '../src/book.ts'
import type { Period, Report } from '../src/market.ts'
import { checkStatements, reportCode, thesisEvidence } from '../src/thesisEvidence.ts'

const day = '2026-05-03'
const book = makeBook(
  [
    {
      name: 'Società Test',
      symbol: 'TEST',
      exchange: 'NASDAQ',
      sector: 'Industria',
      currency: 'USD',
      isin: 'US0378331005',
      quantity: 12,
      price: 100,
      cost: 50,
    },
  ],
  1,
  day,
  day,
)
const s = analyze(book).rows[0]
const thesis: Thesis = {
  idea: 'Crescono i ricavi',
  watch: 'FCF e margini',
  invalid: '',
  state: 'In revisione',
  strategy: 'Growth',
  floor: '',
  target: '99',
  review: '2026-05-01',
}
const period = (date: string, patch: Partial<Period> = {}): Period => ({
  date,
  filed: date,
  currency: 'USD',
  revenue: 100,
  operating: 20,
  income: 10,
  fcf: 7,
  equity: 90,
  assets: 100,
  netDebt: 5,
  operatingCash: 10,
  ...patch,
})
const annual = period('2025-12-31', { revenue: 125, fcf: 0 })
const prior = period('2024-12-28')
const quarter = period('2026-03-31', { revenue: 90, operating: 9, fcf: 4 })
const report: Report = {
  isin: s.isin,
  name: s.name,
  code: 'TEST.US',
  exchange: 'US',
  asOf: day,
  growth: 999,
  roe: null,
  pe: 10,
  margin: null,
  yearly: [annual, prior],
  quarterly: [quarter, period('2025-12-31'), period('2025-03-31')],
}
const check = (patch: Partial<Report> = {}) => checkStatements(s, { report: { ...report, ...patch } }, day)

test('l’identità richiede ISIN valido, simbolo, sede normalizzata e valuta', () => {
  assert.equal(reportCode(s), 'TEST.US')
  assert.equal(reportCode({ ...s, isin: undefined }), '')
  assert.equal(reportCode({ ...s, isin: 'US0378331006' }), '')
  assert.equal(reportCode({ ...s, currency: 'EUR' }), '')
  for (const patch of [
    { isin: undefined },
    { isin: 'US5949181045' },
    { exchange: 'MI' },
    { code: 'OTHER.US' },
  ])
    assert.throws(() => check(patch), /ISIN/)
  for (const asOf of ['2026-02-30', '2027-01-01']) assert.throws(() => check({ asOf }), /data/)
})

test('solo omologhi univoci: margini in punti, nessuna confusione tra trimestre, anno e TTM', () => {
  const { annual: a, quarter: q, gaps } = check()
  assert.deepEqual(gaps, [])
  assert.equal(a?.salesYoY, 25)
  assert.equal(a?.marginChangePP, -4)
  assert.equal(a?.fcfToIncome, 0)
  assert.equal(q?.salesYoY, -10)
  assert.equal(q?.previous, '2025-03-31')
  assert.equal(q?.fcfToIncome, 40)
  assert.deepEqual(check({ yearly: [prior, annual] }).annual, a)
})

test('ultimo periodo anomalo escluso senza ripiegare sul precedente o nascondere i limiti', () => {
  for (const yearly of [
    [],
    [annual, annual],
    [period('2024-03-31')],
    [{ ...annual, currency: 'EUR' }, prior],
    [{ ...annual, date: '2026-05-04' }],
    [{ ...annual, filed: '2025-01-01' }],
    [{ ...annual, filed: '2026-05-04' }],
    [{ ...annual, date: '2026-02-30' }],
  ]) {
    const result = check({ yearly })
    assert.equal(result.annual, undefined)
    assert.ok(result.quarter)
    assert.match(result.gaps.join(' '), /Esercizio/)
  }
  const noQuarter = check({ quarterly: [period('2025-08-01')] })
  assert.equal(noQuarter.quarter, undefined)
  assert.match(noQuarter.gaps.join(' '), /datato/)
})

test('omologo assente, multiplo o in valuta diversa: solo livelli; denominatori non positivi non diventano zero', () => {
  for (const yearly of [[annual], [annual, prior, prior], [annual, { ...prior, currency: 'EUR' }]]) {
    const result = check({ yearly })
    assert.equal(result.annual?.salesYoY, null)
    assert.equal(result.annual?.operatingMargin, 16)
    assert.equal(result.annual?.marginChangePP, null)
    assert.match(result.gaps.join(' '), /omologo/)
  }
  const result = check({
    yearly: [
      { ...annual, income: -1, filed: null },
      { ...prior, revenue: 0 },
    ],
  })
  assert.equal(result.annual?.fcfToIncome, null)
  assert.equal(result.annual?.salesYoY, null)
  assert.equal(result.annual?.incomeYoY, null)
  assert.match(result.gaps.join(' '), /deposito/)
})

test('recupero e conflitti visibili, nessuna fusione di fornitori nella bozza', () => {
  const other: Report = { ...report, source: 'Eulerpool', yearly: [{ ...annual, revenue: 400 }, prior] }
  const selected = { ...report, warnings: ['Trimestri incompleti.'] }
  const result = checkStatements(
    s,
    { report: selected, pair: { base: report, other }, note: 'Fonte parziale.' },
    day,
  )
  assert.equal(result.annual?.salesYoY, 25)
  assert.match(result.conflict!, /Scarto/)
  const local = thesisEvidence(book, s, thesis, result, day)
  assert.match(local.gaps.join(' '), /Fonte parziale.*Trimestri incompleti.*Scarto/)
  assert.doesNotMatch(local.draft.watch, /EODHD/)
})

test('aspettative EPS distinte dai ricavi; controtesi e test locali adattati alla bozza', () => {
  const model = { growth: 8, discount: 10, eps: 5, years: 5, multiple: 20, source: 'privata', date: day }
  const modeled = { ...book, models: { [s.id]: model } }
  const local = thesisEvidence(modeled, s, thesis, check(), day)
  assert.equal(Math.round(local.model!.required), 10)
  assert.ok(local.model!.compressed > local.model!.required)
  assert.match(local.hurdle, /supera/)
  assert.match(local.contrast, /non sono EPS/)
  assert.match(local.counter, /cassa/)
  assert.match(local.draft.idea, /Società Test/)
  assert.match(local.draft.watch, /EODHD trimestrale 2026-03-31/)
  assert.deepEqual(local.alerts, ['In revisione', 'Obiettivo raggiunto', 'Revisione scaduta'])
  assert.deepEqual(local.missing, ['invalidazione'])
  assert.equal(local.checks.length, 3)
  const offline = thesisEvidence(book, s, { ...thesis, strategy: 'Tattica' }, undefined, day)
  assert.equal(offline.model, null)
  assert.match(offline.next, /catalizzatore/)
  assert.match(offline.draft.invalid, /prossima pubblicazione/)
  assert.doesNotMatch(JSON.stringify(offline.draft), /NaN|undefined|Infinity/)
})
