import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, makeBook } from '../src/book.ts'
import {
  statementSnapshot,
  statementDelta,
  statementKey,
  recordStatement,
  validStatementHistory,
} from '../src/statementHistory.ts'
import { dcf } from '../src/dcf.ts'
import { readArchive } from '../src/opening.ts'
import { committeeContext, committeeEvidence } from '../src/committee.ts'
import { marketBrief, portfolioBrief } from '../src/brief.ts'
const date = '2026-01-20'
const book = makeBook(
  [
    {
      symbol: 'MC',
      exchange: 'PA',
      isin: 'FR0000121014',
      name: 'Test',
      sector: 'Luxury',
      price: 100,
      currency: 'EUR',
      quantity: 1,
      cost: 90,
    },
  ],
  1.1,
  date,
  date,
)
const s = analyze(book).rows[0]
const id = statementKey(s)
const m = { cash: 10, discount: 10, growth: 0, terminal: 0, years: 5, source: 'nota riservata', date }
test('FCFE costante: perpetuità e soluzione inversa, esclusione delle ipotesi impossibili', () => {
  const r = dcf(m, 100)!
  assert.ok(Math.abs(r.value - 100) < 1e-9 && Math.abs(r.implied!) < 1e-9)
  assert.equal(dcf({ ...m, discount: 5, terminal: 5 }, 100), undefined)
  assert.equal(dcf(m, 1e9)?.implied, null)
  assert.throws(() => readArchive(JSON.stringify({ ...book, dcf: { [id]: { ...m, years: 0 } } })))
})
test('verifiche ancorate alla classe, confronto omogeneo e prova per il comitato senza note private', () => {
  const data = {
    asOf: date,
    source: 'Eulerpool' as const,
    gaps: [],
    quarter: {
      date: '2025-12-31',
      previous: null,
      salesYoY: null,
      operatingMargin: 14,
      incomeYoY: null,
      marginChangePP: null,
      fcfToIncome: 90,
      fcfMargin: 10,
    },
  }
  const a = statementSnapshot(s, data, '[Test] Trimestre · Margine operativo < 15%', date)!
  assert.equal(a.rules[0].breached, true)
  assert.equal(statementSnapshot(s, { ...data, conflict: 'ISIN' }, '', date), undefined)
  const b = statementSnapshot(
    s,
    { ...data, quarter: { ...data.quarter, operatingMargin: 16 } },
    '',
    '2026-01-21',
  )!
  const h = recordStatement(recordStatement(undefined, s, a), s, b)
  assert.equal(validStatementHistory(h), true)
  assert.equal(statementDelta(a, b)[0].delta, 2)
  assert.deepEqual(statementDelta(a, { ...b, source: 'EODHD' }), [])
  assert.equal(
    validStatementHistory({ [id]: [{ ...a, rules: [{ ...a.rules[0], breached: false }] }] }),
    false,
  )
  const archive = readArchive(JSON.stringify({ ...book, statementHistory: h, dcf: { [id]: m } }))
  const brief = portfolioBrief(archive, analyze(archive), () => '')
  const evidence = committeeEvidence(archive, brief)
  const context = (share = false) =>
    committeeContext(brief, marketBrief([], []), false, 'committee', evidence, s.id, share)
  assert.doesNotMatch(context(), /DCF FCFE|rettifica/)
  const text = context(true)
  assert.match(text, /DCF FCFE/)
  assert.match(text, /rettifica/)
  assert.doesNotMatch(text, /riservata|FR0000121014/)
})
