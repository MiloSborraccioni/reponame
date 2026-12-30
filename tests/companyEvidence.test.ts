import assert from 'node:assert/strict'
import test from 'node:test'
import { evidenceOf, investigateCompany, type Target } from '../src/investment.ts'
import { validResearch } from '../src/investmentProtocol.ts'
import type { Period, Report } from '../src/market.ts'
import type { HistorySeries } from '../src/researchHistory.ts'

const now = Date.parse('2026-12-30T18:00Z')
const code = 'PRY.MI'
const isin = 'IT0004176001'
const unit = 1_000_000
const run = async (item: Target) =>
  (await investigateCompany(item, { eulerpool: false, market: false }, new AbortController().signal)).finding

function fixture() {
  const period = (date: string, i: number): Period => ({
    date,
    currency: 'EUR',
    filed: null,
    revenue: 100 * unit,
    income: (10 - i) * unit,
    operating: 15 * unit,
    operatingCash: 12 * unit,
    fcf: (8 - i) * unit,
    assets: 100 * unit,
    equity: 25 * unit,
    netDebt: 16 * unit,
  })
  const report: Report = {
    code,
    isin,
    exchange: 'MI',
    name: 'Industriale',
    sector: 'Industria',
    asOf: '2026-12-28',
    pe: 18,
    margin: null,
    growth: null,
    roe: null,
    yearly: Array.from({ length: 5 }, (_, i) => period(`${2025 - i}-12-31`, i)),
    quarterly: Array.from({ length: 8 }, (_, i) =>
      period(new Date(Date.UTC(2026, 9 - 3 * i, 0)).toISOString().slice(0, 10), i),
    ),
    warnings: ['avviso riservato'],
  }
  const history = Array.from({ length: 365 }, (_, i) => new Date(now - i * 86400000))
    .filter((d) => ![0, 6].includes(d.getUTCDay()))
    .slice(0, 253)
    .reverse()
    .map((d, i) => ({
      date: d.toISOString().slice(0, 10),
      adjusted: i === 252 ? 80 : 100,
      close: 956712,
      volume: 10928374,
    }))
  const series: HistorySeries = { code, isin, source: 'EODHD', basis: 'adjusted', history, note: 'riservata' }
  return { code, isin, accounts: { report, note: 'nota privata' }, series, quantity: 739214 }
}

test('evidenze datate e derivate, senza nuove richieste, importi o dati di posizione', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('richiesta inattesa'))
  const finding = await run(fixture())
  assert.equal(fetch.mock.callCount(), 0)
  const { facts } = evidenceOf(finding)
  assert.match(facts, /Esercizio 2025-12-31: ROA su attivo medio 10,00%/)
  assert.match(facts, /cassa operativa\/utile 120,00%/)
  assert.match(facts, /debito netto\/FCF 2,00×/)
  assert.match(facts, /utili positivi 5\/5; σ margine netto 1,41 pp; σ FCF\/ricavi 1,41 pp/)
  assert.match(facts, /FCF cumulato\/utili cumulati 75,00%/)
  assert.match(facts, /Trimestre 2026-09-30 vs 2025-09-30/)
  assert.match(facts, /Trimestre 2026-06-30: ricavi a\/a 0,00%; utile a\/a 80,00%/)
  assert.match(facts, /Esercizio 2024-12-31: ricavi a\/a 0,00%; utile a\/a 12,50%/)
  assert.match(facts, /2026-12-29 → 2026-12-30 -20,00%/)
  assert.match(facts, /rendimento medio nel 5% peggiore -1,59%/)
  assert.match(facts, /non recuperato/)
  assert.match(facts, /dalla media di 200 chiusure -19,92%/)
  assert.doesNotMatch(facts, /privat|riservat|IT0004176001|739214|956712|10928374|100000000|100\.000\.000/)
  assert.equal(finding.details?.filter((d) => d.label.startsWith('Trimestre')).length, 4)
  assert.equal(finding.details?.filter((d) => d.label.startsWith('Esercizio')).length, 5)
  assert.doesNotMatch(JSON.stringify(finding.observations), /ROA|σ|media di|Trimestre 2026/)
  assert.equal(validResearch({ kind: 'companies', companies: [evidenceOf(finding)] }), true)
})

test('il limite conserva avvertenze, fonti e metriche chiave senza spezzare un dettaglio', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = fixture()
  item.series.history.pop()
  const f = await run(item)
  f.details!.unshift({ label: 'Fuori misura', value: 'x'.repeat(3000) })
  const data = evidenceOf(f)
  assert.ok(data.facts.length <= 3000)
  assert.doesNotMatch(data.facts, /Fuori misura/)
  for (const part of [
    ...f.limits,
    ...f.sources,
    ...f.tests,
    ...f.observations.map((d) => `${d.label}: ${d.value}`),
  ])
    assert.ok(data.facts.includes(part), part)
  assert.match(data.facts, /Storico non aggiornato/)
  assert.match(data.facts, /Persistenza/)
  assert.ok(validResearch({ kind: 'companies', companies: [data] }))
})

test('dati incompleti non producono zeri, medie o confronti inventati; lo zero reale resta leggibile', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = fixture()
  const [a, b] = item.accounts.report.yearly
  a.fcf = 0
  a.operatingCash = null
  b.assets = Infinity
  b.income = null
  b.fcf = null
  const facts = evidenceOf(await run(item)).facts
  assert.match(facts, /FCF \/ ricavi: 0,00%/)
  assert.doesNotMatch(
    facts,
    /ROA|σ |utili positivi|debito netto\/FCF|FCF cumulato|cassa operativa|NaN|Infinity/,
  )
  a.operatingCash = 0
  assert.match(evidenceOf(await run(item)).facts, /Utile positivo ma cassa operativa non positiva/)
  a.income = -unit
  assert.match(evidenceOf(await run(item)).facts, /margine netto -1,00%/)
  assert.doesNotMatch(evidenceOf(await run(item)).facts, /cassa operativa\/utile|FCF \/ utile/)
})

test('i comparti specialistici distinguono i limiti e non ricevono test industriali', async (t) => {
  t.mock.method(Date, 'now', () => now)
  for (const [industry, missing] of [
    ['Banks', 'CET1'],
    ['Insurance', 'Solvency II'],
    ['Real Estate', 'LTV, occupazione'],
    ['Financial Services', 'Requisiti patrimoniali'],
  ]) {
    const item = fixture()
    item.accounts.report.industry = industry
    const facts = evidenceOf(await run(item)).facts
    assert.ok(facts.includes(missing))
    assert.match(facts, /Δ patrimonio\/attivo a\/a 0,00 pp/)
    assert.doesNotMatch(facts, /FCF|margine operativo|debito netto\/patrimonio|cassa operativa/i)
    if (industry === 'Real Estate') assert.match(facts, /debito netto\/attivo \(non LTV\) 16,00%/)
  }
})

test('si ferma al primo buco o omologo ambiguo e non scambia i semestri per trimestri', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = fixture()
  const r = item.accounts.report
  r.yearly[2].currency = 'USD'
  r.quarterly[5].filed = '2027-01-01'
  const first = await run(item)
  assert.doesNotMatch(JSON.stringify(first.details), /Esercizio 2023|Persistenza|Trimestre 2026-06|CAGR/)
  assert.match(JSON.stringify(first.details), /Trimestre 2026-09/)
  r.quarterly.push({ ...r.quarterly[4] })
  assert.doesNotMatch(evidenceOf(await run(item)).facts, /Trimestre 2026|trim\. a\/a/)
  r.quarterly = r.quarterly.slice(0, 8).filter((_, i) => i % 2 === 0)
  assert.doesNotMatch(evidenceOf(await run(item)).facts, /Trimestre 2026|trim\. a\/a/)
})

test('conflitti storici o ISIN discordanti non lasciano trapelare dettagli già calcolati', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = fixture()
  const base = item.accounts.report
  for (const frequency of ['yearly', 'quarterly'] as const) {
    const other = structuredClone(base)
    other.source = 'Eulerpool'
    other[frequency][2].income = -unit
    const finding = await run({ ...item, accounts: { report: base, pair: { base, other } } })
    assert.match(evidenceOf(finding).facts, /Bilanci discordanti/)
    assert.doesNotMatch(evidenceOf(finding).facts, /ROA|ROE|Persistenza|margine|CAGR|Trimestre/)
  }
  item.series.history[1].adjusted = Infinity
  assert.doesNotMatch(evidenceOf(await run(item)).facts, /Rischio storico|Volatilità|Scarto al/)
  item.series.isin = 'CH0012221716'
  const rejected = await run(item)
  assert.equal(rejected.observations.length, 0)
  assert.equal(rejected.details, undefined)
  assert.equal(evidenceOf(rejected).facts, 'Sede o ISIN non confermati. Analisi sospesa.')
})

test('i dettagli non rendono idonea una scheda senza indicatori verificabili', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const item = fixture()
  const report = item.accounts.report
  report.pe = null
  report.quarterly = []
  report.yearly = [{ ...report.yearly[0], operating: null, fcf: null, netDebt: null }]
  item.series.basis = 'close'
  const finding = await run(item)
  assert.equal(finding.observations.length, 0)
  assert.equal(finding.details, undefined)
  assert.match(evidenceOf(finding).facts, /Dati insufficienti/)
  assert.doesNotMatch(evidenceOf(finding).facts, /margine netto|cassa operativa|Rischio storico/)
})
