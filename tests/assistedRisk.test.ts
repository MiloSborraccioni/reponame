import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { assistedRisk } from '../src/assistedRisk.ts'
import type { Position } from '../src/book.ts'
import { align, risk, simulate } from '../src/riskLabModel.ts'

const both = { market: true, eulerpool: true }
const signal = new AbortController().signal
const progress = () => {}
const eu: Position = {
  name: 'Nome riservato',
  isin: 'CH0012221716',
  symbol: 'ABJ',
  exchange: 'XETRA',
  currency: 'EUR',
  sector: '',
  quantity: 1,
  price: 67891,
  cost: 67891,
  id: 'XETRA:ABJ',
  value: 67891,
  weight: 15,
  ret: 0,
  pl: 0,
}
const us: Position = {
  ...eu,
  id: 'US:AAPL',
  symbol: 'AAPL',
  exchange: 'US',
  isin: 'US0378331005',
  currency: 'USD',
  value: eu.value / 2,
}
const listing = { code: 'AAPL.US', isin: us.isin, currency: us.currency }
const history = Array.from({ length: 70 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10),
  adjusted: 100 + (i % 3),
  close: 100,
})).filter(({ date }) => ![0, 6].includes(new Date(date).getUTCDay()))
const euler = { code: 'ABJ.XETRA', isin: eu.isin, currency: 'EUR', basis: 'adjusted', history }

function mock(t: TestContext, respond: (action: string, code: string) => Response) {
  const requests: unknown[] = []
  t.mock.method(Date, 'now', () => Date.parse('2026-12-28T20:00Z'))
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    requests.push(body)
    return respond(body.action, body.code)
  })
  return requests
}

test('senza fonti: stress sulla posizione maggiore, nessuno storico sintetico o invio', async (t) => {
  const requests = mock(t, () => Response.json(euler))
  const data = await assistedRisk([eu, us], { market: false, eulerpool: false }, signal, progress)
  assert.deepEqual(requests, [])
  assert.equal(data.coverage, 0)
  assert.equal(data.simulation, null)
  assert.equal(data.largest, 2 / 3)
  assert.equal(data.stress, -0.1 * data.largest)
  assert.match(data.summary, /-6,67%/)
  await assert.rejects(assistedRisk(Array(16).fill(eu), both, signal, progress))
  assert.deepEqual(requests, [])
})

test('copertura sul valore passato, non sul dossier; ricampionamento solo delle date compatibili', async (t) => {
  const requests = mock(t, (action, code) => {
    if (action === 'eulerHistory') return Response.json(euler)
    if (code === euler.code) return Response.json(history)
    if (action === 'lookup') return Response.json([listing])
    return Response.json(
      history.map((bar) => ({
        ...bar,
        date: new Date(Date.parse(bar.date) + 98 * 86400000).toISOString().slice(0, 10),
      })),
    )
  })
  const data = await assistedRisk([eu, us], both, signal, progress)
  assert.deepEqual(requests, [
    { action: 'eulerHistory', code: euler.code },
    { action: 'history', code: euler.code },
    { action: 'lookup', query: 'AAPL' },
    { action: 'history', code: listing.code },
  ])
  assert.equal(data.included, 1)
  assert.deepEqual(data.covered, [0])
  assert.equal(data.coverage, 2 / 3)
  assert.match(data.summary, /66,67% del valore, 50,00% delle posizioni/)
  assert.match(data.summary, /Cambi costanti/)
  assert.doesNotMatch(data.summary, /riservato|ABJ|AAPL|XETRA|CH001|US037|67891|Eulerpool|EODHD|€/)
  assert.ok(data.summary.length <= 900)
  const daily = history.slice(1).map((bar, i) => bar.adjusted / history[i].adjusted - 1)
  assert.equal(data.simulation?.sessions, daily.length)
  assert.equal(data.simulation?.fan.at(-1)?.mid, simulate(0, daily).at(-1)![5])
})

test('storico datato: usa la serie alternativa più recente o conserva quella valida in caso di limite', async (t) => {
  let blocked = false
  let gap = false
  const current = Array.from({ length: 85 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 11, 28 - 84 + i)).toISOString().slice(0, 10),
    adjusted: 100 + (i % 3),
    close: 100,
  })).filter(({ date }) => ![0, 6].includes(new Date(date).getUTCDay()))
  mock(t, (action) =>
    action === 'eulerHistory'
      ? Response.json(euler)
      : blocked
        ? Response.json({}, { status: 429 })
        : Response.json(gap ? [...history, { date: '2026-12-28', adjusted: 101, close: 100 }] : current),
  )
  const newer = await assistedRisk([eu], both, signal, progress)
  assert.deepEqual(newer.sources, ['EODHD'])
  assert.equal(newer.simulation?.to, '2026-12-28')
  assert.equal(newer.delayed, false)
  gap = true
  const discontinuous = await assistedRisk([eu], both, signal, progress)
  assert.deepEqual(discontinuous.sources, ['Eulerpool'])
  blocked = true
  const partial = await assistedRisk([eu, us], both, signal, progress)
  assert.equal(partial.stopped, true)
  assert.deepEqual(partial.sources, ['Eulerpool'])
  assert.equal(partial.delayed, true)
})

test('listini misti: pesi in euro e sole date comuni, senza rischio di cambio', async (t) => {
  const other = history.slice(3).map((b) => ({ ...b, adjusted: 200 - b.adjusted }))
  mock(t, (action) =>
    Response.json(action === 'eulerHistory' ? euler : action === 'lookup' ? [listing] : other),
  )
  const data = await assistedRisk([eu, us], both, signal, progress)
  const aligned = align([history, other], [false, true], null, 252)
  const expected = risk(aligned.returns, [eu.value, us.value], 95)
  assert.equal(data.coverage, 1)
  assert.equal(data.simulation?.from, other[0].date)
  assert.equal(data.simulation?.volatility, expected.volatility)
  assert.equal(data.simulation?.es, expected.es)
  assert.deepEqual(data.sources, ['Eulerpool', 'EODHD'])
  assert.doesNotMatch(data.summary, /\bP\d+\b/)
})

test('una posizione: prezzi grezzi esclusi, storico rettificato alternativo dopo verifica', async (t) => {
  const requests = mock(t, (action) =>
    Response.json(action === 'eulerHistory' ? { ...euler, basis: 'close' } : history),
  )
  const raw = await assistedRisk([eu], { market: false, eulerpool: true }, signal, progress)
  assert.equal(raw.simulation, null)
  const result = await assistedRisk([eu], both, signal, progress)
  assert.deepEqual(requests.slice(1), [
    { action: 'eulerHistory', code: euler.code },
    { action: 'history', code: euler.code },
  ])
  assert.equal(result.coverage, 1)
  assert.ok(result.simulation!.volatility > 0)
  assert.deepEqual(result.sources, ['EODHD'])
})

test('storico europeo assente: riparte dalla verifica ISIN sulla fonte alternativa', async (t) => {
  const requests = mock(t, (action) =>
    action === 'eulerHistory'
      ? Response.json({}, { status: 404 })
      : Response.json(action === 'lookup' ? [euler] : history),
  )
  const result = await assistedRisk([eu], both, signal, progress)
  assert.equal(requests.length, 3)
  assert.equal(result.coverage, 1)
  assert.deepEqual(result.sources, ['EODHD'])
})

test('ISIN discordante, listino ambiguo o assente: nessuna sostituzione per ticker', async (t) => {
  const requests = mock(t, (action) =>
    Response.json(
      action === 'eulerHistory' ? { ...euler, isin: us.isin } : [listing, { ...listing, isin: eu.isin }],
    ),
  )
  const result = await assistedRisk([eu, us], both, signal, progress)
  assert.equal(result.simulation, null)
  assert.equal(requests.length, 2)
  await assistedRisk([eu, { ...eu, exchange: 'ETR' }, { ...us, isin: undefined }], both, signal, progress)
  assert.equal(requests.length, 2)
})

test('rifiuto anche sulla seconda fonte: stop immediato, senza interpolare errori', async (t) => {
  let status = 401
  const requests = mock(t, (action) =>
    action === 'eulerHistory'
      ? Response.json({ ...euler, basis: 'close' })
      : Response.json({ error: 'Errore riservato' }, { status }),
  )
  for (status of [401, 402, 403, 429]) {
    const result = await assistedRisk([eu, us], both, signal, progress)
    assert.equal(result.stopped, true)
    assert.equal(result.simulation, null)
    assert.doesNotMatch(result.summary, /riservato/)
  }
  assert.equal(requests.length, 8)
})

test('annullamento prima e durante la verifica interrompe anche il recupero alternativo', async (t) => {
  const controller = new AbortController()
  const requests = mock(t, () => {
    controller.abort()
    return Response.json({ ...euler, basis: 'close' })
  })
  await assert.rejects(assistedRisk([eu], both, AbortSignal.abort(), progress), { name: 'AbortError' })
  await assert.rejects(assistedRisk([eu, us], both, controller.signal, progress), { name: 'AbortError' })
  assert.equal(requests.length, 1)
})
