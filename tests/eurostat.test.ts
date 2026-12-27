import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GET } from '../api/eurostat.ts'
import { parseEurostat } from '../server/eurostat.ts'

const now = Date.parse('2026-12-28T12:00Z')
const filters = {
  namq_10_gdp: { freq: 'Q', unit: 'CLV_PCH_PRE', s_adj: 'SCA', na_item: 'B1GQ' },
  une_rt_m: { freq: 'M', unit: 'PC_ACT', s_adj: 'SA', sex: 'T', age: 'TOTAL' },
  sts_inpr_m: { freq: 'M', unit: 'PCH_PRE', s_adj: 'SCA', indic_bt: 'PRD', nace_r2: 'B-D' },
}

function fixture(dataset: keyof typeof filters) {
  const fixed = filters[dataset]
  const index: Record<string, Record<string, number>> = {
    ...Object.fromEntries(Object.entries(fixed).map(([key, code]) => [key, { [code]: 0 }])),
    geo: { DE: 1, IT: 2, EA21: 0, FR: 3 },
    time: fixed.freq === 'Q' ? { '2026-Q3': 1, '2026-Q2': 0 } : { '2026-10': 1, '2026-09': 0 },
  }
  return {
    class: 'dataset',
    source: 'ESTAT',
    extension: { id: dataset.toUpperCase() },
    updated: '2026-12-23T11:00:00+0100',
    id: Object.keys(index),
    size: Object.values(index).map((entries) => Object.keys(entries).length),
    dimension: Object.fromEntries(
      Object.entries(index).map(([key, index]) => [key, { category: { index } }]),
    ),
    value: { 0: 1, 1: 0, 2: 2, 3: null, 5: 3 } as Record<number, unknown>,
    status: { 1: 'i', 2: 'p' },
  }
}

test('JSON-stat sparso: usa le posizioni, conserva gli zeri, le date per area e i flag', () => {
  const table = parseEurostat('une_rt_m', fixture('une_rt_m'), now)
  assert.equal(table.updated, Date.parse('2026-12-23T10:00Z'))
  assert.equal(table.retrieved, now)
  assert.deepEqual(table.latest, {
    EA21: { period: '2026-10', value: 0, flag: 'i' },
    DE: { period: '2026-09', value: 2, flag: 'p' },
    IT: { period: '2026-10', value: 3, flag: '' },
  })
})

test('tempo prima di geo: nessuna confusione tra aree né anticipazione di trimestri futuri', () => {
  const cube = fixture('namq_10_gdp')
  cube.id.splice(-2, 2, 'time', 'geo')
  cube.size.splice(-2, 2, 2, 4)
  cube.value = [-1, null, 2, null, 0.1, null, -0.2, 0.4]
  assert.deepEqual(parseEurostat('namq_10_gdp', cube, now).latest.IT, {
    period: '2026-Q3',
    value: -0.2,
    flag: '',
  })
  cube.dimension.time.category.index = { '2026-Q3': 0, '2027-Q1': 1 }
  assert.deepEqual(parseEurostat('namq_10_gdp', cube, now).latest.EA21, {
    period: '2026-Q3',
    value: -1,
    flag: '',
  })
})

test('rifiuta metadati, filtri, indici e osservazioni non verificabili', () => {
  const raw = fixture('une_rt_m')
  for (const change of [
    { source: 'other' },
    { updated: '2035-01-01T00:00:00Z' },
    { extension: { id: 'STS_INPR_M' } },
    { size: [1] },
    { value: {} },
    ...[101, -1, '0', NaN, false].map((invalid) => ({ value: { 0: invalid } })),
  ])
    assert.throws(() => parseEurostat('une_rt_m', { ...raw, ...change }, now))
  const invalidIndexes: [string, Record<string, number>][] = [
    ['s_adj', { NSA: 0 }],
    ['unit', { THS_PER: 0 }],
    ['geo', { EA20: 0, IT: 1, DE: 2, FR: 3 }],
    ['time', { '2026-10': 1, '2026-09': 1 }],
    ['time', { '2026-13': 0, '2026-10': 1 }],
  ]
  for (const [name, index] of invalidIndexes) {
    const cube = fixture('une_rt_m')
    cube.dimension[name].category.index = index
    assert.throws(() => parseEurostat('une_rt_m', cube, now))
  }
})

test('GET chiuso, cache condivisa e ripresa indipendente delle serie dopo errori', async (t) => {
  let clock = now
  t.mock.method(Date, 'now', () => clock)
  let mode = 'partial'
  const calls = t.mock.method(globalThis, 'fetch', async (url: URL) => {
    const dataset = url.pathname.split('/').at(-1) as keyof typeof filters
    if (mode === 'offline') throw Error('internal detail')
    if (mode === 'partial' && dataset === 'sts_inpr_m') return new Response(null, { status: 429 })
    return Response.json(fixture(dataset))
  })
  const url = 'https://localhost/api/eurostat'
  const load = () => GET(new Request(url))
  assert.equal((await GET(new Request(url + '?geo=US'))).status, 400)
  assert.equal((await GET(new Request(url, { method: 'POST' }))).status, 405)
  assert.equal(calls.mock.callCount(), 0)
  const [first, second] = await Promise.all([load(), load()])
  assert.equal(first.status, 200)
  const data = await first.json()
  assert.equal(data.sts_inpr_m, null)
  assert.equal(data.une_rt_m.latest.IT.value, 3)
  assert.deepEqual(data, await second.json())
  assert.equal(calls.mock.callCount(), 3)
  for (const call of calls.mock.calls) {
    const [target, options] = call.arguments as [URL, RequestInit]
    const code = target.pathname.split('/').at(-1) as keyof typeof filters
    assert.equal(
      target.origin + target.pathname,
      `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${code}`,
    )
    assert.deepEqual(target.searchParams.getAll('geo'), ['EA21', 'IT', 'DE', 'FR'])
    target.searchParams.delete('geo')
    assert.deepEqual(Object.fromEntries(target.searchParams), {
      lang: 'EN',
      ...filters[code],
      lastTimePeriod: '6',
    })
    assert.equal(options.headers, undefined)
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal instanceof AbortSignal)
  }
  mode = 'ok'
  clock += 61_000
  const recovered = await (await load()).json()
  assert.equal(recovered.sts_inpr_m.retrieved, clock)
  assert.equal(recovered.une_rt_m.retrieved, now)
  assert.equal(calls.mock.callCount(), 4)
  clock += 3_600_000
  mode = 'offline'
  const error = await load()
  assert.equal(error.status, 503)
  assert.doesNotMatch(await error.text(), /internal detail/)
  await load()
  assert.equal(calls.mock.callCount(), 7)
})

test('pannello su richiesta, periodi e avvertenze visibili anche con serie mancanti', async (t) => {
  const hooks = registerHooks({
    load(url, context, next) {
      if (url.endsWith('/eurostat.css')) return { format: 'module', source: '', shortCircuit: true }
      return next(url, context)
    },
  })
  t.after(() => hooks.deregister())
  const { Eurostat, EurostatIndicators } = await import('../src/eurostat.tsx')
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error())
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL('https://localhost') })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'location')
  })
  assert.match(renderToStaticMarkup(createElement(Eurostat)), /Carica Eurostat/)
  assert.equal(fetch.mock.callCount(), 0)
  const html = renderToStaticMarkup(
    createElement(EurostatIndicators, {
      data: {
        namq_10_gdp: parseEurostat('namq_10_gdp', fixture('namq_10_gdp'), now),
        une_rt_m: parseEurostat('une_rt_m', fixture('une_rt_m'), now),
        sts_inpr_m: null,
      },
    }),
  )
  for (const label of [
    '3° trim. 2026',
    'ott 2026',
    '+3,0%',
    'Imputato',
    'Provvisorio',
    'Dato assente',
    'Serie non disponibile',
    'Roma',
  ])
    assert.ok(html.includes(label), label)
})
