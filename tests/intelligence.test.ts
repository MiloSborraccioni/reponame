import test from 'node:test'
import assert from 'node:assert/strict'
import type { Identity } from '../cursor/identity.ts'
import { advance, runnerOwner, personOwner, alerts, supported } from '../server/intelligence.ts'
import { changes, type Reading } from '../src/intelligenceData.ts'
import { POST } from '../api/intelligence.ts'

test('only private production personal keys map to their own subject', () => {
  const key = {
    verified: true,
    kind: 'key',
    ownerUserId: 22,
    stage: 'production',
    appVisibility: 'private',
    simulated: false,
  }
  assert.equal(runnerOwner(key as Identity), 'user:22')
  const person = {
    verified: true,
    kind: 'person',
    userId: 37,
    sub: 'opaque',
    appVisibility: 'private',
    stage: 'production',
    simulated: false,
  } as const
  assert.equal(personOwner(person as Identity), 'user:37')
  assert.equal(personOwner({ ...person, userId: 0 } as Identity), null)
  assert.equal(personOwner({ ...person, simulated: true } as Identity), 'opaque')
  for (const patch of [
    { verified: false },
    { stage: 'preview' },
    { simulated: true },
    { kind: 'person' },
    { ownerUserId: 0 },
    { ownerUserId: undefined, ownerTeamId: 22 },
    { appVisibility: 'public' },
    { appVisibility: 'team' },
  ])
    assert.equal(runnerOwner({ ...key, ...patch } as Identity), null)
  for (const codes of [[], ['ABC.US', 'ABC.US'], ['X'], ['A.US', 'B.US', 'C.US', 'D.US']])
    assert.equal(supported(codes), false)
})

test('price alerts require two fresh minute checks in one regular session', () => {
  const at = Date.parse('2026-05-11T15:00Z')
  const code = 'ABC.US'
  const quote = {
    code,
    source: 'Cboe 1m' as const,
    session: 'open' as const,
    price: 105,
    previous: null,
    timestamp: at - 60000,
  }
  const item = { code, quote, earnings: null, news: null }
  const prior = {
    at: at - 1800000,
    readings: [{ ...item, quote: { ...quote, timestamp: at - 1860000, price: 100 } }],
  }
  const latest = { at, readings: [item] }
  assert.deepEqual(alerts(latest), [])
  assert.deepEqual(alerts(latest, prior), ['2026-05-11:ABC.US:up'])
  for (const override of [
    { timestamp: at - 900001 },
    { session: 'extended-hours' as const },
    { source: undefined },
    { timestamp: at },
  ])
    assert.deepEqual(alerts({ at, readings: [{ ...item, quote: { ...quote, ...override } }] }, prior), [])
  const close = Date.parse('2026-05-11T20:00Z')
  assert.deepEqual(
    alerts({ at: close, readings: [{ ...item, quote: { ...quote, timestamp: close - 60000 } }] }, prior),
    [],
  )
})

test('checkpoints deduplicate moves and earnings per exchange day, missing data is not a delta', () => {
  const at = Date.parse('2026-05-11T22:30Z')
  const code = 'ABC.US'
  const quote = { code, price: 105, previous: 100, timestamp: at }
  const earnings = {
    reportDate: '2026-05-11',
    actual: null,
    estimate: 2,
    periodEnd: null,
    session: null,
    currency: 'USD',
    surprisePct: null,
    upcoming: true,
  }
  const item: Reading = {
    code,
    quote,
    news: null,
    earnings: { fetchedAt: at, expiresAt: at + 900000, items: [earnings] },
  }
  const edition = { at, readings: [item] }
  const first = advance({ codes: [code] }, {}, edition)
  assert.equal(first.push, true)
  assert.equal(advance(first.next, first.notified, edition).push, false)
  assert.deepEqual(alerts({ ...edition, at: at + 86400000 }), [])
  assert.deepEqual(changes(item, item), { delta: null, headlines: null, results: 0 })
  const update = { ...item, earnings: { ...item.earnings!, items: [{ ...earnings, actual: 1.9 }] } }
  assert.equal(changes(update, item).results, 1)
  assert.equal(advance(first.next, first.notified, { at, readings: [update] }).push, true)
})

test('opt-in, database lease and erasure; no provider calls from status or on behalf of another owner', async (t) => {
  const env = { ...process.env }
  t.after(() => {
    process.env = env
  })
  delete process.env.DATABASE_URL
  process.env.EODHD_API_TOKEN = 'fixture'
  const at = Date.parse('2026-05-11T15:00Z')
  t.mock.method(Date, 'now', () => at)
  const mock = t.mock.method(globalThis, 'fetch', async (url: string | URL) => {
    if (url instanceof URL && url.pathname === '/history')
      return Response.json([{ s: 'XYZ', i: '1m', t: at - 60000, v: 20, c: 101 }])
    if (typeof url !== 'string') throw Error()
    return Response.json(url.includes('news') ? [] : { earnings: [] })
  })
  const call = (action: string, extra = {}, site = 'same-origin') =>
    POST(
      new Request('http://localhost/api/intelligence', {
        method: 'POST',
        headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      }),
    )
  const codes = ['XYZ.US']
  assert.equal((await call('enable', { codes }, 'cross-site')).status, 403)
  assert.equal((await call('run')).status, 403)
  assert.equal((await call('enable', { codes, owner: 'other' })).status, 400)
  assert.equal((await call('refresh')).status, 429)
  assert.deepEqual(await (await call('enable', { codes })).json(), { codes })
  assert.deepEqual(await (await call('status')).json(), { codes })
  assert.equal(mock.mock.callCount(), 0)
  const pair = await Promise.all([call('refresh'), call('refresh')])
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 429])
  assert.equal(mock.mock.callCount(), 3)
  assert.equal((await pair.find((r) => r.ok)!.json()).latest.readings[0].quote.price, 101)
  assert.equal((await call('enable', { codes })).status, 200)
  assert.equal((await call('refresh')).status, 429)
  assert.equal((await call('disable')).status, 200)
  assert.deepEqual(await (await call('status')).json(), { codes: [] })
})
