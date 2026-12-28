import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { feedMapping, type Quote } from '../src/market.ts'
import { sessionReport, lastSession } from '../src/session.ts'

const book = makeBook(
  readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price
ENGIE;Engie;EPA;Utility;EUR;10;55;100
AMD;AMD;NASDAQ;Tech;USD;20;52;50`),
  1.2,
  '2026-12-01',
  '2026-12-01',
  false,
)
const at = Date.parse('2026-12-28T17:28:00Z')
const mapping = feedMapping(book)
const bars = {
  'ENGI.PA': [
    { date: '2026-12-24', close: 100 },
    { date: '2026-12-28', close: 101 },
  ],
  'AMD.US': [{ date: '2026-12-24', close: 50 }],
}
const tick: Quote = {
  code: 'AMD.US',
  timestamp: at - 60000,
  price: 49,
  previous: null,
  session: 'open',
  source: 'Cboe 1m',
}
const data = { bars, ticks: [tick] }
const fx = { rate: 1.25, timestamp: at }
test('le sedute abbreviate non retrocedono alla giornata precedente dopo la chiusura', () => {
  assert.equal(lastSession('ENGI.PA', Date.parse('2026-12-24T14:30:00Z')), '2026-12-24')
  assert.equal(lastSession('AMD.US', Date.parse('2026-12-24T19:00:00Z')), '2026-12-24')
  assert.equal(lastSession('PRY.MI', Date.parse('2026-12-24T14:30:00Z')), '2026-12-23')
})
test('Roma 18:28: Parigi chiusa e USA aperti, seduta distinta dal costo e dal controvalore', () => {
  const stats = analyze(book)
  const r = sessionReport(book, stats, mapping, data, at, fx)
  assert.equal(r.amount, 10 - 16)
  assert.equal(r.kind, 'Intraday e chiusure')
  assert.equal(r.moves.get('EPA:ENGIE')?.price, 101)
  assert.equal(r.moves.get('NASDAQ:AMD')?.previous, 50)
  assert.equal(stats.rows.find((s) => s.symbol === 'ENGIE')?.price, 100)
  assert.equal(lastSession('SAP.XETRA', Date.parse('2026-12-28T10:00:00Z')), '2026-12-23')
})
test('scambio o cambio scaduti, operazioni e chiusura mancante non producono totali', () => {
  const stats = analyze(book)
  const missing = sessionReport(book, stats, mapping, data, at)
  assert.equal(missing.moves.size, 2)
  assert.equal(missing.amount, null)
  assert.equal(sessionReport(book, stats, mapping, data, at + 15 * 60000, fx).moves.size, 1)
  assert.equal(
    sessionReport({ ...book, quantityChangeDate: '2026-12-28' }, stats, mapping, data, at, fx).amount,
    null,
  )
  const hole = sessionReport(
    book,
    stats,
    mapping,
    { ...data, bars: { ...bars, 'ENGI.PA': bars['ENGI.PA'].slice(0, 1) } },
    at,
    fx,
  )
  assert.equal(hole.amount, null)
  assert.match(hole.gaps.get('EPA:ENGIE')!, /Chiusura/)
})
test('in seduta il riferimento non è la candela del giorno né la chiusura di due sedute prima', () => {
  const now = Date.parse('2026-12-28T15:05:00Z')
  const ticks = [{ ...tick, timestamp: now, code: 'ENGI.PA', price: 103 }]
  const r = sessionReport(book, analyze(book), mapping, { ticks, bars }, now)
  assert.equal(r.moves.get('EPA:ENGIE')?.previous, 100)
  const gap = sessionReport(
    book,
    analyze(book),
    mapping,
    { ticks, bars: { 'ENGI.PA': [{ date: '2026-12-23', close: 99 }] } },
    now,
  )
  assert.equal(gap.moves.size, 0)
})
