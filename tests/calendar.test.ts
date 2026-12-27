import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { POST } from '../api/calendar.ts'
import { calendar, calendarConfigured } from '../server/calendar.ts'

const sample = {
  CalendarId: '123',
  Date: '2026-03-29T08:00:00',
  DateSpan: '0',
  OCountry: 'Euro Area',
  Country: 'Zona euro',
  Event: 'Inflazione annua',
  Importance: 3,
  Actual: '2.1%',
  Forecast: '1.9%',
  TEForecast: '2.2%',
  Previous: '1.8%',
  Revised: '1.7%',
  LastUpdate: '2026-03-29T08:00:05.12',
  Source: 'Eurostat',
  SourceURL: 'https://example.invalid',
}
const key = 'calendar:fixture'
function setup(t: TestContext, now = '2026-03-29T10:00:00Z') {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) })
  const env = process.env
  process.env = { ...env, TRADING_ECONOMICS_API_KEY: key }
  delete process.env.CURSOR_APP_ID
  delete process.env.VERCEL
  t.after(() => {
    process.env = env
  })
}

function request(body: unknown, site = 'same-origin') {
  return POST(
    new Request('http://localhost/api/calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'sec-fetch-site': site },
      body: JSON.stringify(body),
    }),
  )
}

test('calendario privato: convalida del solo paese prima di consumare la quota', async (t) => {
  setup(t)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([]))
  const valid = { country: 'IT' }
  assert.equal((await request(valid, 'cross-site')).status, 403)
  for (const body of [
    null,
    {},
    { country: ['IT'] },
    { country: 'EA,US' },
    { country: 'toString' },
    { ...valid, date: '2026-01-01' },
    { country: 'X'.repeat(200) },
  ]) {
    assert.equal((await request(body)).status, 400)
  }
  process.env.TRADING_ECONOMICS_API_KEY = '  '
  assert.equal(calendarConfigured(), false)
  assert.equal((await request(valid)).status, 503)
  process.env.CURSOR_APP_ID = 'test'
  assert.equal((await request(valid)).status, 401)
  assert.equal(fetch.mock.callCount(), 0)
})

test('una sola richiesta in italiano; separa consenso, stima TE e precedente prima/dopo la revisione', async (t) => {
  setup(t, '2026-03-29T22:15:00Z') // 30 marzo a Roma
  assert.equal(calendarConfigured(), true)
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(
      url.href,
      'https://api.tradingeconomics.com/calendar/country/euro%20area/2026-03-28/2026-04-05?f=json&lang=it',
    )
    assert.equal(init.method, 'GET')
    assert.equal(new Headers(init.headers).get('Authorization'), key)
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    assert.ok(init.signal)
    return Response.json([sample])
  })
  const result = await request({ country: 'EA' })
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('cache-control'), 'private, no-store')
  const data = await result.json()
  assert.doesNotMatch(JSON.stringify(data), /calendar:fixture|example.invalid/)
  assert.equal(data.from, '2026-03-29')
  assert.equal(data.to, '2026-04-05')
  assert.deepEqual(data.events, [
    {
      id: '123',
      name: sample.Event,
      day: '2026-03-29',
      time: Date.parse(sample.Date + 'Z'),
      updated: Date.parse(sample.LastUpdate + 'Z'),
      source: 'Eurostat',
      reference: null,
      estimated: false,
      importance: 3,
      actual: '2.1%',
      consensus: '1.9%',
      projection: '2.2%',
      previous: '1.8%',
      original: '1.7%',
      surprise: { value: 0.2, unit: 'pp' },
    },
  ])
  assert.equal((await request({ country: 'US' })).status, 429)
  assert.equal(fetch.mock.callCount(), 1)
})

test('ora legale a Roma: filtra gli estremi UTC, ordina e conserva la versione più recente', async (t) => {
  setup(t)
  const start = { ...sample, CalendarId: '12', Date: '2026-03-27T23:00:00', DateSpan: '1' }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json([
      { ...sample, CalendarId: '13', Date: '2026-04-04T21:59:59Z' },
      { ...sample, CalendarId: '14', Date: '2026-04-04T22:00:00' },
      { ...sample, CalendarId: '15', Date: '2026-03-27T22:59:59' },
      { ...sample, OCountry: 'European Union' },
      { ...sample, Date: '2026-03-29T26:00:00' },
      { ...start, LastUpdate: '2026-03-28T12:00:00', Actual: '1%' },
      start,
    ]),
  )
  const { events, discarded } = await calendar('EA')
  assert.equal(discarded, 3)
  assert.deepEqual(
    events.map((e) => [e.id, e.day, e.estimated, e.actual]),
    [
      ['12', '2026-03-28', true, '2.1%'],
      ['13', '2026-04-04', false, '2.1%'],
    ],
  )
})

test('scarti prudenti: niente sostituzione del consenso, zeri validi, scale omogenee', async (t) => {
  setup(t)
  const values = [
    ['1%', ''],
    ['', '0'],
    ['0', '0'],
    ['3K', '4K'],
    ['1M', '5K'],
    ['1,3%', '1%'],
    ['1–2', '3'],
  ]
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json(
      values.map(([Actual, Forecast], i) => ({
        ...sample,
        CalendarId: String(i),
        DateSpan: null,
        Revised: '',
        Actual,
        Forecast,
      })),
    ),
  )
  const { events } = await calendar('EA')
  assert.deepEqual(
    events.map((e) => e.surprise),
    [null, null, { value: 0, unit: '' }, { value: -1, unit: 'K' }, null, null, null],
  )
  assert.equal(events[0].estimated, null)
  assert.equal(events[0].consensus, null)
  assert.equal(events[0].original, null)
  assert.equal(events[1].actual, null)
})

test('UE e USA distinti, limite di righe visibile e risposta vuota valida', async (t) => {
  setup(t)
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL) => {
    if (url.pathname.includes('/united%20states/')) return Response.json([])
    assert.match(url.pathname, /\/european%20union\//)
    return Response.json(
      Array.from({ length: 1000 }, (_, i) => ({
        ...sample,
        CalendarId: String(i),
        OCountry: 'European Union',
      })),
    )
  })
  assert.equal((await calendar('EU')).atLimit, true)
  assert.deepEqual((await calendar('US')).events, [])
  assert.equal(fetch.mock.callCount(), 2)
})

test('licenza, limiti e risposte anomale: nessun dettaglio privato o tentativo automatico', async (t) => {
  setup(t, '2026-04-01T12:00:00Z')
  const cases = [
    [401, 503],
    [403, 503],
    [409, 429],
    [429, 429],
    [500, 502],
    [302, 502],
    [200, 502],
    [0, 502],
  ]
  let status = 0
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (!status) throw new Error(key)
    return Response.json({ error: key }, { status })
  })
  for (const [remote, local] of cases) {
    status = remote
    const result = await request({ country: 'IT' })
    assert.equal(result.status, local)
    assert.doesNotMatch(await result.text(), /calendar:fixture/)
    t.mock.timers.tick(200)
  }
  assert.equal(fetch.mock.callCount(), cases.length)
})
