import assert from 'node:assert/strict'
import test from 'node:test'
import { POST } from '../api/analyst.ts'
import {
  investigate,
  investigateCompany,
  interpretResearch,
  evidenceOf,
  type Target,
} from '../src/investment.ts'
import {
  lenses,
  parseResearch,
  validResearch,
  researchMode,
  type Research,
} from '../src/investmentProtocol.ts'
import type { Report } from '../src/market.ts'

const signal = new AbortController().signal
const services = { market: true, eulerpool: true }
const noop = () => {}
const code = 'PRY.MI'
const isin = 'IT0004176001'
const now = Date.parse('2026-12-30T17:00Z')
function target(): Target {
  const report: Report = {
    code,
    isin,
    exchange: 'MI',
    name: 'Prysmian',
    sector: 'Industria',
    source: 'Eulerpool',
    asOf: '2026-12-28',
    pe: 26,
    growth: null,
    margin: null,
    roe: null,
    quarterly: [],
    yearly: Array.from({ length: 5 }, (_, i) => ({
      currency: 'EUR',
      date: `${2025 - i}-12-31`,
      filed: `${2026 - i}-03-01`,
      revenue: 100 * 1.1 ** (4 - i),
      income: 4,
      operating: 13,
      fcf: 3,
      operatingCash: 8,
      equity: 20,
      netDebt: 3,
      assets: 50,
    })),
  }
  return {
    code,
    isin,
    accounts: { report },
    series: {
      code,
      source: 'EODHD',
      basis: 'adjusted',
      history: Array.from({ length: 100 }, (_, i) => ({
        date: new Date(now - (99 - i) * 86400000).toISOString().slice(0, 10),
        adjusted: 100 + i,
        close: 100 + i,
        volume: 10,
      })).filter((r) => ![0, 6].includes(new Date(r.date).getUTCDay())),
    },
  }
}
const view = Object.fromEntries(Object.keys(lenses).map((k) => [k, 'ipotesi ' + k]))
test('analisi comparabile: persistenza, stress P/E, rischio, verifica e provenienza, senza invio di dati grezzi', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = target()
  item.accounts!.report.warnings = ['nota privata']
  const { finding } = await investigateCompany(item, services, signal)
  const data = evidenceOf(finding)
  assert.match(data.facts, /CAGR 3 anni: 10,00%/)
  assert.match(data.facts, /5\/5/)
  assert.match(data.facts, /P\/E della fonte: 26,00/)
  assert.match(data.facts, /Volatilità annua/)
  assert.match(data.facts, /EODHD.*PRY.MI/)
  assert.match(data.facts, /Ricavi in crescita ma margine in calo/)
  assert.doesNotMatch(data.facts, /nota privata|IT0004176001|volume|adjusted/)
  assert.equal(validResearch({ kind: 'companies', companies: [data] }), true)
})
test('bilanci incoerenti, cambio valuta, banche e serie non rettificate non producono falsi confronti', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = target()
  const r = item.accounts!.report
  r.yearly[2].currency = 'USD'
  item.series!.basis = 'close'
  const run = async () => evidenceOf((await investigateCompany(item, services, signal)).finding).facts
  assert.doesNotMatch(await run(), /CAGR|Esercizi con FCF|Volatilità annua/)
  r.industry = 'Banks'
  assert.doesNotMatch(await run(), /Debito netto|FCF \/|Margine operativo/)
  r.asOf = '2027-01-01'
  assert.doesNotMatch(await run(), /P\/E della fonte|ROE su capitale/)
  r.isin = 'CH0012221716'
  assert.equal((await investigateCompany(item, services, signal)).finding.observations.length, 0)
})
test('un report senza ISIN non annulla quello verificato né gli presta dati', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = target()
  const verified = item.accounts!.report
  const incomplete = { ...verified, source: undefined, isin: '', pe: 91 }
  verified.pe = null
  item.accounts!.pair = { base: incomplete, other: verified }
  const run = async () => (await investigateCompany(item, services, signal)).finding
  const single = evidenceOf(await run()).facts
  assert.match(single, /Eulerpool.*Ricavi CAGR/)
  assert.match(single, /EODHD: bilancio senza ISIN escluso/)
  assert.doesNotMatch(single, /P\/E della fonte/)
  for (const patch of [
    { isin: 'CH0012221716' },
    { isin: 'invalido' },
    { exchange: 'US' },
    { code: 'AAPL.US' },
  ]) {
    item.accounts!.pair.base = { ...incomplete, ...patch }
    assert.equal((await run()).observations.length, 0)
  }
})
test('in assenza di bilanci verifica lo storico del portafoglio; non unisce ISIN discordanti dal Radar', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = target()
  item.series!.isin = 'CH0012221716'
  const run = async () => (await investigateCompany(item, services, signal)).finding
  assert.equal((await run()).observations.length, 0)
  delete item.series!.isin
  delete item.accounts
  const match = { code, isin, currency: 'EUR' }
  let lookup = [match]
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) =>
    JSON.parse(String(init.body)).action === 'lookup'
      ? Response.json(lookup)
      : Response.json({}, { status: 404 }),
  )
  assert.match(evidenceOf(await run()).facts, /Volatilità annua/)
  for (lookup of [
    [],
    [match, match],
    [{ ...match, currency: 'USD' }],
    [{ ...match, isin: 'CH0012221716' }],
  ]) {
    assert.equal((await run()).observations.length, 0)
  }
})
test('consenso e scheda per codice: domanda, rotazioni, fonti, limiti; rifiuta risposte incomplete o scambiate', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const requests: Research[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/analyst')
    const body = JSON.parse(String(init.body))
    assert.equal(body.consent, true)
    assert.equal(body.research.rotation, 'confronto verificato')
    assert.doesNotMatch(String(init.body), /quantità segreta|costo privato/)
    requests.push(body.research)
    return Response.json({ answer: JSON.stringify({ summary: 'Riscontro', companies: { [code]: view } }) })
  })
  const item = { ...target(), quantity: 'quantità segreta', cost: 'costo privato' }
  await investigate([item], services, '', false, signal, noop, noop)
  assert.equal(requests.length, 0)
  let moat = ''
  await investigate(
    [item],
    services,
    '',
    true,
    signal,
    noop,
    (v) => {
      moat = v.findings[0].view?.moat ?? ''
    },
    () => 'confronto verificato',
  )
  assert.equal(requests.length, 1)
  assert.equal(moat, 'ipotesi moat')
  for (const companies of [{}, { 'ALT.MI': view }, { [code]: { ...view, risk: '' } }])
    assert.throws(() => parseResearch(JSON.stringify({ summary: 'Riscontro', companies }), requests[0]))
  assert.equal(researchMode('Quali opportunità e fossati economici?'), 'companies')
  assert.equal(researchMode('Ci sono rotazioni geografiche?'), 'rotation')
})
test('arresto su quota e annullamento: nessuna seconda chiamata né interpretazione automatica', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'quota' }, { status: 429 }),
  )
  await investigate([{ code }, { code: 'AAPL.US' }], services, '', true, signal, noop, (v) =>
    assert.match(v.issue!, /sospeso/),
  )
  await assert.rejects(investigate([{ code }], services, '', true, AbortSignal.abort(), noop, noop), {
    name: 'AbortError',
  })
  assert.equal(calls.mock.callCount(), 1)
})
test('API: protocollo isolato, nessun salvataggio OpenAI, niente campi extra né input sovradimensionato', async (t) => {
  const before = process.env
  t.after(() => {
    process.env = before
  })
  process.env = { ...before, OPENAI_API_KEY: 'fixture' }
  const research = { kind: 'rotation', evidence: 'Paniere 21 sedute' }
  const call = (patch: object) =>
    POST(
      new Request('http://localhost/api/analyst', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Settori?', research, consent: true, ...patch }),
      }),
    )
  assert.equal(validResearch({ ...research, evidence: 't'.repeat(5201) }), false)
  assert.equal(validResearch({ kind: 'companies', companies: [{ code, facts: 'ok', price: 1 }] }), false)
  const calls = t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const b = JSON.parse(String(init.body))
    assert.equal(b.store, false)
    assert.equal(b.text.format.strict, true)
    assert.match(b.instructions, /flussi di capitale/)
    return Response.json({
      model: 'test',
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify({ summary: 'Ipotesi', companies: {} }) }],
        },
      ],
    })
  })
  assert.equal((await call({ consent: false })).status, 400)
  assert.equal((await call({ route: true })).status, 400)
  assert.equal((await call({})).status, 200)
  assert.equal(calls.mock.callCount(), 1)
  await assert.rejects(interpretResearch({ kind: 'rotation', evidence: '' }, '', signal))
})
