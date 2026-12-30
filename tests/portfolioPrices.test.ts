import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { feedMapping, feedIdentity } from '../src/market.ts'
import { portfolioPrices, priceSummary, dueClosures } from '../src/portfolioPrices.ts'
import { sessionReport, type SessionData } from '../src/session.ts'
import { reasons } from '../src/priorities.ts'
import { freshForAgenda } from '../src/intelligenceData.ts'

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

const trade = { price: 59, timestamp: Date.parse('2026-12-28T16:35:23Z'), observedAfterClose: true }
const milan = { trade, source: 'Euronext' as const, code: 'PRY.MI', isin: 'IT0004176001' }
const missing = { ...data, bars: { 'AMD.US': usd }, official: { 'PRY.MI': milan } }
const optIn = { ...feed, estimateFromTrades: true }

test('ultimo scambio della seduta: solo nella stima autorizzata, non in chiusure, 1G o avvisi', () => {
  const r = report(missing)
  assert.equal(r.amount, null)
  assert.equal(r.moves.has('BIT:PRY'), false)
  assert.equal(portfolioPrices(book, r, null, mapping), null)
  assert.equal(portfolioPrices(book, r, { ...optIn, allowLocal: false }, mapping), null)
  assert.equal(portfolioPrices(book, r, feed, mapping)?.stats.nav, 900)
  const result = portfolioPrices(book, r, optIn, mapping)!
  assert.equal(result.stats.nav, 990)
  assert.equal(portfolioPrices(book, r, null, mapping, true)?.stats.nav, 990)
  const pry = result.stats.rows[0]
  assert.equal(pry.marketMark?.timestamp, trade.timestamp)
  assert.equal(pry.marketMark?.lastTradeDate, date)
  assert.equal(pry.marketMark?.closeDate, undefined)
  assert.equal(pry.dayEUR, undefined)
  assert.equal(freshForAgenda(pry, now), false)
  assert.deepEqual(
    reasons(
      pry,
      { target: '55', floor: '', strategy: '', idea: '', invalid: '', watch: '', review: '', state: '' },
      date,
    ),
    [],
  )
  const summary = priceSummary(result.stats.rows)
  assert.equal(summary.live, 0)
  assert.equal(summary.closed, 1)
  assert.equal(summary.estimated, 1)
  assert.equal(summary.label, 'Stima mista')
  assert.deepEqual(dueClosures(mapping, r, new Map(), now), ['PRY.MI'])
  const final = report({ ...missing, bars })
  assert.equal(final.lastTrades.size, 0)
  assert.equal(portfolioPrices(book, final, optIn, mapping)?.stats.nav, 1000)
  assert.equal(book.stocks[0].price, 50)
})

test('rifiuta scambi di sedute diverse, fuori orario o visti solo a mercato aperto', () => {
  for (const patch of [
    { observedAfterClose: false },
    { timestamp: Date.parse('2026-12-23T16:35Z') },
    { timestamp: Date.parse('2026-12-28T07:56Z') },
    { timestamp: Date.parse('2026-12-28T17:30Z') },
    { timestamp: now + 1 },
    { price: 0 },
  ]) {
    const r = report({ ...missing, official: { 'PRY.MI': { ...milan, trade: { ...trade, ...patch } } } })
    assert.equal(r.lastTrades.size, 0)
  }
  assert.equal(report(missing, Date.parse('2026-12-29T09:00Z')).lastTrades.size, 0)
  assert.equal(report({ ...missing, conflicts: ['PRY.MI'] }).lastTrades.size, 0)
  assert.equal(
    report({ ...missing, official: { 'PRY.MI': { ...milan, isin: 'NONVALIDO' } } }).lastTrades.size,
    0,
  )
  assert.equal(
    report({ ...missing, official: { 'PRY.MI': { ...milan, source: 'Deutsche Börse' } } }).lastTrades.size,
    0,
  )
  const selected = { ...optIn, mapping: { 'NASDAQ:AMD': 'AMD.US' } }
  assert.equal(portfolioPrices(book, report(missing), selected, mapping)?.stats.nav, 900)
})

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
