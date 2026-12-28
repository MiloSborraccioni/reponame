import test from 'node:test'
import assert from 'node:assert/strict'
import { prioritizedReport, reportGap, researchReport, screenPriority } from '../src/sourcePriority.ts'
import { opportunities } from '../src/opportunities.ts'
import { reviewOpportunity } from '../src/opportunityReview.ts'
import { conflict, reconcile } from '../src/reconciliation.ts'
import type { Report } from '../src/market.ts'
import { auditInstrument } from '../src/portfolioAudit.ts'

const day = '2026-05-18'
const period = {
  currency: 'EUR',
  filed: null,
  revenue: 100,
  operating: 10,
  income: 5,
  equity: 10,
  netDebt: 2,
  assets: 15,
  operatingCash: 8,
  fcf: 6,
}
const base: Report = {
  code: 'MC.PA',
  exchange: 'PA',
  name: 'Esempio',
  isin: 'FR0000121014',
  asOf: day,
  yearly: ['2025-12-31', '2024-12-31'].map((date) => ({ ...period, date })),
  quarterly: [],
  pe: 12,
  margin: null,
  roe: null,
  growth: null,
}
const euler: Report = { ...base, source: 'Eulerpool' }
const row = {
  code: base.code,
  isin: base.isin,
  name: base.name,
  sector: 'Produzione',
  eps: 1,
  price: 12,
  week: 3,
  cap: 1e9,
  date: day,
  yieldPct: null,
}
const both = { market: true, eulerpool: true }

test('confronto del portafoglio: sede, priorità, riscontro parziale e blocco su errore definitivo', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse(day))
  const calls: string[] = []
  const item = { code: base.code, currency: 'EUR', isin: base.isin, name: base.name }
  const signal = new AbortController().signal
  let reply = () => Response.json(euler)
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    assert.deepEqual(Object.keys(body).sort(), ['action', 'code'])
    calls.push(body.action)
    return body.action === 'eulerReport' ? reply() : Response.json(base)
  })
  const good = await auditInstrument(item, signal)
  assert.equal(good.comparison?.comparable, 5)
  assert.match(good.verdict, /^Eulerpool/)
  assert.deepEqual(calls.splice(0), ['eulerReport', 'report'])
  reply = () => Response.json({ ...euler, exchange: undefined })
  const partial = await auditInstrument(item, signal)
  assert.equal(partial.conflict, false)
  assert.match(partial.verdict, /^EODHD/)
  reply = () => Response.json({ ...euler, yearly: [{ ...euler.yearly[0], income: 8 }, euler.yearly[1]] })
  assert.match((await auditInstrument(item, signal)).verdict, /Divergenza/)
  reply = () => Response.json({}, { status: 404 })
  assert.match((await auditInstrument(item, signal)).verdict, /^EODHD/)
  calls.length = 0
  reply = () => Response.json({ ...euler, isin: 'US0378331005' })
  assert.equal((await auditInstrument(item, signal)).conflict, true)
  assert.deepEqual(calls.splice(0), ['eulerReport'])
  reply = () => Response.json({}, { status: 403 })
  assert.equal((await auditInstrument(item, signal)).stop, true)
  assert.deepEqual(calls.splice(0), ['eulerReport'])
  await assert.rejects(auditInstrument({ ...item, currency: 'USD' }, signal))
  await assert.rejects(auditInstrument(item, AbortSignal.abort()))
  assert.equal(calls.length, 0)
})

test('errori temporanei: una sola alternativa; dinieghi e limiti non si aggirano', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse(day))
  const idea = opportunities([row], 'PA', day).ideas[0]
  const signal = new AbortController().signal
  let status = 0
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body))
    calls.push(action)
    if (action === 'eulerReport') return Response.json(euler)
    if (!status) throw new TypeError('Failed to fetch')
    return Response.json({ error: 'Errore' }, { status })
  })
  for (const run of [
    () => researchReport(row.code, idea, false, true, day, signal),
    () => prioritizedReport(row.code, both, signal),
  ]) {
    for (status of [0, 503, 504]) {
      assert.deepEqual((await run()).report, euler)
      assert.deepEqual(calls.splice(0), ['report', 'eulerReport'])
    }
    for (status of [401, 402, 403, 429]) {
      await assert.rejects(run())
      assert.deepEqual(calls.splice(0), ['report'])
    }
  }
})

test('un’identità non verificabile sospende la selezione e attiva la seconda fonte', async (t) => {
  const idea = opportunities([row], 'PA', day).ideas[0]
  let first = base
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) =>
    Response.json(JSON.parse(String(init.body)).action === 'report' ? first : euler),
  )
  for (const patch of [
    { isin: undefined },
    { isin: 'FR0000121015' },
    { exchange: undefined },
    { exchange: 'MI' },
  ]) {
    first = { ...base, ...patch }
    assert.ok(reportGap(first, day))
    assert.equal(reviewOpportunity(idea, first, day).status, 'incomplete')
    const result = await researchReport(row.code, idea, false, true, day, new AbortController().signal)
    assert.deepEqual(result.report, euler)
    assert.ok(conflict(result.report, result.pair, day))
  }
  assert.equal(reviewOpportunity({ ...idea, isin: undefined }, base, day).status, 'incomplete')
  assert.deepEqual(screenPriority([{ ...row, isin: undefined }], 'PA', day, {}).codes, [row.code])
})

test('recupero bidirezionale in Opportunità: ripete il controllo intero senza aggirare risultati negativi o divergenze', async (t) => {
  const idea = opportunities([{ ...row, isin: base.isin }], 'PA', day).ideas[0]
  const partial = { ...base, yearly: [{ ...base.yearly[0], fcf: null }, base.yearly[1]] }
  let eod = partial as Report
  let eu = euler
  let status = 200
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body))
    calls.push(action)
    return action === 'eulerReport' ? Response.json(eu) : Response.json(eod, { status })
  })
  const run = (first = false) =>
    researchReport(row.code, idea, first, true, day, new AbortController().signal)
  const result = await run()
  assert.equal(reviewOpportunity(idea, result.report, day).status, 'qualified')
  assert.equal(conflict(result.report, result.pair, day), undefined)
  assert.deepEqual(calls.splice(0), ['report', 'eulerReport'])
  eod = { ...base, yearly: [{ ...base.yearly[0], income: -1 }, base.yearly[1]] }
  assert.equal(reviewOpportunity(idea, (await run()).report, day).status, 'excluded')
  assert.deepEqual(calls.splice(0), ['report'])
  eu = { ...partial, source: 'Eulerpool' }
  eod = base
  assert.deepEqual((await run(true)).report, base)
  assert.deepEqual(calls.splice(0), ['eulerReport', 'report'])
  eod = { ...base, isin: 'IT0003128367' }
  const mismatch = await run(true)
  assert.match(conflict(mismatch.report, mismatch.pair, day)!, /ISIN/)
  assert.equal(reviewOpportunity(idea, eod, day).status, 'incomplete')
  eu = euler
  status = 502
  assert.deepEqual((await run()).report, euler)
  status = 429
  calls.length = 0
  await assert.rejects(run())
  assert.deepEqual(calls, ['report'])
  eu = { ...partial, source: 'Eulerpool' }
  assert.equal((await run(true)).stop, true)
  status = 422
  const localGap = await run(true)
  assert.equal(localGap.stop, false)
  assert.deepEqual(localGap.report, eu)
})

test('priorità ai buchi del listino, non a P/E elevati, perdite reali o banche', () => {
  const bad = { ...row, eps: null }
  assert.deepEqual(screenPriority([bad, bad], 'PA', day, {}), { empty: true, codes: ['MC.PA'] })
  assert.deepEqual(screenPriority([], 'PA', day, {}), { empty: true, codes: [] })
  for (const sector of ['n.d.', 'Unknown', '—', '']) {
    assert.deepEqual(screenPriority([{ ...row, sector }], 'PA', day, {}).codes, [row.code])
  }
  assert.deepEqual(
    screenPriority(
      [
        { ...row, eps: -1 },
        { ...row, code: 'ABC.PA', price: 50 },
      ],
      'PA',
      day,
      {},
    ),
    { empty: false, codes: [] },
  )
  const gap = screenPriority(
    [row, { ...row, code: 'OR.PA', date: '2024-05-10' }, { ...row, code: 'BK.PA', sector: 'Banking' }],
    'PA',
    day,
    { [row.code]: { ...base, yearly: [] } },
  )
  assert.deepEqual(gap, { empty: false, codes: ['MC.PA', 'OR.PA'] })
  const loss = { ...base, yearly: [{ ...base.yearly[0], income: -5 }, base.yearly[1]] }
  assert.deepEqual(screenPriority([row], 'PA', day, { [row.code]: loss }).codes, [])
  assert.equal(reportGap({ ...loss, pe: null }, day), undefined)
  assert.ok(reportGap(base, '2027-05-18'))
})

test('esercizi e trimestri devono avere un unico periodo omologo e date di deposito plausibili', () => {
  const quarter = { ...period, date: '2026-03-31' }
  const prior = { ...period, date: '2025-03-30' }
  assert.equal(reportGap({ ...base, quarterly: [quarter, prior] }, day), undefined)
  for (const quarterly of [[quarter], [quarter, prior, prior], [{ ...quarter, filed: '2026-06-01' }, prior]])
    assert.ok(reportGap({ ...base, quarterly }, day))
  assert.ok(reportGap({ ...base, yearly: [...base.yearly, base.yearly[1]] }, day))
})

test('bilanci: nessuna doppia richiesta su un dato chiaro e recupero senza mescolare le serie', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse(day))
  let first = base
  let second = euler
  let status = 200
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body))
    calls.push(action)
    if (action === 'eulerReport') return Response.json(second)
    return Response.json(first, { status })
  })
  assert.deepEqual((await prioritizedReport(base.code, both)).report, base)
  assert.deepEqual(calls.splice(0), ['report'])
  first = { ...base, yearly: [{ ...base.yearly[0], fcf: null }, base.yearly[1]] }
  const result = await prioritizedReport(base.code, both)
  assert.deepEqual(calls.splice(0), ['report', 'eulerReport'])
  assert.deepEqual(result.report, second)
  assert.equal(result.pair?.base.yearly[0].fcf, null)
  assert.equal(reconcile(first, second, day).comparable, 4)
  second = { ...euler, pe: null }
  assert.deepEqual((await prioritizedReport(base.code, both)).report, second)
  second = { ...euler, yearly: euler.yearly.slice(1) }
  assert.deepEqual((await prioritizedReport(base.code, both)).report, first)
  second = { ...euler, isin: 'IT0003128367' }
  const clash = await prioritizedReport(base.code, both)
  assert.match(clash.note!, /ISIN discordanti/)
  assert.deepEqual(clash.report, first)
  assert.match(conflict(first, clash.pair, day)!, /ISIN/)
  second = euler
  status = 502
  assert.deepEqual((await prioritizedReport(base.code, both)).report, euler)
  calls.length = 0
  status = 429
  await assert.rejects(prioritizedReport(base.code, both))
  assert.deepEqual(calls.splice(0), ['report'])
  status = 200
  await prioritizedReport(base.code, { ...both, market: false })
  await prioritizedReport(base.code, { ...both, eulerpool: false })
  assert.deepEqual(calls, ['eulerReport', 'report'])
})

test('se Eulerpool non risponde restano visibili i dati parziali; il confronto USA richiede USD', async (t) => {
  const us: Report = {
    ...base,
    exchange: 'US',
    code: 'AAPL.US',
    isin: 'US0378331005',
    yearly: base.yearly.map((p) => ({ ...p, currency: 'USD' })),
  }
  assert.equal(reconcile(us, { ...us, source: 'Eulerpool' }, day).currency, 'USD')
  assert.match(reconcile(us, { ...us, source: 'Eulerpool', yearly: base.yearly }, day).reason!, /USD/)
  const partial = { ...us, yearly: us.yearly.slice(0, 1) }
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) =>
    JSON.parse(String(init.body)).action === 'report'
      ? Response.json(partial)
      : Response.json({ error: 'Piano non abilitato' }, { status: 502 }),
  )
  const result = await prioritizedReport(us.code, both)
  assert.deepEqual(result.report, partial)
  assert.match(result.note!, /Piano non abilitato/)
})
