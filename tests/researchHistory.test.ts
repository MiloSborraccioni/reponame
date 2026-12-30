import test from 'node:test'
import assert from 'node:assert/strict'
import { researchHistory } from '../src/researchHistory.ts'
import { trace } from '../src/priceHistory.ts'
import { priceNote } from '../src/marketNotes.ts'
import { parseHistory } from '../server/eod.ts'

const code = 'ABJ.XETRA'
const isin = 'CH0012221716'
const services = { market: true, eulerpool: true }
const signal = new AbortController().signal
const history = ['2026-12-22', '2026-12-23', '2026-12-28'].map((date, i) => ({
  date,
  close: 100 + i,
  volume: 1000,
}))
const raw = { code, isin, currency: 'EUR', basis: 'close', history }

test('storico grezzo del listino intatto anche senza risposta EODHD, nessuna chiusura a seduta aperta', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-28T12:00Z'))
  const calls: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const q = JSON.parse(String(init.body))
    calls.push(q)
    return q.action === 'eulerHistory' ? Response.json(raw) : Response.json({}, { status: 422 })
  })
  const result = await researchHistory(code, services, signal, isin)
  assert.deepEqual(calls, [
    { action: 'eulerHistory', code },
    { action: 'history', code },
  ])
  assert.equal(result.source, 'Eulerpool')
  assert.equal(result.isin, isin)
  assert.equal(result.basis, 'close')
  assert.deepEqual(result.history, history.slice(0, 2))
  assert.deepEqual(trace(result.history, undefined, 12), [])
  const points = trace(result.history, undefined, 12, result.basis)
  assert.equal(points[1].level, 101)
  assert.match(priceNote(code, points, 1).limit!, /non sono rettificati/)
})

test('si sceglie una sola serie, controllando rettifiche, sede, valuta, ISIN e autorizzazione', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-28T20:00Z'))
  let response: unknown = raw,
    status = 200
  const adjusted = history.map((b) => ({ ...b, adjusted: b.close / 2 }))
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body))
    calls.push(action)
    return action === 'eulerHistory' ? Response.json(response, { status }) : Response.json(adjusted)
  })
  const result = await researchHistory(code, services, signal, isin)
  assert.deepEqual(result.history, adjusted)
  assert.equal(result.source, 'EODHD')
  calls.length = 0
  for (const patch of [{ isin: 'CH0038863350' }, { currency: 'CHF' }, { code: 'ABBN.SW' }]) {
    response = { ...raw, ...patch }
    await assert.rejects(researchHistory(code, services, signal, isin), /ISIN/)
  }
  for (status of [401, 402, 403, 429]) await assert.rejects(researchHistory(code, services, signal, isin))
  assert.equal(calls.length, 7)
  assert.ok(calls.every((a) => a === 'eulerHistory'))
  await assert.rejects(researchHistory(code, services, AbortSignal.abort(), isin))
  assert.equal(calls.length, 7)
})

test('storico EODHD: esclude proiezioni, date ambigue, valuta e sede errate', () => {
  const a = { date: '2026-12-21', adjusted_close: 14, close: 16, volume: 0 }
  for (const invalid of [
    { isForecast: true },
    { final: false },
    { currency: 'CHF' },
    { code: 'ABBN.SW' },
    { isin: 'CH0038863350' },
  ]) {
    assert.deepEqual(parseHistory([{ ...a, ...invalid }], a.date, a.date, code), [])
  }
  assert.deepEqual(parseHistory([a, { ...a, close: 18 }, a], a.date, a.date, code), [])
})
