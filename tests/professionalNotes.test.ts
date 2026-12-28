import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook } from '../src/book.ts'
import type { Grid } from '../src/lsegData.ts'
import { consensusNote, lsegNote } from '../src/professionalNotes.ts'

const date = '2025-12-31'
const isin = 'IT0003128367'

test('FactSet: revisioni opposte dello stesso EPS, senza trasformare una perdita in utile', () => {
  const row = {
    fsymId: 'MH33D6-R',
    metric: 'EPS' as const,
    relativePeriod: 1,
    estimateDate: date,
    fiscalEndDate: '2026-12-31',
    currency: 'EUR',
    mean: -1,
    median: null,
    low: null,
    high: null,
    standardDeviation: 0.2,
    estimateCount: 4,
    revision30: { mean: -2, changePct: 50, estimateDate: '2025-12-01' },
    revision90: { mean: -0.8, changePct: -25, estimateDate: '2025-10-02' },
  }
  const data = { id: row.fsymId, asOf: date, rows: [row] }
  const note = consensusNote(data)!
  assert.match(note.title, /EPS FY1.*segno opposto/)
  assert.match(note.positives[0], /30 giorni: \+50%/)
  assert.match(note.risks.join(' '), /90 giorni: -25%.*perdita/)
  assert.match(note.summary!, /Media -1 EUR.*Stime attuali: 4/)
  assert.match(note.positives[0], /-2 EUR del 1 dic 2025/)
  assert.match(note.checks!.growth, /P\/E non è significativo/)
  assert.match(note.limit!, /cambiano gli analisti/)
  const snapshot = { ...row, revision30: null, revision90: null }
  assert.match(consensusNote({ ...data, rows: [snapshot] })!.risks[0], /20%/)
  const revenue = { ...snapshot, metric: 'SALES' as const, mean: 10, median: 9.5 }
  const distribution = consensusNote({ ...data, rows: [revenue] })!
  assert.match(distribution.summary!, /Media 10 mln EUR, mediana 9,5 mln EUR.*0,2 mln EUR/)
  assert.doesNotMatch(distribution.checks!.growth, /EPS|per azione/)
  assert.equal(consensusNote({ ...data, rows: [{ ...snapshot, currency: null }] }), null)
  assert.equal(consensusNote({ ...data, rows: [] }), null)
})

test('LSEG: utile e cassa dello stesso bilancio, nessuna estrapolazione da dati ambigui', () => {
  const read = (dataset: string, ...rows: Grid['rows']) =>
    lsegNote({ dataset, rows, isin, retrieved: 0, partial: true })
  const latest = [date, 'EUR', 500, 100, -50, null]
  const note = read('fundamentals', ['2024-12-31', 'USD', 100, -30, 40, null], latest)!
  assert.match(note.positives[0], /20%/)
  assert.match(note.risks[0], /-50 EUR/)
  assert.match(note.summary!, /100 EUR di utile.*-50 EUR/)
  assert.match(read('fundamentals', [date, 'USD', 500, -10, 4])!.summary!, /non è significativo/)
  assert.equal(read('fundamentals', latest, latest), null)
  assert.equal(read('fundamentals', [date, 'EUR', 500, 100, null, 20]), null)
  assert.match(read('FY1', ['2026-12-31', date, 'EUR', 3, 3, null, 1])!.title, /una sola stima/)
  assert.equal(read('FY2', ['2027-12-31', date, 'EUR', 0, 1, 0.1, 4]), null)
  assert.equal(read('owners', ['Fondo', date, null, 1, 100]), null)
  assert.equal(read('close', ['TEST.MI', date, 'EUR', 7]), null)
})

test('Letture locali: solo PNC correnti e scenari compatibili con i volumi disponibili', async (t) => {
  const css = registerHooks({
    load(url, context, next) {
      return url.endsWith('.css') ? { format: 'module', shortCircuit: true, source: '' } : next(url, context)
    },
  })
  t.after(() => css.deregister())
  t.mock.method(globalThis, 'fetch', () => assert.fail('Richiesta inattesa'))
  const { ConsobResult } = await import('../src/consob.tsx')
  const { Liquidity } = await import('../src/liquidity.tsx')
  const first = { holder: 'A', issuer: 'Test', date, percent: 1.5 }
  const current = [first, { ...first, holder: 'B', percent: 0.5 }]
  const positions = { current, past: [first], below: [{ ...first, percent: 0.4 }] }
  const file = { published: date, byIsin: new Map([[isin, positions]]) }
  const consob = () => renderToStaticMarkup(createElement(ConsobResult, { file, isin }))
  assert.match(consob(), /75,0% delle PNC pubbliche correnti/)
  positions.current = []
  assert.doesNotMatch(consob(), /analyst-note/)

  const stock = {
    symbol: 'TEST',
    name: 'Test',
    exchange: 'BIT',
    sector: 'Test',
    quantity: 150,
    price: 10,
    cost: 9,
  }
  const [position] = analyze(makeBook([{ ...stock, currency: 'EUR' }], 1, date)).rows
  const lastClose = { date, price: 10, volume: 1000 }
  const d20 = { adv: 1000, medianVolume: 900, dailyValue: 10000, volatilityPct: 0, maxDrawdownPct: 0 }
  const data = {
    id: isin,
    fsymId: 'MH33D6-R',
    currency: 'EUR',
    adjDate: null,
    asOf: date,
    lastClose,
    ageDays: 0,
    stale: false,
    series: [lastClose],
    d20,
    d60: { ...d20, adv: 2000 },
  }
  const panel = (patch: Partial<typeof data>) =>
    renderToStaticMarkup(createElement(Liquidity, { data: { ...data, ...patch }, position }))
  assert.match(panel({}), /-50,00% rispetto.*5% del volume.*3,00 sedute.*2×.*12,00 sedute/)
  assert.doesNotMatch(panel({ stale: true }), /analyst-note/)
  assert.doesNotMatch(panel({ currency: 'USD' }), /analyst-note/)
})
