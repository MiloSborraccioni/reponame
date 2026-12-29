import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { feedMapping, feedIdentity } from '../src/market.ts'
import { portfolioPrices, priceSummary, dueClosures } from '../src/portfolioPrices.ts'
import { sessionReport, type SessionData } from '../src/session.ts'

const book = makeBook(
  readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price
PRY;Prysmian;BIT;Industria;EUR;10;30;50
AMD;AMD;NASDAQ;Tech;USD;5;40;88`),
  1.1,
  '2026-12-01',
  '2026-12-01',
  false,
)
const stats = analyze(book)
const mapping = feedMapping(book)
const feed = { id: feedIdentity(book.stocks), mapping, intraday: true, afterHours: true, allowLocal: true }
const now = Date.parse('2026-12-29T00:42:00Z')
const date = '2026-12-28'
const eur = [
  { date: '2026-12-23', close: 55 },
  { date, close: 60 },
]
const usd = [
  { date: '2026-12-24', close: 95 },
  { date, close: 100 },
]
const bars = { 'PRY.MI': eur, 'AMD.US': usd }
const closingFx = { date, rate: 1.25 }
const data = { bars, closingFx, ticks: [] }
const report = (input: SessionData = data, at = now) => sessionReport(book, stats, mapping, input, at)

test('01:42 Roma: ricalcola valore, pesi, cambio e P/L senza modificare il registro', () => {
  const original = structuredClone(book)
  const r = report()
  const value = portfolioPrices(book, r, feed, mapping)!
  assert.equal(value.stats.nav, 1000)
  assert.equal(value.stats.rows[0].weight, 60)
  assert.equal(value.stats.pl, 540)
  assert.equal(value.book.fxDate, date)
  assert.equal(r.amount, 70)
  assert.equal(r.conversion, undefined)
  assert.equal(priceSummary(value.stats.rows).live, 0)
  assert.equal(priceSummary(value.stats.rows).closed, 2)
  assert.deepEqual(dueClosures(mapping, r, new Map(), now), [])
  assert.deepEqual(book, original)
})
test('a mercati chiusi il riferimento BCE della stessa data supplisce alla serie FX vuota senza diventare un tick', () => {
  const ecbFx = { date, value: 1.25 }
  const empty = { bars, ticks: [], ecbFx }
  const r = report(empty)
  assert.equal(r.closingFx?.source, 'riferimento BCE')
  assert.equal(r.conversion, undefined)
  assert.equal(portfolioPrices(book, r, null, mapping)?.stats.nav, 1000)
  assert.equal(report({ ...data, ecbFx }).closingFx?.source, 'chiusura EODHD')
  assert.equal(report({ ...empty, fx: { timestamp: now, rate: 1.2 } }).closingFx, undefined)
  assert.equal(report({ ...empty, ecbFx: { ...ecbFx, date: '2026-12-24' } }).closingFx, undefined)
  assert.equal(report(empty, Date.parse('2026-12-28T15:00Z')).closingFx, undefined)
})
test('il prezzo senza confronto aggiorna il valore ma non inventa il risultato di seduta', () => {
  const r = report({ ...data, bars: { ...bars, 'PRY.MI': eur.slice(1) } })
  assert.equal(r.amount, null)
  assert.equal(portfolioPrices(book, r, null, mapping)?.stats.nav, 1000)
  assert.deepEqual(dueClosures(mapping, r, new Map(), now), [])
})
test('cambio di altra data, selezione parziale e consenso rigoroso', () => {
  const r = report({ ...data, closingFx: { ...closingFx, date: '2026-12-24' } })
  assert.equal(r.amount, null)
  assert.equal(portfolioPrices(book, r, null, mapping), null)
  assert.equal(portfolioPrices(book, r, { ...feed, allowLocal: false }, mapping), null)
  const mixed = portfolioPrices(book, r, feed, mapping)!
  assert.equal(mixed.stats.rows.find((s) => s.currency === 'USD')?.archived, true)
  assert.equal(mixed.book.fx, book.fx)
  assert.equal(priceSummary(mixed.stats.rows).label, 'Stima mista')
  const euroOnly = portfolioPrices(book, report(), { ...feed, mapping: { 'BIT:PRY': 'PRY.MI' } }, mapping)!
  assert.deepEqual(mixed.book, euroOnly.book)
})
test('alla riapertura valgono solo scambi recenti, mai la chiusura o il suo cambio per il mercato aperto', () => {
  const at = Date.parse('2026-12-29T09:15Z')
  const r = report(data, at)
  assert.deepEqual(dueClosures(mapping, r, new Map(), at), [])
  assert.equal(portfolioPrices(book, r, feed, mapping)?.stats.rows[0].archived, true)
  const ticks = [{ code: 'PRY.MI', price: 61, previous: 60, timestamp: at }]
  const value = portfolioPrices(book, report({ ...data, ticks }, at), feed, mapping)!
  assert.equal(value.stats.nav, 1010)
  assert.equal(priceSummary(value.stats.rows).label, 'Intraday e chiusure')
  assert.equal(report({ ...data, ticks }, at + 900001).moves.has('BIT:PRY'), false)
  assert.equal(report(data, Date.parse('2026-12-29T15:00Z')).closingFx, undefined)
})
test('non valorizza conflitti, riferimenti d’asta, date passate o dati provvisori; ritenta solo i mancanti', () => {
  const row = { date, isin: 'IT0004176001', close: 60 }
  for (const input of [
    { ...data, conflicts: ['PRY.MI'] },
    { ...data, bars: { ...bars, 'PRY.MI': eur.slice(0, 1) } },
    { ...data, bars: { ...bars, 'PRY.MI': [{ ...row, source: 'Deutsche Börse' as const }] } },
    {
      ...data,
      bars: { ...bars, 'PRY.MI': [{ ...row, source: 'Eulerpool' as const, close: 0, indicative: 61 }] },
    },
  ]) {
    const r = report(input)
    assert.equal(
      portfolioPrices(book, r, feed, mapping)!.stats.rows.find((s) => s.id === 'BIT:PRY')?.price,
      50,
    )
    assert.deepEqual(dueClosures(mapping, r, new Map(), now), ['PRY.MI'])
    const attempts = new Map([['PRY.MI:2026-12-28', now]])
    assert.deepEqual(dueClosures(mapping, r, attempts, now + 1799999), [])
    assert.deepEqual(dueClosures(mapping, r, attempts, now + 1800000), ['PRY.MI'])
  }
})
