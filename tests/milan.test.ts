import assert from 'node:assert/strict'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { marketQuery } from '../server/eod.ts'
import {
  milanBoard,
  milanListing,
  milanPrices,
  milanSegment,
  parseMilanFile,
  tradeBoard,
} from '../server/milan.ts'
import { milanDirectory, searchDirectory } from '../server/directory.ts'
import { analyze, makeBook } from '../src/book.ts'
import { feedMapping, markedBook, type Quote } from '../src/market.ts'
import type { Coverage } from '../src/coverage.ts'

const enel = 'IT0003128367'
const abb = 'CH0012221716'
const pry = 'IT0004176001'
const nestle = 'CH0038863350'
const now = Date.parse('2026-12-22T14:00Z')
const endpoint = 'https://marketdata.euronext.com/data-reporting-service/trades-file/download/EQUITIES'
const current = `${endpoint}/CURRENT_TRADING_DAY/MIL`
const previous = `${endpoint}/PREVIOUS_TRADING_DAY/MIL`
const iso = (offset: number) => new Date(now - offset).toISOString()
const columns = [
  'TradingDateTime',
  'PublicationDateTime',
  'MifidInstrumentID',
  'MifidPrice',
  'MifidQuantity',
  'MifidPriceNotation',
  'MifidCurrency',
  'MmtMarketMechanism',
  'MmtNegotiationIndicator',
  'MmtModificationIndicator',
  'MmtBenchMarkIndicator',
  'MmtContributionToPrice',
  'MmtAlgorithmicIndicator',
  'MmtPublicationMode',
  'Venue',
  'ThirdCountryTradingVenueExecution',
  'TradeUniqueIdentifier',
  'MissingPrice',
  'MmtContingentTransactionIndicator',
  'VenueOfPublication',
]
function trade(fields: Record<string, string> = {}) {
  const values: Record<string, string> = {
    TradingDateTime: iso(3600000),
    MifidInstrumentID: enel,
    MifidPrice: '10.25',
    MifidQuantity: '30',
    MifidPriceNotation: 'MONE',
    MifidCurrency: 'EUR',
    MmtMarketMechanism: '1',
    Venue: 'MTAA',
    MissingPrice: '',
    ...fields,
  }
  return columns.map((name) => `"${values[name] ?? '-'}"`).join(',')
}
const file = (...rows: string[]) =>
  Buffer.from(
    zipSync({
      'Trades_Equities.csv': strToU8(['Euronext', columns.join(','), ...rows].join('\r\n')),
    }),
  )

test('Milano: catalogo senza rete, un solo ISIN per codice e GEM separato da Zurigo', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', () => assert.fail())
  const board = await milanBoard(false)
  assert.equal(board.status, 'catalog')
  assert.ok(board.items.length > 400)
  assert.ok(
    board.items.every((item) => item.currency === 'EUR' && item.isin && item.mic === 'XMIL' && !item.quote),
  )
  assert.equal(new Set(board.items.map((item) => item.symbol)).size, board.items.length)
  assert.equal(searchDirectory('1ABB', 0, '380', 'XMIL').items[0]?.isin, abb)
  assert.equal(searchDirectory('1NESN', 0, '380', 'XMIL').items[0]?.isin, nestle)
  assert.equal(board.items.find((item) => item.symbol === 'PRY.MI')?.isin, pry)
  assert.deepEqual(await milanPrices(['NESN.SW', 'PRY.F', 'UNKNOWN.MI'], now), [])
  assert.equal(mock.mock.callCount(), 0)
  assert.equal(marketQuery({ action: 'milan', prices: 'yes' }), null)
})

test('ultimo scambio ordinario in EUR: scarta prezzi obsoleti, sedi alternative e operazioni non valide', () => {
  const bad: Record<string, string>[] = [
    { Venue: 'BGEM' },
    { Venue: 'ETLX' },
    { MifidCurrency: 'CHF' },
    { MifidPriceNotation: 'PERC' },
    { MmtMarketMechanism: '3' },
    { MmtBenchMarkIndicator: 'RFPT' },
    { MmtContributionToPrice: 'NPFT' },
    { MissingPrice: 'PNDG' },
    { MifidQuantity: '0' },
    { MifidPrice: '-1' },
    { MifidPrice: 'NaN' },
    { TradingDateTime: iso(-1000) },
    { TradingDateTime: iso(6 * 86400000) },
  ]
  for (const override of bad) assert.equal(parseMilanFile(file(trade(override)), now).size, 0)
  const data = file(
    trade(),
    trade({ TradingDateTime: iso(4000000), MifidPrice: '1.20' }),
    trade({ MifidInstrumentID: abb, Venue: 'BGEM', MifidPrice: '44.50' }),
    trade({ MifidInstrumentID: abb, Venue: 'MTAA', MifidPrice: '55' }),
    trade({ MifidInstrumentID: 'CH0038863350', Venue: 'BGEM', MifidPrice: '10' }),
    trade({ MifidInstrumentID: 'CH0038863350', Venue: 'MTAA', MifidPrice: '11' }),
  )
  const quotes = parseMilanFile(data, now)
  assert.equal(quotes.get('ENEL.MI')?.price, 10.25)
  assert.equal(quotes.get('1ABB.MI')?.price, 44.5)
  assert.equal(quotes.get('1ABB.MI')?.segment, 'BGEM')
  assert.equal(quotes.get('1NESN.MI')?.price, 10)
  assert.equal(parseMilanFile(file(trade(), trade({ MmtModificationIndicator: 'CANC' })), now).size, 0)
  assert.equal(parseMilanFile(file(trade(), trade({ Venue: 'EXGM' })), now).size, 0)
  assert.throws(() => parseMilanFile(data.subarray(0, -1), now))
  assert.throws(() => parseMilanFile(file('incomplete'), now))
  const crc = data.readUInt32LE(data.length - 6) + 16
  data[crc] ^= 1
  assert.throws(() => parseMilanFile(data, now))
})

test('quote, verifica, seduta e listino condividono due file senza dati personali o chiavi', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const env = { ...process.env }
  t.after(() => {
    process.env = env
  })
  process.env.EODHD_API_TOKEN = 'fixture'
  const calls: string[] = []
  const requests: RequestInit[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (new URL(url).host === 'marketdata.euronext.com') {
      calls.push(url)
      requests.push(init)
      return new Response(file(url === current ? trade() : trade({ TradingDateTime: iso(86400000) })))
    }
    if (url.includes('/real-time/OTHER.PA'))
      return Response.json({ code: 'OTHER.PA', timestamp: now / 1000, close: 12 })
    return new Response(null, { status: 404 })
  })
  const [board, raw, check, official] = await Promise.all([
    milanBoard(true),
    marketQuery({ action: 'quotes', codes: ['ENEL.MI', 'OTHER.PA'] }),
    marketQuery({ action: 'coverage', code: 'ENEL.MI' }),
    milanPrices(['ENEL.MI', 'ENEL.MI'], now),
  ])
  assert.equal(await milanSegment('ENEL.MI', enel, now), 'MTAA')
  assert.equal(await milanSegment('ENEL.MI', pry, now), undefined)
  assert.deepEqual(calls, [current, previous])
  for (const request of requests) {
    assert.equal(request.headers, undefined)
    assert.equal(request.body, undefined)
    assert.equal(request.redirect, 'error')
    assert.ok(request.signal instanceof AbortSignal)
  }
  assert.deepEqual(official, [
    {
      code: 'ENEL.MI',
      isin: enel,
      source: 'Euronext',
      trade: { price: 10.25, timestamp: now - 3600000 },
      priorTrade: { price: 10.25, timestamp: now - 86400000 },
    },
  ])
  const prices = raw as Quote[]
  const coverage = check as Coverage
  assert.equal(coverage.quote, null)
  assert.equal(coverage.listing, null)
  assert.equal(coverage.milan?.quote?.price, 10.25)
  assert.deepEqual(prices[0], coverage.milan?.quote)
  assert.equal(prices[1].code, 'OTHER.PA')
  assert.equal(board.status, 'ok')
  assert.equal(board.items.length, milanDirectory().length)
  assert.equal(board.items.filter((x) => x.quote).length, 1)
  const book = makeBook(
    [
      {
        symbol: 'ENEL',
        name: 'Enel',
        exchange: 'BIT',
        currency: 'EUR',
        quantity: 2,
        price: 8,
        cost: 7,
        sector: 'Utilities',
      },
    ],
    1,
    '',
  )
  assert.equal(markedBook(book, feedMapping(book), prices, now), null)
  const open = Date.parse('2026-01-07T15:30Z')
  const recent = prices.map((q) => ({ ...q, timestamp: open - 10 * 60_000 }))
  const overlay = markedBook(book, feedMapping(book), recent, open)!
  assert.equal(analyze(overlay).nav, 20.5)
  assert.equal(analyze(overlay).day, null)
  assert.equal(analyze(book).nav, 16)
  book.stocks[0].isin = abb
  assert.equal(markedBook(book, feedMapping(book), recent, open), null)
})

test('Euronext · ISIN, MIC e valuta devono coincidere anche fra sedi dello stesso gruppo', () => {
  const france = { MifidInstrumentID: 'FR0010208488', Venue: 'XPAR' }
  const data = file(
    trade(france),
    trade({ ...france, Venue: 'XAMS', MifidPrice: '120', TradingDateTime: iso(1000) }),
    trade({ ...france, MifidCurrency: 'USD', MifidPrice: '150', TradingDateTime: iso(500) }),
  )
  assert.equal(parseMilanFile(data, now, 'PA').get('ENGI.PA')?.price, 10.25)
  assert.equal(parseMilanFile(data, now, 'MI').size, 0)
})

test('scambi per ISIN e segmento anche con duplicati; archivio precedente corrotto', async (t) => {
  const at = Date.parse('2026-12-28T20:00Z')
  t.mock.method(Date, 'now', () => at)
  const catalog = milanDirectory()
  const length = catalog.length
  t.after(() => {
    catalog.length = length
  })
  const milan = catalog.find((item) => item.symbol === 'PRY.MI')!
  const gem = catalog.find((item) => item.symbol === '1NESN.MI')!
  catalog.push({ ...milan }, { ...gem, symbol: 'NESN.MI' })
  const data = file(
    trade({ MifidInstrumentID: pry, TradingDateTime: '2026-12-28T16:35:21.899Z', MifidPrice: '106.15' }),
    trade({
      MifidInstrumentID: nestle,
      Venue: 'BGEM',
      TradingDateTime: '2026-12-28T15:41:32.052Z',
      MifidPrice: '94.75',
    }),
    trade({ MifidInstrumentID: nestle, TradingDateTime: '2026-12-28T16:00:00Z', MifidPrice: '100' }),
  )
  t.mock.method(
    globalThis,
    'fetch',
    async (url: string) => new Response(url === current ? data : 'truncated'),
  )
  const prices = await milanPrices(['PRY.MI', '1NESN.MI', 'NESN.SW'], at)
  assert.deepEqual(prices, [
    {
      code: 'PRY.MI',
      isin: pry,
      source: 'Euronext',
      trade: { price: 106.15, timestamp: Date.parse('2026-12-28T16:35:21.899Z') },
    },
    {
      code: '1NESN.MI',
      isin: nestle,
      source: 'Euronext',
      trade: { price: 94.75, timestamp: Date.parse('2026-12-28T15:41:32.052Z') },
    },
  ])
  assert.equal((await milanBoard(true)).status, 'ok')
  assert.equal((await milanListing('1NESN.MI'))?.quote?.price, 94.75)
  catalog.push({ ...milan, symbol: 'AMBIGUOUS.MI' })
  assert.equal(parseMilanFile(data, at).has('PRY.MI'), false)
})

test('errore sul file corrente: listino datato, nessuna sostituzione nella seduta e retry separati', async (t) => {
  let clock = Date.parse('2026-12-28T21:00Z')
  t.mock.method(Date, 'now', () => clock)
  const old = '2026-12-23T16:36:05.381Z'
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    if (url === previous) return new Response(file(trade({ TradingDateTime: old })))
    if (calls.length === 1) return new Response(null, { status: 503 })
    return new Response(file(trade({ TradingDateTime: '2026-12-28T16:00:00Z', MifidPrice: '11' })))
  })
  const board = await milanBoard(true)
  const listing = await milanListing('ENEL.MI')
  assert.equal(board.status, 'ok')
  assert.equal(listing?.unavailable, false)
  assert.equal(listing?.quote?.timestamp, Date.parse(old))
  assert.deepEqual(board.items.find((item) => item.symbol === 'ENEL.MI')?.quote, listing?.quote)
  const [missing] = await milanPrices(['ENEL.MI'], clock)
  assert.equal(missing.trade, undefined)
  assert.equal(missing.noTradeDate, undefined)
  assert.match(missing.issue!, /2026-12-28/)
  assert.deepEqual(calls, [current, previous])
  clock += 30_000
  assert.equal((await milanPrices(['ENEL.MI'], clock))[0].trade?.price, 11)
  clock += 59_000
  assert.equal((await milanListing('ENEL.MI'))?.quote?.price, 11)
  assert.deepEqual(calls, [current, previous, current])
  clock += 1000
  await milanBoard(true)
  assert.deepEqual(calls, [current, previous, current, current])
})

test('la prima verifica a listino chiuso ignora la cache intraday e rileva un ritiro', async (t) => {
  const closing = Date.parse('2026-12-16T16:30Z')
  let live = true
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === previous) return new Response(file())
    const stamp = { TradingDateTime: '2026-12-16T16:10:00Z' }
    return new Response(file(trade({ ...stamp, MifidInstrumentID: pry }), ...(live ? [trade(stamp)] : [])))
  })
  assert.ok((await milanPrices(['ENEL.MI'], closing - 1000))[0].trade)
  live = false
  const [missing] = await milanPrices(['ENEL.MI'], closing + 1000)
  assert.equal(missing.trade, undefined)
  assert.equal(missing.noTradeDate, '2026-12-16')
})

test('prima dell’apertura vale la data della seduta, non il nome del file', async (t) => {
  const at = Date.parse('2026-12-29T06:00Z')
  t.mock.method(
    globalThis,
    'fetch',
    async (url: string) =>
      new Response(url === previous ? file(trade({ TradingDateTime: '2026-12-28T16:00:00Z' })) : file()),
  )
  const [price] = await milanPrices(['ENEL.MI'], at)
  assert.equal(price.trade?.timestamp, Date.parse('2026-12-28T16:00:00Z'))
  const [open] = await milanPrices(['ENEL.MI'], at + 3 * 3600000)
  assert.equal(open.trade, undefined)
})

test('Milano: rotazione notturna con CURRENT 404, PREVIOUS vecchio e cache solo della seduta chiusa', async (t) => {
  const at = Date.parse('2026-12-15T20:00Z')
  let mode = 'closed'
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === previous) return new Response(file(trade({ TradingDateTime: '2026-12-14T16:35:00Z' })))
    if (mode === 'closed') return new Response(file(trade({ TradingDateTime: '2026-12-15T16:35:00Z' })))
    return mode === 'rotation' ? new Response(null, { status: 404 }) : new Response(file())
  })
  await tradeBoard('MI', at)
  mode = 'rotation'
  const morning = at + 5 * 3600_000
  const snapshot = await tradeBoard('MI', morning)
  assert.match(snapshot.issues.join(), /memoria/)
  const row = snapshot.rows.find((r) => r.code === 'ENEL.MI')!
  assert.equal(row.segment, 'MTAA')
  assert.equal(row.trade?.price, 10.25)
  assert.equal(row.close, null)
  assert.equal(snapshot.rows.find((r) => r.code === '1NESN.MI')?.segment, 'BGEM')
  mode = 'replaced'
  assert.equal(
    (await tradeBoard('MI', morning + 31_000)).rows.some((r) => r.trade),
    false,
  )
  mode = 'rotation'
  assert.equal(
    (await tradeBoard('MI', morning + 9 * 3600_000)).rows.some((r) => r.trade),
    false,
  )
})

test('entrambi i file non disponibili: il catalogo resta consultabile', async (t) => {
  const at = Date.parse('2026-12-30T10:00Z')
  t.mock.method(Date, 'now', () => at)
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('offline')
  })
  const board = await milanBoard(true)
  assert.equal(board.status, 'unavailable')
  assert.equal(board.items.length, milanDirectory().length)
  assert.equal((await milanListing('PRY.MI'))?.unavailable, true)
  const [price] = await milanPrices(['PRY.MI'], at)
  assert.equal(price.trade, undefined)
  assert.match(price.issue!, /non disponibili/)
  assert.equal(fetch.mock.callCount(), 2)
})

test('SIX · non deduce il MIC di Milano da un altro segmento o da un ticker senza scambi', async (t) => {
  const at = Date.parse('2026-12-17T18:00Z')
  t.mock.method(
    globalThis,
    'fetch',
    async (url: string) =>
      new Response(
        file(
          trade({
            TradingDateTime: url === current ? '2026-12-17T16:00:00Z' : '2026-12-16T16:00:00Z',
            Venue: url === current ? 'MTAA' : 'EXGM',
          }),
        ),
      ),
  )
  assert.equal(await milanSegment('ENEL.MI', enel, at), undefined)
  assert.equal(await milanSegment('PRY.MI', pry, at), undefined)
})
