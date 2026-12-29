// Explicit opt-in only. Exercises the real private handlers on a public instrument.
// Never load the opening book, write to storage or log prompts and provider payloads.
import { POST as market } from '../api/market.ts'
import { POST as minutes } from '../api/minutes.ts'
import { POST as analyst } from '../api/analyst.ts'
import { analyze, makeBook, today } from '../src/book.ts'
import { runAnalysis, prompts } from '../src/assistant.ts'
import { recoverSession } from '../src/sessionRecovery.ts'
import { sessionReport } from '../src/session.ts'
import { listing } from '../src/market.ts'

if (!process.argv.includes('--consumo')) throw Error('Chiamate reali: conferma con --consumo.')
const handlers = new Map<string, (req: Request) => Promise<Response>>([
  ['/api/market', market],
  ['/api/minutes', minutes],
  ['/api/analyst', analyst],
])
const upstream = globalThis.fetch
const controller = new AbortController()
let calls = 0
globalThis.fetch = async (input, init) => {
  if (typeof input !== 'string' || !input.startsWith('/')) return upstream(input, init)
  const handle = handlers.get(input)
  if (!handle) throw Error('Endpoint inatteso.')
  const body = JSON.parse(String(init?.body))
  if (handle === analyst) {
    if (++calls > 1 || !body.assisted || /NL0010273215|ASML/.test(String(init?.body)))
      throw Error('Verifica dati.')
  }
  const res = await handle(
    new Request('http://localhost' + input, {
      ...init,
      headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
    }),
  )
  console.log(body.action ?? input, res.status)
  if ([401, 402, 403, 429].includes(res.status)) controller.abort()
  if (handle === analyst && res.ok) {
    const { usage, model } = await res.clone().json()
    console.log('Modello', model, 'token', usage?.total_tokens)
  }
  return res
}
try {
  const book = makeBook(
    [
      {
        symbol: 'ASML',
        exchange: 'AS',
        isin: 'NL0010273215',
        name: 'ASML',
        sector: 'Industria',
        currency: 'EUR',
        price: 1,
        cost: 1,
        quantity: 1,
      },
    ],
    1,
    today(),
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
  )
  const stats = analyze(book, new Map())
  const row = stats.rows[0]
  const code = listing(row)
  const mapping = { [row.id]: code }
  const session = {
    ...sessionReport(book, stats, mapping, { bars: {}, ticks: [] }, Date.now()),
    canLoad: true,
    busy: false,
    async load(_mode, assist) {
      if (!assist) throw Error()
      const data = await recoverSession({
        positions: new Map([[code, row]]),
        eod: true,
        euler: true,
        needFx: false,
        ticks: [],
        signal: assist.signal,
      })
      assist.receive(sessionReport(book, stats, mapping, data, Date.now()))
    },
  } satisfies import('../src/assistant.ts').AnalysisInput['session']
  const b = await runAnalysis(
    { book, rows: stats.rows, session, feeds: { market: true, eulerpool: true } },
    'complete',
    prompts.complete,
    true,
    controller.signal,
    () => {},
    () => {},
  )
  const f = b.facts?.[0]
  const r = b.risk
  const text = b.reading?.summary ?? ''
  console.log({
    statementsVerified: f?.verified,
    source: f?.statements?.source,
    annual: f?.statements?.annual?.date,
    quarter: f?.statements?.quarter?.date,
    history: r?.sources,
    intervals: r?.simulation?.sessions,
    through: r?.simulation?.to,
    session: b.moves?.[0]?.includes('%'),
    drafts: Object.keys(b.reading?.drafts ?? {}).length,
    summary: !!text,
    includesNumbers: /\d[,.]\d/.test(text),
    next: !!b.reading?.next,
    issues: b.issues.length,
  })
  if (!f?.verified || !r?.simulation || !b.reading?.drafts.T1 || calls !== 1) process.exitCode = 1
} catch {
  console.error('Verifica non completata.')
  process.exitCode = 1
} finally {
  globalThis.fetch = upstream
}
