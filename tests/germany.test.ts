import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { gzipSync } from 'node:zlib'
import { germanPrices } from '../server/germany.ts'

const api = 'https://mfs.deutsche-boerse.com/api/'
const bucket = 'https://storage.googleapis.com/mv-cef-prod-europe-west3-private-min-by-min-files/'
const abb = 'CH0012221716'
const rolls = 'GB00B63H8491'
const sap = 'DE0007164600'
const now = Date.parse('2026-12-28T19:40:00Z')
const base = { rts: 1, priceCurrency: 'EUR', priceNotation: 'MONE' }
const post = (time: string, price: number, quantity = 0) => ({
  ...base,
  instrumentIdentificationCode: abb,
  venueOfExecution: 'XETB',
  tradingSystem: 'CLOB',
  tradingDateAndTime: time,
  publicationDateAndTime: time,
  price,
  quantity,
})
const book = (time: string) => ({
  ...base,
  instrumentIdentificationCode: rolls,
  venue: 'FRAB',
  tradingSystem: 'OTHR',
  tradingSystemPhase: 'UAUC',
  publicationDateAndTime: time,
  side: { BUYI: [{ price: 17.904, quantity: 60 }], SELL: [{ price: 18.26, quantity: 60 }] },
})

let clock = now
function feed(t: TestContext, minutes: Record<string, unknown[] | Response>) {
  // Each fixture has an independent index and cache lifetime.
  clock += 7200000
  t.mock.method(Date, 'now', () => clock)
  const paths: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    paths.push(url)
    assert.ok(init.signal)
    const file = new URL(url).pathname.split('/').at(-1)!
    if (!file.endsWith('.json.gz'))
      return Response.json({
        SourcePrefix: file,
        CurrentFiles: Object.keys(minutes).map((key) => key + '.json.gz'),
      })
    const data = minutes[file.slice(0, -8)]
    if (data instanceof Response) return data
    if (url.startsWith(api))
      return Response.redirect(bucket + file.slice(0, 4) + '/' + file + '?signed=fixture', 301)
    assert.equal(init.redirect, 'error')
    assert.equal(url, bucket + file.slice(0, 4) + '/' + file + '?signed=fixture')
    return new Response(gzipSync(data.map((row) => JSON.stringify(row)).join('\n')))
  })
  return paths
}

test('ABB XETB: aste a quantità zero nelle sole due sedute; scambi, sedi e ticker separati', async (t) => {
  const before = post('2026-12-23T16:35:55.762010796Z', 75.9)
  const last = post('2026-12-28T16:35:47.943011242Z', 76.28)
  const paths = feed(t, {
    'DETR-posttrade-2026-12-23T16_35': [before],
    'DETR-posttrade-2026-12-23T16_36': [],
    'DETR-posttrade-2026-12-28T16_35': [
      last,
      { ...last, instrumentIdentificationCode: rolls, price: 17.99, quantity: 587, flags: 'ALGO' },
      { ...last, instrumentIdentificationCode: sap, venueOfExecution: 'FRAB' },
      { ...last, instrumentIdentificationCode: sap, priceCurrency: 'USD' },
      { ...last, instrumentIdentificationCode: sap, quantity: null },
      { ...last, instrumentIdentificationCode: sap, quantity: '0' },
    ],
    'DETR-posttrade-2026-12-28T16_36': [],
    'DETR-posttrade-2026-12-28T16_29': [post('2026-12-28T16:29:34Z', 76, 12)],
    'DETR-posttrade-2026-12-28T16_28': [post('2026-12-28T16:28:12Z', 20)],
    'DETR-posttrade-2026-12-28T16_27': [],
    '../DETR-posttrade-2026-12-28T16_35': [],
  })
  const [[a, r, s], [same]] = await Promise.all([
    germanPrices(['ABJ.XETRA', 'RRU.XETRA', 'SAP.XETRA', 'ABJ.XETRA', 'SAP.US'], now),
    germanPrices(['ABJ.XETRA'], now),
  ])
  assert.deepEqual(a, {
    code: 'ABJ.XETRA',
    source: 'Deutsche Börse',
    isin: abb,
    trade: { price: 76, timestamp: Date.parse('2026-12-28T16:29:34Z') },
    auctions: [before, last].map((p) => ({ price: p.price, timestamp: Date.parse(p.tradingDateAndTime) })),
  })
  assert.deepEqual(a, same)
  assert.ok(r.issue && s.issue)
  assert.equal(paths.length, 1 + 6 * 2)
  assert.equal(new Set(paths).size, paths.length)
  assert.ok(paths.every((p) => !/pretrade|16_27|\.\.|ABJ|RRU|SAP/.test(p)))
})

test('estate: aste alle 17:35–36 di Roma, nessun riferimento da finestre ambigue o incomplete', async (t) => {
  const first = post('2026-07-07T15:35:11Z', 20)
  const second = post('2026-07-07T15:36:25Z', 21)
  feed(t, {
    'DETR-posttrade-2026-07-06T15_35': [post('2026-07-06T15:35:10Z', 19)],
    'DETR-posttrade-2026-07-07T15_35': [first, { ...first, instrumentIdentificationCode: rolls }],
    'DETR-posttrade-2026-07-07T15_36': [
      second,
      { ...second, venueOfExecution: 'XETA', instrumentIdentificationCode: sap },
    ],
    'DETR-posttrade-2026-07-07T16_35': [post('2026-07-07T16:35:05Z', 99)],
  })
  const [a, r, s] = await germanPrices(
    ['ABJ.XETRA', 'RRU.XETRA', 'SAP.XETRA'],
    Date.parse('2026-07-07T18:00Z'),
  )
  assert.ok(a.issue)
  assert.equal(r.auctions?.[0].price, 20)
  assert.equal(s.auctions?.[0].price, 21)
})

test('Frankfurt: usa la pubblicazione FRAB osservata, senza ripristinare book ritirati o invertiti', async (t) => {
  const quote = book('2026-12-28T19:20:00.724582912Z')
  const latest = book('2026-12-28T19:22:00Z')
  const paths = feed(t, {
    'DFRA-pretrade-2026-12-28T19_22': [
      { ...latest, instrumentIdentificationCode: abb, side: {} },
      {
        ...latest,
        instrumentIdentificationCode: sap,
        side: { ...latest.side, BUYI: [{ price: 19, quantity: 1 }] },
      },
    ],
    'DFRA-pretrade-2026-12-28T19_21': [],
    'DFRA-pretrade-2026-12-28T19_20': [
      quote,
      { ...quote, instrumentIdentificationCode: abb },
      { ...quote, instrumentIdentificationCode: sap },
    ],
    'DFRA-pretrade-2026-12-28T19_19': [],
    'DFRA-posttrade-2026-12-28T19_20': [
      {
        ...post('2026-12-28T19:20:30Z', 18.1, 60),
        instrumentIdentificationCode: rolls,
        venueOfExecution: 'FRAB',
        tradingSystem: 'OTHR',
      },
      {
        ...post('2026-12-28T19:20:31Z', 18.3),
        instrumentIdentificationCode: rolls,
        venueOfExecution: 'FRAB',
        tradingSystem: 'OTHR',
      },
    ],
  })
  const [r, a, s] = await germanPrices(['RRU.F', 'ABJA.F', 'SAP.F'], now)
  assert.deepEqual(r.book, { bid: 17.904, ask: 18.26, timestamp: Date.parse(quote.publicationDateAndTime) })
  assert.deepEqual(r.trade, { price: 18.1, timestamp: Date.parse('2026-12-28T19:20:30Z') })
  assert.equal(r.auctions, undefined)
  assert.ok(a.issue && s.issue)
  assert.ok(!paths.some((p) => p.includes('19_19')))
})

test('Frankfurt dopo le 21 italiane: FRAA, orari futuri o errati e file obsoleti', async (t) => {
  const paths = feed(t, {
    'DFRA-pretrade-2026-12-28T20_37': [
      { ...book('2026-12-28T20:37:01Z'), venue: 'FRAA' },
      book('2026-12-23T20:37:03Z'),
      { ...book('2026-12-28T20:37:03Z'), venue: 'XETA' },
      { ...book('2026-12-28T20:37:12Z'), instrumentIdentificationCode: sap },
    ],
    'DFRA-pretrade-2026-12-28T21_01': [],
    'DFRA-posttrade-2026-12-28T19_45': [],
  })
  const [r, s] = await germanPrices(['RRU.F', 'SAP.F'], Date.parse('2026-12-28T20:37:10Z'))
  assert.equal(r.book?.bid, 17.904)
  assert.ok(s.issue)
  assert.equal(paths.length, 4)
})

test('Xetra aperta: book CLOB, esclusi retail e prezzi d’asta intraday', async (t) => {
  const snap = {
    ...book('2026-12-28T12:12:45Z'),
    tradingSystem: 'CLOB',
    tradingSystemPhase: 'COTR',
    venue: 'XETB',
  }
  feed(t, {
    'DETR-pretrade-2026-12-28T12_12': [snap, { ...snap, tradingSystem: 'RETL', side: {} }],
    'DETR-posttrade-2026-12-28T12_12': [post('2026-12-28T12:12:08Z', 80)],
  })
  const [r, a] = await germanPrices(['RRU.XETRA', 'ABJ.XETRA'], Date.parse('2026-12-28T12:30Z'))
  assert.equal(r.book?.ask, 18.26)
  assert.ok(a.issue && !a.trade && !a.auctions)
})

test('nessun risultato parziale da gzip troncato, redirect non previsto, file troppo grande o indisponibile', async (t) => {
  const compressed = gzipSync(JSON.stringify(post('2026-12-28T16:35:47Z', 76.28)) + '\n')
  const paths = feed(t, {
    'DETR-posttrade-2026-12-28T16_35': new Response(compressed.subarray(0, -4)),
    'DETR-posttrade-2026-12-28T16_36': [],
    'DETR-posttrade-2026-12-23T16_35': new Response('', { status: 503 }),
    'DETR-posttrade-2026-12-23T16_36': new Response('', { headers: { 'content-length': '1000000000' } }),
    'DETR-posttrade-2026-12-28T16_29': Response.redirect('https://example.org/file', 301),
    'DETR-posttrade-2026-12-28T16_28': Response.redirect(bucket + 'DETR/wrong.json.gz', 302),
  })
  assert.deepEqual(await germanPrices(['NOTFOUND.F', 'SAP.DE', '3RB.F', '3RBB.F'], now), [])
  assert.equal(paths.length, 0)
  const [a] = await germanPrices(['ABJ.XETRA'], now)
  assert.ok(a.issue && !a.auctions && !a.trade)
  assert.equal(paths.filter((p) => !p.startsWith(api)).length, 1)
})

test('indice non valido o appartenente a un altro flusso: nessun download', async (t) => {
  clock += 7200000
  t.mock.method(Date, 'now', () => clock)
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.endsWith('pretrade')
      ? Response.json({
          SourcePrefix: 'DETR-pretrade',
          CurrentFiles: ['DFRA-pretrade-2026-12-28T19_20.json.gz'],
        })
      : new Response('invalid'),
  )
  const [r] = await germanPrices(['RRU.F'], now)
  assert.ok(r.issue && !r.trade && !r.book)
  assert.equal(fetch.mock.callCount(), 2)
})
