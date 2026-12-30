// Explicit metered smoke test: never open a real book or log model/provider payloads.
import { POST as market } from '../api/market.ts'
import { POST as thesis } from '../api/thesis.ts'
import { analyze, today, type Book } from '../src/book.ts'
import { runCouncil, type Minutes } from '../src/council.ts'

if (!process.argv.includes('--consumo')) throw Error('Prova a consumo: confermare con --consumo.')
const book: Book = {
  demo: false,
  asOf: today(),
  fx: 1,
  fxDate: today(),
  snapshots: [],
  trades: [],
  theses: {},
  stocks: [
    {
      symbol: 'ASML',
      exchange: 'AS',
      isin: 'NL0010273215',
      currency: 'EUR',
      name: 'ASML',
      sector: 'Tecnologia',
      cost: 1,
      price: 1,
      quantity: 1,
    },
    {
      symbol: 'AAPL',
      exchange: 'US',
      isin: 'US0378331005',
      currency: 'USD',
      name: 'Apple',
      sector: 'Tecnologia',
      cost: 1,
      price: 1,
      quantity: 1,
    },
  ],
}
const { rows } = analyze(book)
const upstream = globalThis.fetch
const controller = new AbortController()
let reads = 0,
  calls = 0
globalThis.fetch = async (input, init) => {
  if (typeof input !== 'string' || !input.startsWith('/')) return upstream(input, init)
  const ai = input === '/api/thesis'
  if (ai ? ++calls > 4 : input !== '/api/market' || ++reads > 10) controller.abort()
  controller.signal.throwIfAborted()
  const response = await (ai ? thesis : market)(
    new Request(`http://localhost${input}`, {
      ...init,
      headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
    }),
  )
  const body = JSON.parse(String(init?.body))
  console.log(ai ? body.hearing.role : body.action, response.status)
  if ([401, 402, 403, 429].includes(response.status)) controller.abort()
  return response
}
let result: Minutes | undefined
try {
  await runCouncil(
    {
      book,
      rows,
      codes: { 'AS:ASML': 'ASML.AS', 'US:AAPL': 'AAPL.US' },
      markets: { indicators: [], headlines: [] },
      feeds: { market: true, eulerpool: true },
    },
    rows,
    { question: '', shareTheses: false, events: true, sectors: false },
    controller.signal,
    () => {},
    (v) => {
      result = v
    },
  )
} catch {
  process.exitCode = 1
} finally {
  globalThis.fetch = upstream
  const g = result?.groups[0]
  const decisions = Object.keys(g?.verdict?.decisions ?? {})
  console.log({
    reads,
    calls,
    decisions,
    roles: Object.keys(g?.panel ?? {}),
    gaps: result?.gaps.length,
    evidence: g?.mandate.companies.map((c) => ({
      code: c.code,
      fields: c.facts.split(' | ').length,
      events: !!c.events,
    })),
    tokens: result?.usage.reduce((n, u) => n + (u?.total_tokens ?? 0), 0),
  })
  if (decisions.length !== 2 || calls !== 4) process.exitCode = 1
}
