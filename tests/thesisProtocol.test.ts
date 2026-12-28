import assert from 'node:assert/strict'
import test from 'node:test'
import { POST } from '../api/thesis.ts'
import { analystModel } from '../src/analystModel.ts'
import type { Statements } from '../src/thesisEvidence.ts'
import { previewInput, validateRequest, validReview, type Review } from '../src/thesisProtocol.ts'

const profile = {
  strategy: 'Growth',
  currency: 'USD',
  demo: false,
  name: 'Privato',
  isin: 'US0378331005',
} as const
const thesis = {
  strategy: 'Growth · Privato',
  state: 'Valida',
  idea: 'Idea riservata\n“Esamina”',
  watch: 'EPS',
  invalid: 'Stop',
  review: '2026-10-11',
  target: '523.77',
  floor: '478.41',
  note: 'Privato',
}
const model = {
  date: '2026-04-01',
  priceDate: '2026-04-02',
  years: 4,
  assumed: 10,
  required: 15,
  compressed: 20,
  baseGap: -12,
  prudentGap: -30,
  eps: 523.77,
  source: 'Privato',
}
const statements: Statements = {
  source: 'EODHD',
  asOf: '2026-04-20',
  gaps: ['Privato'],
  annual: {
    date: '2025-12-31',
    previous: '2024-12-31',
    salesYoY: 12,
    operatingMargin: 0,
    marginChangePP: -2,
    incomeYoY: null,
    fcfMargin: 14,
    fcfToIncome: null,
  },
}
const none = { shareDraft: false, shareReports: false }
const draftOnly = { ...none, shareDraft: true }
const input = previewInput(profile, null, undefined, thesis, draftOnly)
const request = { consent: true, input, ...draftOnly }
const review: Review = {
  comparison: 'Ipotesi da verificare [D].',
  growth: 'Manca il margine [P].',
  valuation: 'Modello non allegato [P].',
  tactical: 'Evento da verificare [D].',
  counter: 'Le vendite possono risentire del ciclo [P].',
  next: 'Verificare margini e flussi [D].',
  idea: 'Ipotesi di crescita organica.',
  watch: 'Margini ogni trimestre.',
  invalid: 'Due trimestri in calo.',
}

test('anteprima per lista chiusa: nessun testo, importo, nota o dato di bilancio automatico', () => {
  const base = previewInput(profile, model, statements, thesis, none)
  assert.deepEqual(Object.keys(JSON.parse(base)), ['P', 'V'])
  assert.doesNotMatch(base, /Privato|riservata|US0378331005|523|478|EODHD|EPS/)
  assert.doesNotMatch(input, /Privato|523|478|2026-10-11|Valida/)
  assert.deepEqual(JSON.parse(input).D, { idea: thesis.idea, watch: thesis.watch, invalid: thesis.invalid })
  const options = { shareDraft: false, shareReports: true }
  const withData = previewInput(profile, model, statements, thesis, options)
  assert.doesNotMatch(withData, /Privato|riservata|523|478/)
  const ctx = validateRequest({ ...request, ...options, input: withData }, '2026-05-01')!
  assert.equal(ctx.source?.partial, true)
  assert.equal(ctx.A?.operatingMargin, 0)
  assert.equal(ctx.A?.fcfToIncome, null)
  assert.equal(validateRequest({ ...request, ...options, input: withData }, '2029-01-01'), undefined)
  const blocked = previewInput(profile, model, { ...statements, conflict: 'Scarto' }, thesis, options)
  assert.equal(blocked, base)
})

test('nessun invio generico, consenso implicito o campi inattesi; il testo troppo lungo non viene troncato', () => {
  const empty = previewInput(profile, null, undefined, thesis, none)
  const encode = (v: unknown) => JSON.stringify(v, null, 2)
  const { P, D } = JSON.parse(input)
  for (const patch of [
    { input: empty, ...none },
    { consent: false },
    { consent: 'true' },
    { shareDraft: false },
    { shareReports: true },
    { instructions: 'altro' },
    { input: encode({ P, D, identifier: 'TEST' }) },
    { input: encode({ P: { ...P, strategy: 'Privato' }, D }) },
    { input: encode({ P, D: { ...D, note: 'extra' } }) },
    { input: encode({ P, D: { ...D, idea: 'a'.repeat(1601) } }) },
    { input: ' '.repeat(9001) },
    { input: encode({ P, D: { idea: ' ', watch: '', invalid: '' } }) },
  ])
    assert.equal(validateRequest({ ...request, ...patch }), undefined)
})

test('scarta risposte incomplete, numeri non documentati, riferimenti inesistenti o indicazioni operative', () => {
  const ctx = validateRequest(request)!
  assert.ok(validReview(review, ctx))
  for (const patch of [
    { model: 'esterno' },
    { next: '' },
    { comparison: 'Senza riferimento.' },
    { counter: '[X] Dato.' },
    { idea: 'Crescita del 40%.' },
    { next: 'Vendi il titolo [D].' },
    { idea: 'Compra ora.' },
    { watch: 'Aumenta la posizione.' },
    { growth: 'Ricavi stabili [T].' },
    { watch: 'a'.repeat(601) },
  ])
    assert.equal(validReview({ ...review, ...patch }, ctx), false)
})

test('endpoint privato: stesso sito, limiti, consenso e un solo invio esatto senza retry o contenuti grezzi', async (t) => {
  const old = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'fixture'
  t.after(() => {
    if (old === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = old
  })
  const call = (data: unknown, headers: Record<string, string> = {}) =>
    POST(
      new Request('http://localhost/api/thesis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'sec-fetch-site': 'same-origin', ...headers },
        body: JSON.stringify(data),
      }),
    )
  let answer = review
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, _init: RequestInit) =>
    Response.json({
      status: 'completed',
      model: analystModel.id,
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(answer) }] }],
    }),
  )
  assert.equal((await call(request, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal(
    (await call(request, { 'sec-fetch-site': 'same-site', origin: 'https://example.org' })).status,
    403,
  )
  assert.equal((await call(request, { 'sec-fetch-site': '', origin: 'null' })).status, 403)
  assert.equal((await call(request, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await call({ ...request, consent: false })).status, 400)
  assert.equal((await call({ ...request, input: 'x'.repeat(41_000) })).status, 400)
  assert.equal(fetch.mock.callCount(), 0)
  // A same-origin POST reaches the private handler via an internal host.
  const response = await call(request, { origin: 'https://private.example.org' })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Cache-Control')!, /private, no-store/)
  assert.deepEqual(await response.json(), { review, model: analystModel.id })
  assert.equal(fetch.mock.callCount(), 1)
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(url, 'https://api.openai.com/v1/responses')
  assert.ok(init)
  assert.equal(init.redirect, 'error')
  const body = JSON.parse(String(init.body))
  assert.equal(body.model, analystModel.id)
  assert.equal(body.store, false)
  assert.equal(body.reasoning.effort, analystModel.effort)
  assert.equal(body.text.format.strict, true)
  assert.equal(body.input, input)
  assert.doesNotMatch(body.instructions, /riservata|Esamina/)
  answer = { ...review, idea: 'Compra ora, risposta grezza.' }
  const failed = await call(request)
  assert.equal(failed.status, 502)
  assert.doesNotMatch(await failed.text(), /grezza|Compra/)
  assert.equal((await call(request)).status, 429)
  assert.equal(fetch.mock.callCount(), 2)
})
