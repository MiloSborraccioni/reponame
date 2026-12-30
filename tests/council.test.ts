import assert from 'node:assert/strict'
import test from 'node:test'
import { POST } from '../api/thesis.ts'
import { analyze, type Book } from '../src/book.ts'
import {
  eventContext,
  previousText,
  reviewDate,
  reviewedBook,
  runCouncil,
  type Minutes,
} from '../src/council.ts'
import {
  specialists,
  validAnswer,
  validHearing,
  type Decision,
  type Hearing,
  type Panel,
} from '../src/councilProtocol.ts'
import { councilIntent } from '../src/navigationIntent.ts'

const code = 'AAPL.US',
  id = 'NASDAQ:AAPL'
const now = Date.parse('2026-12-30T18:00Z')
const rule = '[Test] Trimestre · Margine operativo < 10%'
const old = {
  strategy: 'Growth privato',
  idea: 'Tesi privata',
  watch: 'Segreto',
  invalid: `Verifica\n${rule}`,
  review: '2027-01-20',
  target: '353',
  floor: '56',
  state: 'Invalidata',
}
const book: Book = {
  demo: false,
  asOf: '2026-12-01',
  fxDate: '2026-12-01',
  fx: 1.1,
  trades: [],
  snapshots: [],
  stocks: [
    {
      name: 'Nome privato',
      symbol: 'AAPL',
      sector: 'Settore privato',
      quantity: 743213,
      cost: 432112,
      exchange: 'NASDAQ',
      price: 131,
      currency: 'USD',
      isin: 'US0378331005',
    },
  ],
  theses: { [id]: old },
  evidence: { [id]: 'Appunto segreto' },
  models: {
    [id]: {
      eps: 5,
      growth: 10,
      years: 5,
      discount: 8,
      multiple: 25,
      date: '2026-01-01',
      source: 'Fonte segreta',
    },
  },
}
const { rows } = analyze(book)
const input = {
  book,
  rows,
  feeds: { market: true, eulerpool: false },
  codes: { [id]: code },
  markets: { headlines: [], indicators: [] },
}
const options = { question: '', events: false, shareTheses: false, sectors: false }
const company = { code, facts: 'Margine industriale', exposure: '10%', models: '', events: '', thesis: '' }
const hearing: Hearing = {
  consent: true,
  role: 'capital',
  mandate: {
    question: 'Che cosa verificare?',
    shareTheses: false,
    companies: [company],
    macro: '',
    rotation: '',
  },
}
const opinion = {
  [code]: {
    source: 'facts' as const,
    reading: 'Fatto da verificare',
    risk: 'Ciclo',
    test: 'Margine trimestrale',
  },
}
const panel: Panel = { capital: opinion, challenge: opinion, franchise: opinion }
const decision: Decision = {
  source: 'facts',
  priority: 'Urgente',
  advice: 'Controlla il margine',
  dissent: 'Ciclo',
  idea: 'Crescita se il margine regge',
  watch: 'Margine a/a',
  invalid: 'Calo per due trimestri',
  horizon: '30',
}
const verdict = { summary: 'Rivedere la crescita', decisions: { [code]: decision } }

test('il mandato non accetta consenso implicito, testo non autorizzato o pareri contaminati', () => {
  assert.ok(validHearing(hearing))
  const chair: Hearing = { ...hearing, role: 'chair', panel }
  assert.ok(validHearing(chair))
  for (const extra of [
    { consent: false },
    { panel },
    { role: 'chair' },
    { role: 'chair', panel: { capital: opinion } },
    { mandate: { ...hearing.mandate, companies: [company, company] } },
    { mandate: { ...hearing.mandate, companies: [{ ...company, thesis: 'Testo' }] } },
    { mandate: { ...hearing.mandate, companies: [{ ...company, cost: 10 }] } },
  ])
    assert.equal(validHearing({ ...hearing, ...extra }), false)
  assert.ok(validAnswer(opinion, hearing))
  assert.ok(validAnswer(verdict, chair))
  for (const extra of [
    { source: 'thesis' },
    { priority: 'Alta' },
    { horizon: '0' },
    { watch: 'Compra subito' },
    { invalid: '[Test] Soglia' },
  ])
    assert.ok(!validAnswer({ ...verdict, decisions: { [code]: { ...decision, ...extra } } }, chair))
  assert.ok(!validAnswer({ ...opinion, 'MSFT.US': opinion[code] }, hearing))
  assert.ok(councilIntent('Dammi consigli sulle priorità del portafoglio'))
  assert.ok(!councilIntent('Mostrami le tesi'))
})

test('il presidente richiede tre letture valide, store disattivato e schema per ticker', async (t) => {
  const key = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'fixture'
  t.after(() => {
    if (key === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = key
  })
  const chair = { ...hearing, role: 'chair', panel }
  const call = (body: unknown) =>
    POST(
      new Request('http://localhost/api/thesis', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify(body),
      }),
    )
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body))
    assert.equal(data.store, false)
    assert.equal(data.text.format.strict, true)
    assert.deepEqual(data.text.format.schema.properties.decisions.required, [code])
    assert.deepEqual(JSON.parse(data.input), chair)
    return Response.json({
      model: 'fixture',
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(verdict) }] }],
    })
  })
  assert.equal((await call({ hearing, round: {} })).status, 400)
  assert.equal((await call({ hearing: { ...chair, consent: false } })).status, 400)
  assert.equal((await call({ hearing: { ...chair, panel: {} } })).status, 400)
  assert.equal((await call({ hearing: chair })).status, 200)
  assert.equal(fetch.mock.callCount(), 1)
})

test('il confronto salva solo su conferma, conserva regole e stato, rifiuta dati obsoleti', () => {
  const minutes: Minutes = {
    book,
    at: now,
    ids: { [code]: id },
    groups: [
      {
        mandate: {
          ...hearing.mandate,
          shareTheses: true,
          companies: [{ ...company, thesis: previousText(old) }],
        },
        panel,
        verdict,
      },
    ],
    gaps: [],
    usage: [],
  }
  const next = reviewedBook(book, minutes, [code])
  assert.equal(next.stocks, book.stocks)
  assert.equal(next.theses[id].idea, decision.idea)
  assert.equal(next.theses[id].state, 'Invalidata')
  assert.equal(next.theses[id].floor, '56')
  assert.equal(next.theses[id].review, old.review)
  assert.equal(next.theses[id].invalid, decision.invalid + '\n' + rule)
  assert.equal(next.revisions![id][1].idea, old.idea)
  assert.throws(() => reviewedBook({ ...book }, minutes, [code]))
  assert.throws(() => reviewedBook(book, minutes, ['MSFT.US']))
  assert.equal(reviewDate(Date.parse('2026-03-28T23:30Z'), '7'), '2026-04-05')
})

test('notizie ed eventi: niente link, stime future come risultati o cache scadute', () => {
  const feed = {
    code,
    earnings: {
      fetchedAt: now,
      expiresAt: now + 1000,
      items: [
        {
          upcoming: true,
          actual: 11,
          estimate: 5,
          surprisePct: 120,
          periodEnd: null,
          currency: 'USD',
          session: null,
          reportDate: '2027-01-02',
        },
      ],
    },
    news: {
      fetchedAt: now,
      expiresAt: now + 1000,
      items: [
        {
          title: 'Comunicazione',
          link: 'https://example.org/',
          date: '2026-12-30T12:00Z',
          source: 'example.org',
          polarity: null,
        },
      ],
    },
  }
  const text = eventContext(feed, code, now)
  assert.match(text, /Data attesa/)
  assert.match(text, /Comunicazione/)
  assert.doesNotMatch(text, /120|sorpresa|https/)
  assert.equal(eventContext(feed, code, now + 1001), '')
  assert.equal(eventContext(feed, 'MSFT.US', now), '')
})

for (const denied of [false, true])
  test(
    denied
      ? 'un rifiuto ferma la sintesi senza nuove richieste'
      : 'raccolta, tre incarichi separati e sintesi senza dati privati; nessuna sostituzione implicita',
    async (t) => {
      t.mock.method(Date, 'now', () => now)
      if (denied) t.mock.method(performance, 'now', () => 1000000)
      const sent: Hearing[] = []
      const snapshot: Minutes[] = []
      t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body))
        if (url === '/api/market') {
          if (body.action !== 'report') return Response.json([])
          return Response.json({
            code,
            isin: book.stocks[0].isin,
            name: 'Apple',
            exchange: 'US',
            sector: 'Technology',
            asOf: '2026-12-29',
            pe: 24,
            quarterly: [],
            yearly: Array.from({ length: 4 }, (_, i) => ({
              date: `${2025 - i}-12-31`,
              filed: null,
              currency: 'USD',
              revenue: 100 - i * 5,
              income: 10,
              operating: 12,
              netDebt: 7,
              fcf: 10,
              equity: 40,
            })),
          })
        }
        sent.push(body.hearing)
        if (denied && body.hearing.role === 'challenge') return Response.json({}, { status: 429 })
        return Response.json({
          review: body.hearing.role === 'chair' ? verdict : opinion,
          usage: { total_tokens: 10 },
        })
      })
      const run = runCouncil(
        input,
        rows,
        options,
        new AbortController().signal,
        () => {},
        (m) => snapshot.push(m),
      )
      if (denied) {
        await assert.rejects(run, /Limite OpenAI/)
        assert.deepEqual(
          sent.map((h) => h.role),
          specialists,
        )
        assert.equal(snapshot.at(-1)?.groups[0].verdict, undefined)
        assert.match(snapshot.at(-1)!.gaps.join(' '), /parziali/)
        return
      }
      await run
      assert.deepEqual(
        sent.map((h) => h.role),
        [...specialists, 'chair'],
      )
      assert.ok(sent.every((h) => validHearing(h) && 'panel' in h === (h.role === 'chair')))
      assert.doesNotMatch(JSON.stringify(sent), /privat[oa]|segreto|segreta|US0378331005|743213|432112/i)
      assert.match(sent[0].mandate.companies[0].models, /Modello EPS/)
      assert.match(sent[0].mandate.companies[0].exposure, /Stress ipotetico/)
      assert.throws(() => reviewedBook(book, snapshot.at(-1)!, [code]))
      assert.equal(snapshot.at(-1)?.usage.length, 4)
      assert.equal(snapshot[0].groups[0].verdict, undefined)
    },
  )

test('interruzione, demo e listino ambiguo non avviano chiamate', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail())
  const start = (data: typeof input, signal = new AbortController().signal) =>
    runCouncil(
      data,
      rows,
      options,
      signal,
      () => {},
      () => {},
    )
  await assert.rejects(start(input, AbortSignal.abort()))
  await assert.rejects(start({ ...input, book: { ...book, demo: true } }))
  await start({ ...input, codes: { ...input.codes, ...{ duplicato: code } } })
  assert.equal(fetch.mock.callCount(), 0)
})
