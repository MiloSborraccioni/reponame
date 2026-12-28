import assert from 'node:assert/strict'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { marketQuery } from '../server/eod.ts'
import { milanBoard, parseMilanFile } from '../server/milan.ts'
import { milanDirectory, searchDirectory } from '../server/directory.ts'
import { analyze, makeBook } from '../src/book.ts'
import { feedMapping, markedBook, type Quote } from '../src/market.ts'
import type { Coverage } from '../src/coverage.ts'

const enel = 'IT0003128367'
const abb = 'CH0012221716'
const now = Date.now()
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
  assert.equal(new Set(board.items.map((item) => item.isin)).size, board.items.length)
  assert.equal(new Set(board.items.map((item) => item.symbol)).size, board.items.length)
  assert.equal(searchDirectory('1ABB', 0, '380', 'XMIL').items[0]?.isin, abb)
  assert.equal(searchDirectory('1NESN', 0, '380', 'XMIL').items[0]?.isin, 'CH0038863350')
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

test('quote Euronext, verifica e listino condividono un unico file senza dati personali o chiavi', async (t) => {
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
      return new Response(file(trade()))
    }
    if (url.includes('/real-time/OTHER.PA'))
      return Response.json({ code: 'OTHER.PA', timestamp: now / 1000, close: 12 })
    return new Response(null, { status: 404 })
  })
  const [board, raw, check] = await Promise.all([
    milanBoard(true),
    marketQuery({ action: 'quotes', codes: ['ENEL.MI', 'OTHER.PA'] }),
    marketQuery({ action: 'coverage', code: 'ENEL.MI' }),
  ])
  assert.deepEqual(calls, [
    'https://marketdata.euronext.com/data-reporting-service/trades-file/download/EQUITIES/SINCE_PREVIOUS_TRADING_DAY/MIL',
  ])
  assert.equal(requests[0].headers, undefined)
  assert.equal(requests[0].body, undefined)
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
