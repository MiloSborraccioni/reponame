import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '../api/analyst.ts'
import { checkRound, order, validOpinion, type Round } from '../src/committeeProtocol.ts'
import { runPanel } from '../src/committeeRun.ts'
import { changes, monitor } from '../src/thesisMonitor.ts'
import type { Statements } from '../src/thesisEvidence.ts'

const packet = {
  scope: 'analyst',
  context: '[P] Pesi simulati',
  question: 'Quale rischio?',
} as const
const opinion = {
  source: 'P',
  position: 'Incerta',
  finding: 'Ipotesi fragile.',
  objection: 'Mancano i dati.',
  test: 'Verifica il prossimo esercizio.',
}
const round = { packet, role: 'research', opinions: {}, consent: true }

test('otto chiamate isolate, CIO e comitato con i rispettivi pareri, senza tentativi impliciti', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => (now += 62000))
  const calls: Round[] = []
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)).round)
    return Response.json({ model: 'fixture', opinion })
  })
  const seen: number[] = []
  const controller = new AbortController()
  const result = await runPanel(packet, [], controller.signal, (rows) => seen.push(rows.length))
  assert.deepEqual(
    seen,
    order.map((_, i) => i),
  )
  assert.deepEqual(
    result.map((r) => r.role),
    order,
  )
  assert.deepEqual(
    calls.map((r) => Object.keys(r.opinions).length),
    [0, 0, 0, 0, 0, 0, 0, 0, 8, 9],
  )
  for (const r of calls) assert.ok(checkRound(r, 'analyst'))
  assert.equal(checkRound({ ...round, role: 'cio' }, 'analyst'), undefined)
  assert.equal(checkRound(round, 'thesis'), undefined)
  assert.equal(validOpinion({ ...opinion, source: 'N1' }, ['P']), false)
  await assert.rejects(runPanel(packet, [], controller.signal, () => controller.abort()))
  assert.equal(calls.length, 10)
})

test('l’endpoint richiede il consenso, impone lo schema e scarta fonti estranee', async (t) => {
  const env = { ...process.env }
  t.after(() => {
    process.env = env
  })
  process.env.OPENAI_API_KEY = 'fixture'
  const call = (consent: boolean) =>
    POST(
      new Request('http://localhost/api/analyst', {
        method: 'POST',
        headers: {
          'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ round: { ...round, consent } }),
      }),
    )
  let source = 'P'
  const mock = t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    assert.equal(body.store, false)
    assert.equal(body.text.format.strict, true)
    assert.deepEqual(body.text.format.schema.properties.source.enum, ['P'])
    return Response.json({
      status: 'completed',
      model: 'fixture',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({ ...opinion, source }),
            },
          ],
        },
      ],
    })
  })
  assert.equal((await call(false)).status, 400)
  assert.equal((await call(true)).status, 200)
  source = 'A'
  assert.equal((await call(true)).status, 502)
  assert.equal(mock.mock.callCount(), 2)
})

test('test espliciti distinti dalla prosa, conflitto bloccante, confronto revisioni', () => {
  const t = {
    idea: 'Ricavi',
    invalid: '[Test] Esercizio · Ricavi a/a < 2,5%',
    state: 'Valida',
    watch: '',
    strategy: '',
    review: '',
    floor: '',
    target: '',
  }
  const reports: Statements = {
    source: 'Eulerpool',
    gaps: [],
    asOf: '2026-05-01',
    annual: {
      date: '2025-12-31',
      previous: '2024-12-31',
      salesYoY: -2,
      operatingMargin: null,
      marginChangePP: null,
      incomeYoY: null,
      fcfToIncome: null,
      fcfMargin: null,
    },
  }
  const revised = { ...t, invalid: 'Ricavi negativi' }
  assert.equal(monitor(t, reports, false).status, 'Possibile invalidazione')
  assert.equal(monitor(revised, reports, false).status, 'Possibile indebolimento')
  assert.equal(monitor(t, { ...reports, conflict: 'Conflitto' }, false).status, 'Prove insufficienti')
  assert.equal(changes(t, revised)[0].field, 'Invalidazione')
})
