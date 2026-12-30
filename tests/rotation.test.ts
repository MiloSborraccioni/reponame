import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import {
  reversal,
  rotationCalendar,
  rotationEvidence,
  rotationReport,
  rotationReturns,
  rotationSectors,
  rotationSymbols,
  type Observation,
} from '../src/rotation.ts'
import { RotationSession, rotationExample } from '../src/rotationData.ts'

const now = Date.parse('2026-12-30T17:00:00Z')
const dates = rotationCalendar(now)
const bars = dates.map((date, offset) => ({
  date,
  adjusted: offset === 0 ? 110 : offset === 5 ? 105 : offset === 42 ? 125 : offset === 63 ? 80 : 100,
  close: 987654.3,
  name: 'testo non fidato',
}))
const neutral = { 5: 0, 21: 0, 63: 0, prior: 0 }
const full = () => new Map<string, Observation>(rotationSymbols.map((ticker) => [ticker, neutral]))
const signal = () => new AbortController().signal
const noop = () => {}

test('panieri distinti: 3 titoli per area e settore, solo simboli US', () => {
  assert.equal(rotationSectors.length, 6)
  assert.equal(new Set(rotationSymbols).size, 36)
  for (const { eu, us } of rotationSectors) {
    assert.equal(Object.keys(eu).length, 3)
    assert.equal(Object.keys(us).length, 3)
  }
  for (const ticker of rotationSymbols) assert.match(ticker, /^[A-Z]+$/)
})

test('64 sedute USA, festività e chiusure anticipate; 21 precedenti senza sovrapposizione', () => {
  assert.equal(dates.length, 64)
  assert.deepEqual(dates.slice(0, 3), ['2026-12-29', '2026-12-28', '2026-12-24'])
  assert.equal(dates[21], '2026-11-27')
  assert.equal(dates[22], '2026-11-25')
  assert.equal(rotationCalendar(Date.parse('2026-11-27T18:10Z'))[0], '2026-11-27')
  const result = rotationReturns([...bars.toReversed(), { date: '2026-12-30', adjusted: 900 }], dates)
  assert.ok(typeof result === 'object')
  assert.ok(Math.abs(result[5] - 100 * (110 / 105 - 1)) < 1e-8)
  assert.ok(Math.abs(result[21] - 10) < 1e-8)
  assert.ok(Math.abs(result.prior + 20) < 1e-8)
  assert.equal(result[63], 37.5)
})

test('nessun riempimento o ripiego sul close: ritardi, lacune, duplicati e salti', () => {
  assert.equal(rotationReturns(bars.slice(1), dates), 'in ritardo')
  assert.equal(
    rotationReturns(
      bars.filter((_, i) => i !== 14),
      dates,
    ),
    'incompleto',
  )
  assert.equal(rotationReturns([...bars, bars[0]], dates), 'anomalo')
  for (const adjusted of [0, NaN, Infinity, -1, 0.1, 1e6]) {
    assert.equal(rotationReturns([{ ...bars[0], adjusted }, ...bars.slice(1)], dates), 'anomalo')
  }
})

test('pesi iniziali uguali, inversione del divario e forza relativa contro la propria area', () => {
  const data = full()
  data.set('SAP', { ...neutral, 21: 18, prior: -18 })
  data.set('MSI', { ...neutral, 21: -9, prior: 9 })
  const { regional, rows } = rotationReport(dates, data)
  assert.ok(regional)
  assert.equal(rows[0].eu[21], 6)
  assert.equal(rows[0].us[21], -3)
  assert.equal(rows[0].gap[21], 9)
  assert.equal(regional.gap[21], 1.5)
  assert.equal(reversal(regional.gap), 1)
  assert.equal(rows[0].relative?.eu[21], 5)
  assert.equal(rows[0].relative?.us[21], -2.5)
  assert.equal(reversal(rows[0].relative!.us), -1)
  assert.equal(reversal({ ...neutral, 21: 0.99, prior: -3 }), 0)
  assert.equal(reversal({ ...neutral, 21: -1, prior: 1 }), -1)
})

test('una lacuna esclude entrambe le aree; sotto quattro coppie niente medie o IA', () => {
  const data = full()
  data.set('SAP', 'in ritardo')
  data.set('MSI', { ...neutral, 21: 42 })
  data.delete('LLY')
  const partial = rotationReport(dates, data)
  assert.equal(partial.rows.length, 4)
  assert.equal(partial.regional?.us[21], 0)
  assert.deepEqual(partial.missing, ['SAP', 'LLY'])
  const evidence = rotationEvidence(partial, now)!
  assert.match(evidence, /4\/6/)
  assert.doesNotMatch(evidence, /MSI|SAP|LLY/)
  data.set('SHEL', 'incompleto')
  const thin = rotationReport(dates, data)
  assert.equal(thin.regional, null)
  assert.ok(thin.rows.every((row) => !row.relative))
  assert.equal(rotationEvidence(thin, now), null)
})

test('il vantaggio della media può dipendere da una sola società', () => {
  const data = full()
  data.set('SAP', { ...neutral, 21: 17 })
  data.set('NOK', { ...neutral, 21: -1 })
  data.set('ERIC', { ...neutral, 21: -1 })
  const report = rotationReport(dates, data)
  const [technology] = report.rows
  assert.equal(technology.gap[21], 5)
  assert.equal(technology.breadth.eu[21], 1)
  assert.equal(technology.breadth.us[21], 0)
  assert.match(rotationEvidence(report, now)!, /Europa 1\/3, USA 0\/3/)
})

test('evidenza breve, solo numeri derivati e testo fisso, mai dati demo o scaduti', () => {
  const data = full()
  data.set('SAP', rotationReturns(bars, dates))
  data.set('nome privato', neutral)
  const report = rotationReport(dates, data)
  const evidence = rotationEvidence(report, now)!
  assert.ok(evidence.length < 5200)
  assert.match(evidence, /SAP,NOK,ERIC vs ORCL,CSCO,MSI/)
  assert.match(evidence, /2026-11-27/)
  assert.match(evidence, /cambio incluso/)
  assert.match(evidence, /flussi di capitale/)
  assert.doesNotMatch(evidence, /testo non fidato|987654|nome privato/)
  assert.equal(rotationEvidence(report, Date.parse('2026-12-30T21:01Z')), null)
  assert.equal(rotationEvidence(rotationExample(), Date.parse('2025-12-31T22:00Z')), null)
})

// Space mock requests out in virtual time so the real shared pacer never has to wait.
let time = now
function feed(t: TestContext, reply: (code: string) => Response) {
  const codes: string[] = []
  t.mock.method(Date, 'now', () => time)
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    assert.equal(path, '/api/market')
    const request = JSON.parse(String(init.body))
    assert.deepEqual(request, { action: 'history', code: request.code })
    codes.push(request.code)
    time += 61000
    return reply(request.code)
  })
  return codes
}

test('riuso in memoria fino alla successiva chiusura; si riprova solo la serie assente', async (t) => {
  const session = new RotationSession()
  let gap = true
  const codes = feed(t, (code) => Response.json(code === 'SAP.US' && gap ? bars.slice(1) : bars))
  const progress: number[] = []
  const first = await session.load(signal(), ({ done }) => progress.push(done))
  assert.equal(first.report?.rows.length, 5)
  assert.deepEqual(
    codes,
    rotationSymbols.map((ticker) => `${ticker}.US`),
  )
  assert.equal(progress.at(-1), 35)
  gap = false
  const second = await session.load(signal(), noop)
  assert.equal(second.report?.rows.length, 6)
  assert.equal(first.report?.observations.get('SAP'), 'in ritardo')
  assert.equal(codes.at(-1), 'SAP.US')
  await session.load(signal(), noop)
  assert.equal(codes.length, 37)
  assert.equal(session.current(Date.parse('2026-12-30T21:01Z')), undefined)
})

test('uno stop di accesso o quota, anche HTML, blocca subito tutte le letture successive', async (t) => {
  const codes = feed(t, () => new Response('no', { status }))
  let status: number
  for (status of [401, 402, 403, 429]) {
    const result = await new RotationSession().load(signal(), noop)
    assert.match(result.stopped, new RegExp(String(status)))
    assert.equal(result.report?.regional, null)
  }
  assert.deepEqual(codes, Array(4).fill('SAP.US'))
})

test('annullamento in corso: niente nuova chiamata e nessun risultato tardivo conservato', async (t) => {
  const session = new RotationSession()
  const controller = new AbortController()
  const codes = feed(t, (code) => {
    if (code === 'NOK.US') controller.abort()
    return Response.json(bars)
  })
  await assert.rejects(session.load(controller.signal, noop), { name: 'AbortError' })
  assert.deepEqual(codes, ['SAP.US', 'NOK.US'])
  assert.equal(session.current()?.observations.size, 1)
})

test('due viste della stessa sessione non raddoppiano le richieste', async (t) => {
  const session = new RotationSession()
  const codes = feed(t, () => Response.json({}, { status: 429 }))
  const first = session.load(signal(), noop)
  const second = await session.load(signal(), noop)
  assert.match(second.stopped, /già in corso/)
  await first
  assert.deepEqual(codes, ['SAP.US'])
})
