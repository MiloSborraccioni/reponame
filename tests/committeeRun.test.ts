import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '../api/analyst.ts'
import { checkRound, order, tokenUsage, validOpinion, type Round } from '../src/committeeProtocol.ts'
import { runPanel, usageSummary, type Usage } from '../src/committeeRun.ts'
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
  const result = await runPanel(
    packet,
    [],
    10,
    controller.signal,
    (rows) => seen.push(rows.length),
    () => {},
  )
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
  await assert.rejects(
    runPanel(
      packet,
      [],
      1,
      controller.signal,
      () => controller.abort(),
      () => {},
    ),
  )
  assert.equal(calls.length, 10)
})

test('il limite vale per un solo consenso; ripresa senza duplicati e consumi parziali anche su errore', async (t) => {
  let now = 5_000_000
  t.mock.method(performance, 'now', () => (now += 62000))
  const calls: Round[] = []
  const usage: Usage[] = []
  const record = (item: Usage) => usage.push(item)
  const signal = new AbortController().signal
  const progress = () => {}
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)).round)
    if (calls.length === 4)
      return Response.json({ error: 'Interruzione', usage: { total_tokens: 3 } }, { status: 502 })
    return Response.json({
      model: 'fixture',
      opinion,
      usage: calls.length === 2 ? null : { input_tokens: 10, output_tokens: 5 },
    })
  })
  for (const bad of [0, -1, 11, NaN, 1.5])
    await assert.rejects(runPanel(packet, [], bad, signal, progress, record))
  assert.equal(calls.length, 0)
  const first = await runPanel(packet, [], 1, signal, progress, record)
  assert.equal(calls.length, 1)
  assert.match(usageSummary(usage), /15 token · 10 in ingresso, 5 in uscita/)
  await assert.rejects(runPanel(packet, first, 10, signal, progress, record))
  const next = await runPanel(packet, first, 2, signal, progress, record)
  assert.deepEqual(
    calls.map((c) => c.role),
    order.slice(0, 3),
  )
  assert.equal(next[0], first[0])
  assert.match(usageSummary(usage), /parziale · 30 token.*2 invii su 3/)
  await assert.rejects(runPanel(packet, next, 2, signal, progress, record))
  assert.equal(calls.length, 4)
  assert.match(usageSummary(usage), /parziale · 33 token.*3 invii su 4/)
  assert.equal(tokenUsage({ total_tokens: 1, input_tokens: 12, output_tokens: 9 }), undefined)
  assert.equal(tokenUsage({ total_tokens: -1 }), undefined)
  assert.match(usageSummary([undefined]), /non disponibile/)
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
      usage: {
        input_tokens: 40,
        output_tokens: 60,
        total_tokens: 100,
        output_tokens_details: { reasoning_tokens: 20 },
      },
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
  const valid = await call(true)
  assert.equal(valid.status, 200)
  const usage = { input_tokens: 40, output_tokens: 60, total_tokens: 100 }
  assert.deepEqual((await valid.json()).usage, usage)
  source = 'A'
  const rejected = await call(true)
  assert.equal(rejected.status, 502)
  assert.deepEqual((await rejected.json()).usage, usage)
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
