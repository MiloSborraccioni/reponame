import test from 'node:test'
import assert from 'node:assert/strict'
import { marketQuery, ProviderError } from '../server/eod.ts'
import { analyze, makeBook, stockKey, type Stock } from '../src/book.ts'
import {
  feedMapping,
  listing,
  markedBook,
  marketDate,
  quoteDate,
  validMapping,
  type Quote,
} from '../src/market.ts'
import type { Coverage } from '../src/coverage.ts'

const env = { ...process.env }
test.before(() => {
  process.env.EODHD_API_TOKEN = 'fixture'
})
test.after(() => {
  process.env = env
})

const stock: Stock = {
  symbol: 'RR',
  exchange: 'F',
  name: 'Rolls-Royce Holdings',
  currency: 'EUR',
  quantity: 1,
  price: 15,
  cost: 10,
  sector: 'Industria',
}
const other = { ...stock, symbol: 'ENGIE', exchange: 'EPA', name: 'Engie' }

test('gli alias dipendono da nome, ISIN, listino e valuta senza cambiare le chiavi del registro', () => {
  assert.equal(listing({ ...stock, exchange: 'FRA', isin: 'GB00B63H8491' }), 'RRU.F')
  assert.equal(listing({ ...other, exchange: 'XPAR', isin: 'FR0010208488' }), 'ENGI.PA')
  assert.equal(listing({ ...stock, name: 'Rolls-Royce Holdings ADR' }), 'RR.F')
  assert.equal(listing({ ...stock, isin: 'US0378331005' }), 'RR.F')
  assert.equal(listing({ ...other, name: 'Other' }), 'ENGIE.PA')
  assert.equal(listing({ ...stock, exchange: 'BIT' }), 'RR.MI')
  assert.equal(listing({ ...stock, currency: 'USD' }), '')
  const book = makeBook([stock, other], 1, '')
  const legacy = { 'F:RR': 'RR.F', 'EPA:ENGIE': 'ENGIE.PA' }
  assert.deepEqual(feedMapping(book, legacy), { 'F:RR': 'RRU.F', 'EPA:ENGIE': 'ENGI.PA' })
  assert.equal(feedMapping(book, { ...legacy, 'F:RR': 'CUSTOM.F' })['F:RR'], 'CUSTOM.F')
  assert.equal(legacy['F:RR'], 'RR.F')
  assert.deepEqual(book.stocks.map(stockKey), Object.keys(legacy))
  assert.equal(validMapping(book, { ...legacy, 'F:RR': 'RRU.XETRA' }), false)
})

test('chiusure e totale misto non generano valori di seduta o rilevazioni', () => {
  const book = makeBook([stock, other], 1, '2026-01-01', '2026-01-01')
  const now = Date.parse('2026-01-07T23:30:00Z')
  const mapping = feedMapping(book)
  const close = { code: 'RRU.F', price: 16, previous: null, timestamp: 0, closeDate: '2026-01-03' }
  const quote = { code: 'ENGI.PA', price: 17, previous: 16, timestamp: now }
  assert.equal(quoteDate(close, now), '2026-01-03')
  for (const closeDate of ['2026-01-02', '2026-01-09', '2025-12-32', ''])
    assert.equal(quoteDate({ ...close, closeDate }, now), '')
  assert.equal(markedBook(book, mapping, [quote], now), null)
  assert.equal(markedBook(book, mapping, [], now, true), null)
  const mixed = markedBook(book, mapping, [quote], now, true)!
  assert.deepEqual(mixed.local, ['RRU.F'])
  assert.equal(analyze(mixed).nav, 32)
  assert.equal(analyze(mixed).day, null)
  const full = markedBook(book, mapping, [close, quote], now)!
  assert.deepEqual(full.local, [])
  assert.equal(analyze(full).nav, 33)
  assert.equal(analyze(full).day, null)
  assert.equal(book.snapshots[0].value, 30)
  assert.equal(book.stocks[0].price, 15)
})

test('recupera il singolo listino dopo un errore collettivo e usa solo chiusure grezze recenti', async (t) => {
  const codes = ['VOID.MI', 'TEST.PA', 'VALUE.MI', 'STALE.MI']
  const now = Math.floor(Date.now() / 1000)
  const date = marketDate('VALUE.MI', now * 1000)
  const paths: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const target = new URL(url)
    paths.push(target.pathname)
    if (target.pathname === '/api/real-time/TEST.PA')
      return Response.json({ code: 'TEST.PA', timestamp: now, close: 50 })
    if (target.pathname === '/api/eod/VALUE.MI')
      return Response.json([{ date, close: 23, adjusted_close: 19 }])
    if (target.pathname === '/api/eod/STALE.MI')
      return Response.json([
        { date: '2020-01-01', close: 99 },
        { date, adjusted_close: 90 },
      ])
    return new Response(null, { status: 404 })
  })
  const prices = (await marketQuery({ action: 'quotes', codes })) as Quote[]
  assert.deepEqual(prices, [
    { code: 'TEST.PA', price: 50, previous: null, timestamp: now * 1000 },
    { code: 'VALUE.MI', price: 23, previous: null, timestamp: 0, closeDate: date },
  ])
  assert.equal(paths.includes('/api/eod/TEST.PA'), false)
  assert.ok(paths.every((path) => codes.includes(path.split('/').at(-1)!)))
})

test('copertura: preserva valuta difforme, distingue zero ed errore, riusa lo storico e non espone risposte private', async (t) => {
  const code = 'ONE.MI'
  const date = marketDate(code, Date.now())
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const path = new URL(url).pathname
    switch (path) {
      case '/api/search/ONE':
        return Response.json([
          { Code: 'ONE', Exchange: 'F', Name: 'Altro', Currency: 'EUR' },
          {
            Code: 'ONE',
            Exchange: 'MI',
            Name: 'One',
            Currency: 'USD',
            ISIN: 'US0378331005',
            private: 'private',
          },
        ])
      case '/api/real-time/ONE.MI':
        return Response.json({ code, close: 33, timestamp: 1 })
      case '/api/eod/ONE.MI':
        return Response.json([{ date, close: 12, adjusted_close: 9 }])
      case '/api/fundamentals/ONE.MI':
        return Response.json({
          General: { Code: 'ONE', Name: 'One' },
          Financials: {
            Income_Statement: { quarterly: { [date]: { date, netIncome: 0 } }, yearly: { [date]: { date } } },
          },
        })
      case '/api/news':
        return Response.json([])
      default:
        return new Response('private', { status: 403 })
    }
  })
  for (const input of [
    { action: 'quotes', codes: [code, code] },
    { action: 'coverage', code: '../user' },
    { action: 'coverage', code: 'ONE.CC' },
  ]) {
    assert.equal(marketQuery(input), null)
  }
  const result = (await marketQuery({ action: 'coverage', code })) as Coverage
  assert.equal(result.listing?.currency, 'USD')
  assert.equal(result.quote?.price, 12)
  assert.equal(result.quote?.closeDate, date)
  assert.deepEqual(result.report, { name: 'One', quarterly: 1, yearly: 0 })
  assert.deepEqual(result.history, { count: 1, last: date })
  assert.equal(result.news, 0)
  assert.equal(result.earnings, null)
  assert.match(result.issues.earnings!, /Accesso negato/)
  assert.doesNotMatch(JSON.stringify(result), /private/)
  await marketQuery({ action: 'history', code })
  assert.equal(mock.mock.callCount(), 6)
})

test('un limite dell’account ferma i recuperi, anche se segnalato solo dal calendario', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const path = new URL(url).pathname
    return new Response(null, { status: path.includes('DENIED') || path.includes('calendar') ? 429 : 404 })
  })
  const reject = (q: unknown) =>
    assert.rejects(Promise.resolve(marketQuery(q)), (e) => e instanceof ProviderError && e.status === 429)
  await reject({ action: 'quotes', codes: ['DENIED.US', 'B.US'] })
  assert.equal(mock.mock.callCount(), 1)
  await reject({ action: 'coverage', code: 'CAP.US' })
  assert.equal(mock.mock.callCount(), 7)
})
