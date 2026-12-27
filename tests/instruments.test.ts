import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { POST } from '../api/instruments.ts'
import { GET } from '../api/market.ts'
import { listings, quote } from '../server/instruments.ts'
import { csv, readCSV, makeBook, updated } from '../src/book.ts'
import { checkBook } from '../src/topBook.ts'

const isin = 'US0378331005'
const req = (data: unknown, site = 'same-origin') =>
  new Request('https://localhost/api/instruments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': site },
    body: JSON.stringify(data),
  })
function credentials(t: TestContext) {
  const env = process.env
  process.env = { ...env, FACTSET_USERNAME_SERIAL: 'fixture-001', FACTSET_API_KEY: 'fixture-key' }
  t.after(() => {
    process.env = env
  })
}
test('ISIN facoltativo: controllo formale, export e identità stabile tra aggiornamenti', () => {
  const input =
    'symbol;name;exchange;sector;currency;quantity;cost;price;isin\nTEST;Test;XNAS;Tech;USD;1;10;20;'
  const stocks = readCSV(input + isin.toLowerCase())
  assert.equal(readCSV(csv(stocks))[0].isin, isin)
  assert.throws(() => readCSV(input + 'US0378331006'), /ISIN/)
  const book = makeBook(stocks, 1.1, '2026-10-30')
  const refresh = (id: string) => updated(book, readCSV(input + id), 1.1, '2026-11-02', '2026-11-02')
  assert.equal(refresh('').stocks[0].isin, isin)
  assert.throws(() => refresh('IT0003128367'), /ISIN variato/)
})

test('GLEIF indipendente da FactSet; richieste private e senza dati di portafoglio', async (t) => {
  credentials(t)
  delete process.env.FACTSET_API_KEY
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL, opts: RequestInit) => {
    assert.equal(url.origin + url.pathname, 'https://api.gleif.org/api/v1/lei-records')
    assert.deepEqual([...url.searchParams], [['filter[isin]', isin]])
    assert.equal(opts.headers, undefined)
    return Response.json({
      data: [
        {
          id: 'HWUPKR0MPOU8FGXBT394',
          attributes: {
            entity: { legalName: { name: 'Apple Inc.' }, jurisdiction: 'US-CA', status: 'ACTIVE' },
            registration: { status: 'ISSUED', lastUpdateDate: '2026-10-12T00:00:00Z' },
          },
        },
      ],
    })
  })
  const body = { action: 'issuers', id: isin }
  assert.equal((await POST(req(body, 'cross-site'))).status, 403)
  assert.equal((await POST(req({ ...body, quantity: 50 }))).status, 400)
  assert.equal((await POST(req({ ...body, action: 'listings' }))).status, 503)
  const response = await POST(req(body))
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal((await response.json())[0].name, 'Apple Inc.')
  assert.equal(fetch.mock.callCount(), 1)
})

test('abilitazione, errori di licenza e limiti non espongono chiavi o risposte grezze', async (t) => {
  credentials(t)
  const body = { action: 'listings', id: isin }
  const status = await (await GET(req(body))).json()
  assert.deepEqual(status.institutional, true)
  assert.ok(!JSON.stringify(status).includes('fixture'))
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('private details', { status: 403 }),
  )
  for (const data of [
    null,
    { action: 'quote', id: '../' },
    { action: 'estimates', id: 'TEST' },
    { action: 'liquidity', id: 'T-US' },
    { action: 'listings', id: 'US0378331000' },
  ]) {
    assert.equal((await POST(req(data))).status, 400)
  }
  const response = await POST(req(body))
  assert.equal(response.status, 502)
  const message = (await response.json()).error
  assert.match(message, /Accesso FactSet negato/)
  assert.doesNotMatch(message, /private details|fixture/)
  assert.equal(fetch.mock.callCount(), 1)
})

test('FactSet v4: solo listini attivi, qualità separate e controlli di coerenza del book', async (t) => {
  credentials(t)
  const now = Date.parse('2026-11-02T15:00:00Z')
  t.mock.method(Date, 'now', () => now)
  const id = '1532562'
  const venue = {
    id,
    active: true,
    market: { id: 8, name: 'Test' },
    valueUnit: { id: 3, code: 'USD', isoCode: 'USD' },
    fsym: { regional: { permanentIdentifier: 'MH33D6-R' }, listing: { tickerExchange: 'AAPL-USA' } },
  }
  const point = (price: number, age = 0) => ({ price, time: new Date(now - age).toISOString() })
  const feed = {
    idNotation: id,
    market: { id: 8, isOpen: { value: true } },
    valueUnit: { id: 3 },
    trading: { suspended: false },
    trade: { quality: 'DLY', latest: point(100, 900000) },
    bidAsk: { quality: 'RLT', bid: point(99), ask: point(101) },
  }
  const rows = [
    venue,
    { ...venue, id: '123', active: false },
    { ...venue, id: '345', valueUnit: { id: 1, code: 'USC', isoCode: 'USD' } },
  ]
  t.mock.method(globalThis, 'fetch', async (url: URL, opts: RequestInit) => {
    assert.equal(url.origin, 'https://api.factset.com')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.method, 'POST')
    assert.equal(
      new Headers(opts.headers).get('authorization'),
      'Basic ' + Buffer.from('fixture-001:fixture-key').toString('base64'),
    )
    const lookup = url.pathname === '/wealth/v4/notation/cross-reference/list-by-isin'
    if (!lookup) assert.equal(url.pathname, '/wealth/v4/prices/composite/get')
    assert.deepEqual(JSON.parse(String(opts.body)), {
      data: lookup
        ? { isin, filter: { onlyActive: true } }
        : { identifier: { type: 'idNotation', value: id }, quality: { trade: 'BST', bidAsk: 'BST' } },
    })
    return Response.json({ data: lookup ? rows : feed, meta: { status: { code: 200 } } })
  })
  const venues = await listings(isin)
  assert.equal(venues.length, 1)
  const [listing] = venues
  assert.equal(listing.region, 'MH33D6-R')
  const q = await quote(id)
  assert.equal(q.tradeQuality, 'DLY')
  assert.equal(q.last?.timestamp, now - 900000)
  assert.deepEqual(checkBook(q, listing, now), { mid: 100, basisPoints: 200 })
  assert.equal(checkBook(q, listing, now + 61000).mid, undefined)
  for (const patch of [
    { open: false },
    { suspended: true },
    { bid: null },
    { bookQuality: 'DLY' as const },
    { ask: { price: 98, timestamp: now } },
  ])
    assert.equal(checkBook({ ...q, ...patch }, listing, now).mid, undefined)
  assert.ok(checkBook(q, { ...listing, unitId: 4 }, now).mismatch)
  assert.ok(checkBook(q, { ...listing, marketId: 4 }, now).mismatch)
  feed.trade.latest = point(100, -60000)
  assert.equal((await quote(id)).last, null)
  feed.idNotation = '456'
  await assert.rejects(quote(id), /Identità/)
  rows.push(venue)
  await assert.rejects(listings(isin), /duplicato/)
})
