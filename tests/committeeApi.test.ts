import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '../api/analyst.ts'
import { deskNames, desks } from '../src/analystModel.ts'

test('il comitato e il singolo mandato usano una sola chiamata ciascuno; convalida, annullamento e limiti restano attivi', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  process.env.OPENAI_API_KEY = 'fixture'
  const input = { question: 'Analizza', context: '[P] Dati di prova' }
  const call = (desk: string, signal?: AbortSignal) =>
    POST(
      new Request('http://localhost/api/analyst', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ desk, ...input, instructions: 'Non inoltrare', model: 'ignora' }),
        signal,
      }),
    )
  const controller = new AbortController()
  let cancel = false
  const mock = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (cancel) {
      controller.abort()
      init.signal?.throwIfAborted()
    }
    return Response.json({
      status: 'completed',
      model: 'gpt-6.3-astra',
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Sintesi' }] }],
    })
  })
  assert.equal((await call('amministratore')).status, 400)
  assert.equal(mock.mock.callCount(), 0)
  const response = await call('committee')
  assert.deepEqual(await response.json(), { model: 'gpt-6.3-astra', answer: 'Sintesi' })
  assert.match(response.headers.get('Cache-Control')!, /no-store/)
  assert.equal(mock.mock.callCount(), 1)
  const body = (i: number) => JSON.parse(String(mock.mock.calls[i].arguments[1]?.body))
  const team = body(0)
  assert.equal(team.store, false)
  assert.equal(team.model, 'gpt-6.3-astra')
  assert.equal(team.reasoning.effort, 'high')
  assert.equal(team.max_output_tokens, 8192)
  assert.deepEqual(JSON.parse(team.input), input)
  assert.doesNotMatch(team.instructions, /Non inoltrare/)
  for (const desk of desks.slice(1)) assert.ok(team.instructions.includes(`## ${deskNames[desk]}`))
  assert.match(team.instructions, /## Sintesi del comitato/)
  assert.equal((await call('valuation')).status, 200)
  assert.equal(mock.mock.callCount(), 2)
  assert.match(body(1).instructions, /## Valutazione/)
  assert.doesNotMatch(body(1).instructions, /## Growth|## Sintesi del comitato/)
  cancel = true
  assert.equal((await call('risk', controller.signal)).ok, false)
  assert.equal(mock.mock.calls[2].arguments[1]?.signal?.aborted, true)
  assert.equal((await call('committee')).status, 429)
  assert.equal(mock.mock.callCount(), 3)
})
