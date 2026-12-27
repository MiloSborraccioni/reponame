import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test, { type TestContext } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { liquidity } from '../server/liquidity.ts'
import { analyze, makeBook } from '../src/book.ts'

// Daily Prices v1: newest first, including the US Presidents' Day and Good Friday breaks.
function history(count = 61) {
  const dates = []
  for (let day = Date.parse('2025-05-16'); dates.length < count; day -= 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10)
    if (![0, 6].includes(new Date(day).getUTCDay()) && !['2025-02-17', '2025-04-18'].includes(date))
      dates.push(date)
  }
  return dates.map((date, i) => ({
    date,
    fsymId: 'MH33D6-R',
    requestId: 'AAPL-US',
    currency: 'USD',
    adjDate: '2020-08-31',
    priceOpen: 100,
    priceHigh: 101,
    priceLow: i ? 99 : 79,
    price: i ? 100 : 80,
    volume: i === 0 ? 5000 : i === 1 ? 0 : i < 20 ? 2500 : i < 60 ? 4000 : 9000,
  }))
}

function mockPrices(t: TestContext, data: unknown) {
  const env = process.env
  process.env = { ...env, FACTSET_USERNAME_SERIAL: 'fixture', FACTSET_API_KEY: 'fixture' }
  t.after(() => {
    process.env = env
  })
  t.mock.method(Date, 'now', () => Date.parse('2025-05-17T12:00Z'))
  const calls: URL[] = []
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(init.method, 'GET')
    assert.equal(init.body, undefined)
    calls.push(url)
    return Response.json({ data })
  })
  return calls
}

test('FactSet Prices: calendario locale e split, volumi in migliaia, ultime 20 e 60 sedute', async (t) => {
  const calls = mockPrices(t, history())
  const data = await liquidity(' aapl-us ')
  assert.equal(calls.length, 1)
  assert.equal(
    calls[0].origin + calls[0].pathname,
    'https://api.factset.com/content/factset-prices/v1/prices',
  )
  assert.deepEqual(Object.fromEntries(calls[0].searchParams), {
    ids: 'AAPL-US',
    startDate: '2025-01-07',
    frequency: 'D',
    calendar: 'LOCAL',
    adjust: 'SPLIT',
  })
  assert.equal(data.adjDate, '2020-08-31')
  assert.equal(data.series.length, 60)
  assert.equal(data.series[0].date, history()[59].date)
  assert.equal(data.asOf, '2025-05-16')
  assert.equal(data.stale, false)
  assert.equal(data.lastClose.volume, 5_000_000)
  assert.equal(data.d20?.adv, 2_500_000)
  assert.equal(data.d60?.adv, 3_500_000)
  assert.equal(data.d60?.medianVolume, 4_000_000)
  assert.equal(data.d20?.dailyValue, 245_000_000)
  assert.ok(Math.abs(data.d20!.maxDrawdownPct! + 20) < 1e-9)
  assert.ok(Math.abs(data.d20!.volatilityPct! - Math.abs(Math.log(0.8)) * Math.sqrt(252 / 19) * 100) < 1e-9)
})

test('un solo identificativo valido, anche ISIN con cifra di controllo o ID permanente', async (t) => {
  const rows = history(1)
  const calls = mockPrices(t, rows)
  for (const id of ['AAPL', 'AAPL-US,MSFT-US', 'AAPL-US&quantity=5', 'US0378331006', 'AAAAAA-R', '']) {
    await assert.rejects(liquidity(id), /ISIN/)
  }
  assert.equal(calls.length, 0)
  for (const id of ['US0378331005', 'MH33D6-R', 'MH33D6-L', 'MH33D6-S', 'BRK.B-US']) {
    rows[0].requestId = id
    assert.equal((await liquidity(id)).id, id)
  }
  rows[0].requestId = 'MH33D7-R'
  await assert.rejects(liquidity('MH33D7-R'), /serie regionale/)
})

test('rifiuta valute miste, identificativi diversi, duplicati e dati invalidi', async (t) => {
  const rows: unknown[] = []
  mockPrices(t, rows)
  await assert.rejects(liquidity('AAPL-US'), /non disponibile/)
  const [a, b] = history(2)
  for (const invalid of [
    { currency: 'EUR' },
    { currency: null },
    { fsymId: 'MH33D7-R' },
    { requestId: 'MSFT-US' },
    { date: a.date },
    { date: '2025-02-30' },
    { date: '2025-05-18' },
    { price: 0 },
    { volume: -1 },
    { volume: '2500' },
  ]) {
    rows.splice(0, rows.length, a, { ...b, ...invalid })
    await assert.rejects(liquidity('AAPL-US'))
  }
})

test('non sostituisce dati mancanti con sedute precedenti; distingue zero, storico breve e ritardo', async (t) => {
  const rows: unknown[] = history(25).slice(6)
  mockPrices(t, rows)
  const brief = await liquidity('AAPL-US')
  assert.equal(brief.stale, true)
  assert.equal(brief.d20, null)
  assert.equal(brief.d60, null)
  rows.splice(0, rows.length, ...history())
  rows[1] = { ...history()[1], volume: null }
  const gap = await liquidity('AAPL-US')
  assert.equal(gap.d20?.adv, null)
  assert.equal(gap.d60?.dailyValue, null)
  assert.ok(gap.d20?.volatilityPct)
  rows.splice(0, rows.length, ...history(20).map((s) => ({ ...s, volume: 0 })))
  const flat = await liquidity('AAPL-US')
  assert.equal(flat.d20?.adv, 0)
  assert.equal(flat.d60, null)
})

async function loadPanel(t: TestContext) {
  const css = registerHooks({
    load(url, context, next) {
      return url.endsWith('/liquidity.css')
        ? { format: 'module', shortCircuit: true, source: '' }
        : next(url, context)
    },
  })
  t.after(() => css.deregister())
  return import('../src/liquidity.tsx')
}

test('scenari locali 2×, 5× e 10×: lo stress dimezza i volumi senza cambiare partecipazione', async (t) => {
  const { exitScenario } = await loadPanel(t)
  for (const multiple of [2, 5, 10]) {
    assert.deepEqual(exitScenario(2_500_000, 375_000, 5, multiple), {
      daily: 125_000,
      current: 3,
      future: 3 * multiple,
      stress: 6 * multiple,
    })
    assert.equal(exitScenario(2_500_000, 375_000, 10, multiple)?.current, 1.5)
  }
  assert.equal(exitScenario(0, 375_000, 5, 2), null)
  assert.equal(exitScenario(null, 375_000, 5, 2), null)
})

test('capacità locale al 5%: quantità non trasmessa, nessuna stima con dati vecchi o valuta diversa', async (t) => {
  const calls = mockPrices(t, history())
  const data = await liquidity('AAPL-US')
  const { Liquidity } = await loadPanel(t)
  const [position] = analyze(
    makeBook(
      [
        {
          name: 'Apple',
          exchange: 'XNAS',
          symbol: 'AAPL',
          currency: 'USD',
          quantity: 375000,
          price: 80,
          cost: 75,
          sector: 'Tecnologia',
        },
      ],
      1.1,
      '2025-05-16',
    ),
  ).rows
  const render = (d: typeof data) => renderToStaticMarkup(createElement(Liquidity, { data: d, position }))
  const panel = render(data)
  assert.match(panel, /Attuale<\/th><td>3,00<\/td><td>2,14<\/td>/)
  assert.match(panel, /Futura 2×<\/th><td>6,00<\/td>/)
  assert.match(panel, /2× · stress<\/th><td>12,00<\/td>/)
  assert.match(render({ ...data, stale: true }), /Attuale<\/th><td>—<\/td>/)
  assert.match(render({ ...data, currency: 'EUR' }), /capacità non calcolata/)
  assert.equal(calls.length, 1)
  assert.doesNotMatch(calls[0].href, /375000/)
})
