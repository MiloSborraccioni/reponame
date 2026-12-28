import assert from 'node:assert/strict'
import https from 'node:https'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { GET } from '../api/market.ts'
import { POST } from '../api/research.ts'
import { parseSix, sixUrl } from '../server/six.ts'
import { recentSixTrade, sixListing, suggestedMic } from '../src/sixData.ts'

const listing = { isin: 'CH0012221716', mic: 'XETR', currency: 'EUR' } as const
const now = Date.parse('2026-12-28T14:00:00Z')
const row = {
  lookupStatus: 'FOUND',
  requestedId: 'CH0012221716_XETR_EUR',
  requestedScheme: 'ISIN_MIC_CCY',
  lookup: { listingCurrency: 'EUR', bc: '99' },
}
const trade = {
  value: 43.2,
  timestamp: '2026-12-28T13:45:00Z',
  effectiveDate: '2026-12-28',
  originalMarketBc: 99,
}
const sample = {
  qualityOfService: 'DELAYED',
  last: trade,
  bestBid: { ...trade, value: 43 },
  bestAsk: { ...trade, value: 44 },
}
const response = (intradaySnapshot: unknown, override = {}) => ({
  data: { listings: [{ ...row, marketData: { intradaySnapshot }, ...override }] },
})

test('SIX · un solo ISIN, segmento e valuta; nessuna sostituzione automatica con la sede primaria', () => {
  assert.equal(suggestedMic('1NESN.MI', 'XMIL'), 'BGEM')
  assert.equal(suggestedMic('PRY.MI', 'BIT'), 'MTAA')
  assert.equal(suggestedMic('ABJ.XETRA', 'ETR'), 'XETR')
  assert.equal(suggestedMic('RRU.F', 'FRA'), 'XFRA')
  assert.equal(suggestedMic('AAA.MI', 'BIT'), '')
  assert.equal(suggestedMic('AAA.US', 'US'), '')
  assert.equal(sixListing(listing.isin, 'XETR', 'CHF'), undefined)
  assert.equal(sixListing(listing.isin, 'constructor', 'EUR'), undefined)
  assert.deepEqual(Object.fromEntries(sixUrl(listing, 'history', now).searchParams), {
    scheme: 'ISIN_MIC_CCY',
    ids: row.requestedId,
    priceAdjustment: 'UNADJUSTED',
    dateFrom: '2021-12-23',
    dateTo: '2026-12-23',
  })
  for (const bad of [
    { requestedId: 'CH0012221716_XSWX_CHF' },
    { requestedScheme: 'ISIN_BC' },
    { lookup: { listingCurrency: 'CHF' } },
    { lookupStatus: 'NOT_AUTHORIZED' },
  ])
    assert.throws(() => parseSix(response(sample, bad), listing, 'snapshot', now))
  assert.throws(() => parseSix({ data: { listings: [row, row] } }, listing, 'snapshot', now))
})

test('SIX · freschezza dello scambio distinta da licenza, book e ora della risposta', () => {
  function snapshot(extra = {}) {
    const data = parseSix(response({ ...sample, ...extra }), listing, 'snapshot', now)
    if (!('last' in data)) throw Error('snapshot atteso')
    return data
  }
  assert.equal(snapshot().partial, false)
  assert.equal(recentSixTrade(snapshot(), now), true)
  assert.equal(recentSixTrade(snapshot(), now + 1), false)
  for (const qualityOfService of ['END_OF_DAY', 'HISTORICAL', undefined])
    assert.equal(recentSixTrade(snapshot({ qualityOfService }), now), false)
  for (const last of [
    null,
    { ...trade, originalMarketBc: 100 },
    { ...trade, effectiveDate: '2026-12-23' },
    { ...trade, timestamp: '2026-12-28T14:01:00Z' },
    { ...trade, timestamp: '2026-12-28T13:56:00' },
    { ...trade, value: 0 },
  ]) {
    const data = snapshot({ last })
    assert.equal(data.last, null)
    assert.equal(data.bid?.value, 43)
    assert.equal(data.partial, true)
    assert.equal(recentSixTrade(data, now), false)
  }
  assert.throws(() => parseSix(response({ close: trade }), listing, 'snapshot', now))
})

test('SIX · storico ordinato senza doppioni, seduta aperta, volumi inventati o chiusure nulle', () => {
  const parse = (endOfDayHistory: unknown[]) =>
    parseSix(response(null, { marketData: { endOfDayHistory } }), listing, 'history', now)
  const bar = { sessionDate: '2026-12-23', close: 15, volume: 0 }
  const result = parse([
    bar,
    { sessionDate: '2026-12-22', close: 11 },
    { ...bar, sessionDate: '2026-12-28' },
    { sessionDate: '2026-12-21', close: null },
  ])
  assert.ok('bars' in result && result.partial)
  assert.deepEqual(result.bars, [
    { date: '2026-12-22', close: 11, volume: null },
    { date: '2026-12-23', close: 15, volume: 0 },
  ])
  assert.throws(() => parse([bar, bar]), /duplicata/)
})

const request = (body: unknown, site = 'same-origin') =>
  new Request('https://localhost/api/research', {
    method: 'POST',
    headers: { 'sec-fetch-site': site, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
test('Ricerca privata · consenso di origine, input chiuso, certificato solo a SIX e nessun segreto nella risposta', async (t) => {
  const env = process.env
  t.after(() => {
    process.env = env
  })
  process.env = { ...env, SIX_CLIENT_CERT: '', SIX_PRIVATE_KEY: 'fake-key', CAPITAL_IQ_USERNAME: '' }
  const input = { ...listing, action: 'snapshot' }
  const ciq = { isin: listing.isin, action: 'capitalIq' }
  assert.equal((await POST(request(input))).status, 503)
  assert.equal((await POST(request(ciq))).status, 503)
  process.env.SIX_CLIENT_CERT = 'fake\\ncert'
  let statusCode = 200
  const mock = t.mock.method(
    https,
    'get',
    (url: URL, options: https.RequestOptions, cb: (stream: Readable) => void) => {
      assert.equal(
        url.href,
        'https://api.six-group.com/web/v3/listings/marketData/intradaySnapshot?scheme=ISIN_MIC_CCY&ids=CH0012221716_XETR_EUR',
      )
      assert.equal(options.cert, 'fake\ncert')
      assert.equal(options.key, 'fake-key')
      assert.equal(options.agent, false)
      assert.ok(options.signal)
      const stream = Readable.from([Buffer.from(JSON.stringify({ ...response(sample), debug: 'fake-key' }))])
      cb(Object.assign(stream, { headers: { 'content-type': 'application/json' }, statusCode }))
      return new EventEmitter()
    },
  )
  const state = await (await GET(request({}))).json()
  assert.equal(state.six, true)
  assert.equal(state.capitalIq, false)
  assert.doesNotMatch(JSON.stringify(state), /fake/)
  assert.equal((await POST(request(input, 'cross-site'))).status, 403)
  for (const bad of [
    { ...input, quantity: 10 },
    { ...input, currency: 'USD' },
    { ...input, isin: 'CH0012221717' },
    { ...ciq, url: 'https://example.org' },
    { ...input, action: 'other' },
  ])
    assert.equal((await POST(request(bad))).status, 400)
  assert.equal(mock.mock.callCount(), 0)
  const result = await POST(request(input))
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store')
  assert.doesNotMatch(await result.text(), /fake/)
  statusCode = 403
  const denied = await POST(request(input))
  assert.equal(denied.status, 502)
  assert.doesNotMatch(await denied.text(), /fake/)
  assert.equal(mock.mock.callCount(), 2)
})
