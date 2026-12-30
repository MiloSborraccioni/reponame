// Explicit, metered smoke test. Only public tickers, no saved holdings, prices or model output in logs.
import { POST as market } from '../api/market.ts'
import { POST as analyst } from '../api/analyst.ts'
import { interpretResearch, investigate, type Investigation } from '../src/investment.ts'
import { rotationEvidence, rotationSymbols } from '../src/rotation.ts'
import { RotationSession } from '../src/rotationData.ts'

if (!process.argv.includes('--consumo'))
  throw Error('Uso reale EODHD, Eulerpool e OpenAI: conferma con --consumo.')
const upstream = globalThis.fetch
const controller = new AbortController()
const { signal } = controller
let paid = 0
let reads = 0
globalThis.fetch = async (input, init) => {
  if (typeof input !== 'string' || !input.startsWith('/')) return upstream(input, init)
  signal.throwIfAborted()
  const model = input === '/api/analyst'
  if (model ? ++paid > 2 : input !== '/api/market' || ++reads > rotationSymbols.length + 10)
    throw Error('Limite prova.')
  const response = await (model ? analyst : market)(
    new Request(`http://localhost${input}`, {
      ...init,
      headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
    }),
  )
  if (model || !response.ok)
    console.log(model ? 'OpenAI' : JSON.parse(String(init?.body)).action, response.status)
  if ([401, 402, 403, 429].includes(response.status) || (model && !response.ok)) controller.abort()
  return response
}
try {
  const { report, stopped } = await new RotationSession().load(signal, () => {})
  if (stopped || !report) throw Error('Prova rotazioni interrotta.')
  console.log({ date: report.dates[0], pairs: report.rows.length, missing: report.missing })
  const evidence = rotationEvidence(report)
  if (evidence) {
    const v = await interpretResearch(
      { kind: 'rotation', evidence },
      'Quali rotazioni emergono e con quali limiti?',
      signal,
    )
    console.log({ rotation: !!v.summary })
  } else process.exitCode = 1
  let outcome: Investigation | undefined
  await investigate(
    [
      { code: 'ASML.AS', isin: 'NL0010273215' },
      { code: 'AAPL.US', isin: 'US0378331005' },
    ],
    { market: true, eulerpool: true },
    '',
    true,
    signal,
    () => {},
    (v) => {
      outcome = v
    },
    () => rotationEvidence(report) ?? undefined,
  )
  const results = outcome?.findings.map((f) => ({
    code: f.code,
    metrics: f.observations.length,
    sources: f.sources,
    limits: f.limits,
    lenses: Object.keys(f.view ?? {}).length,
  }))
  console.log(JSON.stringify({ results, paid, reads }))
  if (!results || results.length !== 2 || results.some((r) => r.lenses !== 7)) process.exitCode = 1
} finally {
  globalThis.fetch = upstream
}
