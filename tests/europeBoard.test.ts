import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '../api/market.ts'
import { cachedPair, europeDays, europeBoard } from '../server/europe.ts'
import { parseMilanFile } from '../server/milan.ts'
import { strToU8, zipSync } from 'fflate'
import { exchanges } from '../src/europe.ts'

const at = Date.parse('2026-12-29T00:01:00+01:00')
const send = (body: unknown) =>
  POST(
    new Request('https://localhost/api/market', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify(body),
    }),
  )
test('Europa · 20 piazze selezionabili, solo richieste esplicite e senza simboli privati', async (t) => {
  assert.equal(Object.keys(exchanges).length, 20)
  const env = process.env
  t.after(() => {
    process.env = env
  })
  process.env = { ...env, EODHD_API_TOKEN: 'synthetic' }
  t.mock.method(Date, 'now', () => at)
  const calls: string[] = []
  const dates: string[] = []
  const isin = 'CH0012221716'
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const u = new URL(url)
    calls.push(u.pathname)
    assert.equal(u.hostname, 'eodhd.com')
    assert.equal(options.redirect, 'error')
    assert.equal(u.searchParams.has('symbols'), false)
    assert.doesNotMatch(url, /synthetic|ABJ|CH001/)
    if (u.pathname.includes('exchange-symbol-list'))
      return Response.json(
        ['ABJ', 'ZZZ', 'ALT', 'DUP', 'INCOMPLETE'].map((Code) => ({
          Code,
          Exchange: 'XETRA',
          Type: 'Common Stock',
          Currency: 'EUR',
          Isin: Code === 'ABJ' ? isin : null,
        })),
      )
    const date = u.searchParams.get('date')!
    dates.push(date)
    if (date !== '2026-12-28' && date !== '2026-12-23') return Response.json([])
    const bar = {
      exchange_short_name: 'XETRA',
      date,
      open: 100,
      close: date === '2026-12-28' ? 105 : 100,
      volume: 0,
      adjusted_close: 900,
    }
    return Response.json([
      { ...bar, code: 'ABJ' },
      { ...bar, code: 'ALT', exchange_short_name: 'F' },
      { ...bar, code: 'ZZZ', currency: 'CHF' },
      { ...bar, code: 'DUP' },
      { ...bar, code: 'DUP' },
      { ...bar, code: 'INCOMPLETE', final: false },
    ])
  })
  const query = { action: 'europeBoard', exchange: 'XETRA' }
  for (const bad of [
    { ...query, quantity: 1 },
    { ...query, exchange: 'US' },
    { ...query, exchange: 'constructor' },
    { ...query, exchange: 'MI/../US' },
    { action: 'tradeBoard', exchange: 'LSE' },
  ])
    assert.equal((await send(bad)).status, 400)
  assert.equal(calls.length, 0)
  assert.equal((await send({ ...query, exchange: 'MI' })).status, 422)
  const directory = await (await send({ ...query, action: 'europeCatalog' })).json()
  assert.equal(directory.rows[0].isin, isin)
  assert.equal(directory.rows[0].close, undefined)
  assert.deepEqual(calls, ['/api/exchange-symbol-list/XETRA'])
  const data = await (await send(query)).json()
  assert.ok(data.catalog.includes(isin))
  assert.equal(data.rows.length, 5)
  assert.equal(data.rows[0].volume, 0)
  assert.equal(data.rows[0].close, 105)
  assert.equal(data.rows[0].previous, 100)
  assert.equal(data.prior, '2026-12-23')
  assert.deepEqual(dates, ['2026-12-28', '2026-12-23'])
  for (const r of data.rows.slice(1)) assert.equal(r.close, null)
  assert.equal(cachedPair('ABJ.XETRA', 'CH0038863350', at), undefined)
  assert.equal(cachedPair('ABJ.XETRA', isin, at + 901000), undefined)
  const res = await send({ action: 'sessionGroup', trade: false, codes: ['ABJ.XETRA'] })
  assert.deepEqual((await res.json())[0].bars, [
    { date: '2026-12-23', close: 100, isin },
    { date: '2026-12-28', close: 105, isin },
  ])
  assert.equal(calls.length, 3)
})

test('Europa · calendario distinto per listino, festivo bancario, fuso ed entrata in asta', async (t) => {
  const env = process.env
  t.after(() => {
    process.env = env
  })
  process.env = { ...env, EODHD_API_TOKEN: 'synthetic' }
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(new URL(url).pathname, '/api/v2/exchange-details/LSE')
    return Response.json({
      data: {
        Code: 'LSE',
        Timezone: 'Europe/London',
        TradingHours: { Close: '16:30:00' },
        ExchangeHolidays: {
          '2026-12-24': { Type: 'EarlyClose', EarlyClose: '12:30:00' },
          '2026-12-25': { Type: 'Official' },
          '2026-12-28': { Type: 'Bank' },
        },
      },
    })
  })
  const date = '2026-12-28'
  assert.deepEqual(await europeDays('MI', at), { date, prior: '2026-12-23' })
  assert.deepEqual(await europeDays('AS', at), { date, prior: '2026-12-24' })
  assert.deepEqual(await europeDays('LSE', at), { date: '2026-12-24', prior: '2026-12-23' })
  const early = Date.parse('2026-12-24T13:30:00+01:00')
  assert.equal((await europeDays('LSE', early - 1)).date, '2026-12-23')
  assert.equal((await europeDays('LSE', early)).date, '2026-12-24')
  assert.equal((await europeDays('AS', Date.parse('2026-12-28T11:00:00+01:00'))).date, '2026-12-24')
})

test('Europa · il rollback automatico del fornitore non diventa un confronto di seduta', async (t) => {
  const env = process.env
  t.after(() => {
    process.env = env
  })
  process.env = { ...env, EODHD_API_TOKEN: 'synthetic' }
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const u = new URL(url)
    if (u.pathname.includes('symbol-list'))
      return Response.json([{ Code: 'ASML', Exchange: 'AS', Type: 'Common Stock', Currency: 'EUR' }])
    const date = u.searchParams.get('date')
    return Response.json([
      {
        code: 'ASML',
        exchange_short_name: 'AS',
        date: date === '2026-12-24' ? '2026-12-23' : date,
        close: 100,
      },
    ])
  })
  const board = await europeBoard('AS', at)
  assert.equal(board.rows[0].close, 100)
  assert.equal(board.rows[0].previous, null)
  assert.match(board.issues[0], /2026-12-24.*2026-12-23/)
})

test('Milano · prima della riapertura il riferimento effettivo oltre cinque giorni non scade a mezzanotte', () => {
  const columns = [
    'TradingDateTime',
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
    'Venue',
    'MissingPrice',
    'MmtContingentTransactionIndicator',
    'x',
    'y',
    'z',
    'p',
    'q',
    'r',
  ]
  const cells = [
    '2026-12-23T14:00:00Z',
    'CH0038863350',
    '94',
    '10',
    'MONE',
    'EUR',
    '1',
    '-',
    '-',
    '-',
    '-',
    'BGEM',
    '',
    '-',
    '',
    '',
    '',
    '',
    '',
    '',
  ]
  const file = Buffer.from(
    zipSync({
      'Trades_Equities.csv': strToU8('Euronext\n' + columns.join(',') + '\n"' + cells.join('","') + '"'),
    }),
  )
  assert.equal(parseMilanFile(file, at).get('1NESN.MI')?.price, 94)
  assert.equal(parseMilanFile(file, at + 10 * 3600000).size, 0)
})
