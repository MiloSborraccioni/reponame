import assert from 'node:assert/strict'
import test from 'node:test'
import { POST } from '../api/analyst.ts'
import { analyze, makeBook, type Stock } from '../src/book.ts'
import {
  draftsFor,
  evidenceFor,
  prompts,
  runAnalysis,
  taskFor,
  withNewDrafts,
  type AnalysisInput,
} from '../src/assistant.ts'
import { parseReading, validEvidence, type Task } from '../src/assistantProtocol.ts'
import { sessionReport } from '../src/session.ts'

const noop = () => {}
const stock: Stock = {
  symbol: 'HIDDEN',
  currency: 'EUR',
  name: 'Nome privato',
  exchange: 'MIL',
  sector: 'Industria',
  quantity: 999999,
  cost: 78901,
  price: 89012,
}
function input(demo = false): AnalysisInput {
  const book = makeBook([stock, { ...stock, symbol: 'ALT' }], 1, '2026-01-02', '2026-01-02', demo)
  const stats = analyze(book, new Map())
  const report = sessionReport(book, stats, {}, { ticks: [], bars: {} }, Date.now())
  book.theses[stats.rows[0].id] = {
    idea: 'Confidenziale',
    invalid: '',
    watch: '',
    review: '',
    strategy: 'Growth',
    target: '',
    floor: '',
    state: 'Valida',
  }
  return {
    book,
    rows: stats.rows,
    feeds: { market: true, eulerpool: true },
    session: {
      ...report,
      canLoad: false,
      busy: false,
      load: async () => {
        throw Error('Non autorizzata')
      },
    },
  }
}
const draft = { idea: 'Ipotesi su P1', watch: 'Margine', invalid: 'Calo' }
const response = {
  summary: 'P1 e P2',
  next: 'Verificare i periodi',
  drafts: { P1: draft, P2: { ...draft, idea: 'Ipotesi su P2' } },
}
const run = (data: AnalysisInput, task: Task, ai = true, signal = new AbortController().signal) =>
  runAnalysis(data, task, prompts[task], ai, signal, noop, noop)

test('preselezioni e domande individuano il lavoro richiesto', () => {
  for (const [task, text] of Object.entries(prompts)) assert.equal(taskFor(text), task)
  assert.equal(taskFor('Fammi le tesi di tutti i titoli in portafogli'), 'theses')
  assert.equal(taskFor('Simula il rischio con Monte Carlo'), 'risk')
  assert.equal(taskFor('Chi guadagna oggi?'), 'session')
  assert.equal(taskFor('Analizza i bilanci di ABB'), 'accounts')
  assert.equal(taskFor('Che cosa devo sapere?'), 'complete')
})
test('dati demo mai inviati e interruzione rispettata prima di OpenAI', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  const b = await run(input(true), 'complete')
  assert.equal(b.risk?.simulation, null)
  assert.equal(draftsFor(b).length, 2)
  assert.equal(b.reading, undefined)
  const controller = new AbortController()
  const data = input()
  data.session.canLoad = true
  data.session.load = async () => controller.abort()
  await assert.rejects(run(data, 'complete', true, controller.signal), { name: 'AbortError' })
  assert.equal(fetch.mock.callCount(), 0)
})
test('una sola lettura, nessun identificativo o testo privato, bozze salvate soltanto se mancanti', async (t) => {
  const data = input()
  const before = structuredClone(data.book)
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, '/api/analyst')
    const body = JSON.parse(String(options.body))
    assert.equal(body.consent, true)
    assert.equal(body.assisted, true)
    assert.ok(validEvidence(body.evidence))
    assert.doesNotMatch(String(options.body), /Confidenziale|HIDDEN|privato|ALT|999999|78901|89012|MIL/)
    return Response.json({ answer: JSON.stringify(response) })
  })
  const b = await run(data, 'complete')
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(b.reading?.summary, response.summary)
  assert.equal(b.total, 'Totale di seduta non calcolato.')
  assert.match(evidenceFor(b).scope, /non attuali/)
  const next = withNewDrafts(b)
  assert.deepEqual(data.book, before)
  assert.deepEqual(next.theses['MIL:HIDDEN'], before.theses['MIL:HIDDEN'])
  assert.equal(next.theses['MIL:ALT'].idea, 'Ipotesi su MIL:ALT')
  assert.equal(next.revisions?.['MIL:ALT'][0].state, 'In revisione')
  assert.throws(() => parseReading(JSON.stringify({ ...response, drafts: { P1: draft } }), evidenceFor(b)))
})
test('la seduta legge il nuovo esito filtrato, non il totale o i dati precedenti', async () => {
  const data = input()
  data.rows = data.rows.slice(0, 1)
  data.session.canLoad = true
  data.session.load = async (_, assist) => {
    assert.deepEqual(assist?.ids, ['MIL:HIDDEN'])
    const report = sessionReport(data.book, analyze(data.book), {}, { ticks: [], bars: {} }, Date.now())
    report.moves.set('MIL:HIDDEN', {
      price: 10,
      previous: 8,
      date: '2026-01-02',
      source: 'Chiusura Eulerpool',
      change: 25,
    })
    assist?.receive({ ...report, change: 12 })
  }
  const b = await run(data, 'session', false)
  assert.match(b.moves![0], /25.00% · 2026-01-02 · Chiusura Eulerpool/)
  assert.equal(b.total, 'Totale di seduta non calcolato.')
  assert.equal(b.risk, undefined)
  assert.equal(b.facts, undefined)
})
test('risposta AI fuori schema: la bozza locale e gli indicatori restano consultabili', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ answer: '{"destination":"tesi"}' }))
  const b = await run(input(), 'theses')
  assert.equal(b.reading, undefined)
  assert.equal(draftsFor(b).length, 2)
  assert.match(b.issues.join(' '), /OpenAI/)
})
test('API: rifiuta campi imprevisti, assenza di consenso e bozze non richieste', async (t) => {
  const env = { ...process.env }
  t.after(() => {
    process.env = env
  })
  process.env.OPENAI_API_KEY = 'fixture'
  const evidence = evidenceFor(await run(input(), 'risk', false))
  const call = (patch: object = {}) =>
    POST(
      new Request('http://localhost/api/analyst', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Rischi?', assisted: true, evidence, consent: true, ...patch }),
      }),
    )
  const fetch = t.mock.method(globalThis, 'fetch', async (_: string, options: RequestInit) => {
    const request = JSON.parse(String(options.body))
    assert.equal(request.store, false)
    assert.equal(request.text.format.strict, true)
    assert.deepEqual(JSON.parse(request.input).positions.P1, evidence.positions[0])
    return Response.json({
      model: 'test',
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify({ ...response, drafts: {} }) }],
        },
      ],
    })
  })
  assert.equal((await call({ consent: false })).status, 400)
  assert.equal((await call({ evidence: { ...evidence, notes: 'private' } })).status, 400)
  assert.equal((await call({ round: {} })).status, 400)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal((await call()).status, 200)
  assert.throws(() => parseReading(JSON.stringify(response), evidence))
})
