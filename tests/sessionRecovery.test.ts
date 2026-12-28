import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { feedMapping } from '../src/market.ts'
import { sessionDates, sessionReport, withSession } from '../src/session.ts'
import { recoverSession } from '../src/sessionRecovery.ts'
import { eulerDirectory } from '../server/directory.ts'
import { eulerSession, eulerTrade } from '../server/eulerpool.ts'
import { eodSession, sessionFx, sessionQuote } from '../server/eod.ts'
import { POST } from '../api/market.ts'

const now = Date.parse('2026-12-28T18:24:00Z')
const date = '2026-12-28'
const book = makeBook(
  readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price
PRY;Prysmian;BIT;Industria;EUR;1;70;90
1ABB;ABB;BIT;Industria;EUR;1;70;90
RR;Rolls-Royce Holdings;F;Industria;EUR;1;70;90
IBE;Iberdrola;BME;Energia;EUR;1;70;90
SAP;SAP;ETR;Tech;EUR;1;70;90
SIE;Siemens;ETR;Industria;EUR;1;70;90
ENR;Siemens Energy;ETR;Energia;EUR;1;70;90
ASML;ASML;AMS;Tech;EUR;1;70;90
ENGIE;Engie;EPA;Energia;EUR;1;70;90
HO;Thales;EPA;Industria;EUR;1;70;90
HSBC;HSBC;NYSE;Bank;USD;1;70;90
AMD;AMD;NASDAQ;Tech;USD;1;70;90`),
  1.1,
  '2026-12-01',
  '2026-12-01',
  false,
)
const stats = analyze(book)
const mapping = feedMapping(book)
const positions = new Map(stats.rows.map((row) => [mapping[row.id], row]))
const request = {
  positions,
  eod: true,
  euler: true,
  ticks: [],
  needFx: true,
  signal: new AbortController().signal,
}
const tick = (code: string) => ({
  code,
  timestamp: now - 60000,
  price: 102,
  previous: null,
  session: 'open',
  source: 'Cboe 1m',
})
const item = (code: string) => eulerDirectory(code.split('.')[1]).get(code)!
const prior = (code: string) => (/\.(MI|F|XETRA)$/.test(code) ? '2026-12-23' : '2026-12-24')
function series(code: string, euler: boolean) {
  const meta = euler ? { source: 'Eulerpool' as const, isin: item(code).isin } : {}
  return [
    { ...meta, date: prior(code), close: 100 },
    { ...meta, date, close: 102 },
  ]
}
function mock(t: TestContext, respond: (url: string, init: RequestInit) => Response) {
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => respond(url, init))
}
test('Francoforte e Xetra hanno orari diversi, anche dopo Natale', () => {
  assert.deepEqual(sessionDates('RRU.F', now), { date, live: true, prior: '2026-12-23' })
  assert.equal(sessionDates('RRU.F', Date.parse(date + 'T07:05Z')).live, true)
  assert.equal(sessionDates('RRU.F', Date.parse(date + 'T21:00Z')).live, false)
  assert.equal(sessionDates('SIE.XETRA', now).live, false)
  assert.equal(sessionDates('RRU.F', Date.parse('2026-12-30T13:01Z')).live, false)
  assert.equal(sessionDates('IBE.MC', now).prior, '2026-12-24')
})
test('12 sedi: recupero selettivo UE/USA, scambio serale su XFRA e cambio anche a flusso spento', async (t) => {
  const calls: string[][] = []
  mock(t, (url, init) => {
    const { action, codes, trade } = JSON.parse(String(init.body))
    assert.doesNotMatch(String(init.body), /quantity|cost|isin|price|name/)
    if (url === '/api/minutes') {
      assert.deepEqual(codes.sort(), ['AMD.US', 'HSBC.US', 'RRU.F'])
      return Response.json({ quotes: ['AMD.US', 'HSBC.US'].map(tick), issue: '' })
    }
    if (action === 'sessionFx') return Response.json({ rate: 1.25, timestamp: now })
    if (action === 'officialSession') {
      assert.deepEqual(codes.sort(), [...positions.keys()].filter((k) => /\.(MI|XETRA|F)$/.test(k)).sort())
      return Response.json({
        prices: codes.map((code: string) => ({
          code,
          isin: item(code).isin,
          source: code.endsWith('.MI') ? 'Euronext' : 'Deutsche Börse',
        })),
        issues: [],
      })
    }
    const euler = action === 'eulerSessionGroup'
    calls.push([action, trade ? 'trade' : 'bars', ...codes])
    assert.ok(codes.length <= 5)
    return Response.json(
      codes.map((code: string) => {
        if (trade) return { code, tick: { ...tick(code), source: 'Eulerpool', isin: item(code).isin } }
        if (euler && code === 'IBE.MC') return { code, bars: series(code, true).slice(0, 1) }
        if (!euler && code === 'HSBC.US') return { code, status: 404, issue: 'EODHD · titolo assente' }
        return { code, bars: series(code, euler) }
      }),
    )
  })
  const data = await recoverSession(request)
  const r = sessionReport(book, stats, mapping, data, now)
  assert.equal(r.moves.size, 12)
  assert.equal(r.amount, 23.2)
  assert.equal(r.partial, null)
  assert.equal(r.moves.get('BIT:1ABB')?.source, 'Chiusura Eulerpool')
  assert.equal(r.moves.get('BME:IBE')?.source, 'Chiusura EODHD')
  assert.equal(r.moves.get('F:RR')?.at, now - 60000)
  assert.equal(data.bars['RRU.F'].length, 1)
  assert.deepEqual(calls[0], ['eulerSessionGroup', 'trade', 'RRU.F'])
  assert.deepEqual(
    calls
      .filter((c) => c[0] === 'sessionGroup')
      .flatMap((c) => c.slice(2))
      .sort(),
    ['AMD.US', 'HSBC.US', 'IBE.MC'],
  )
  const overlay = withSession(stats, r)
  assert.equal(overlay.day, r.amount)
  assert.equal(overlay.nav, stats.nav)
  assert.equal(overlay.pl, stats.pl)
  assert.ok(overlay.rows.every((s) => s.price === 90 && s.dayEUR != null))
  assert.equal(sessionReport(book, stats, mapping, data, now + 900001).amount, null)
})
test('la candela provvisoria e il 404 restano associati a PRY; niente somma con importi mancanti', async (t) => {
  mock(t, (_, init) => {
    const { action, codes } = JSON.parse(String(init.body))
    if (action === 'officialSession')
      return Response.json({
        prices: codes.map((code: string) => ({
          code,
          isin: item(code).isin,
          source: 'Euronext',
          trade: { price: 105, timestamp: Date.parse(date + 'T16:35:21Z') },
        })),
        issues: [],
      })
    return Response.json(
      codes.map((code: string) => {
        if (action === 'sessionGroup') return { code, issue: 'EODHD · strumento assente', status: 404 }
        const bars = series(code, true)
        return {
          code,
          bars: code === 'PRY.MI' ? [bars[0], { ...bars[1], close: null, indicative: 102 }] : bars,
        }
      }),
    )
  })
  const data = await recoverSession({
    ...request,
    positions: new Map([...positions].slice(0, 2)),
    needFx: false,
  })
  const r = sessionReport(book, stats, mapping, data, now)
  assert.equal(r.amount, null)
  assert.deepEqual(r.partial, { count: 1, amount: 2 })
  assert.equal(r.provisional.get('BIT:PRY')?.price, 102)
  assert.equal(r.observations.get('BIT:PRY')?.trade?.price, 105)
  assert.match(data.issues['PRY.MI'], /Eulerpool.*EODHD/)
  assert.equal(data.issues['1ABB.MI'], undefined)
  const mixed = [series('1ABB.MI', true)[0], series('1ABB.MI', false)[1]]
  assert.equal(
    sessionReport(book, stats, mapping, { bars: { '1ABB.MI': mixed }, ticks: [] }, now).moves.size,
    0,
  )
})
test('quota EODHD al minuto non spegne Eulerpool; il rifiuto della web app ferma tutto', async (t) => {
  let deny = false
  const actions: string[] = []
  mock(t, (url, init) => {
    actions.push(JSON.parse(String(init.body)).action ?? 'minutes')
    if (deny) return new Response(null, { status: 403 })
    if (actions.at(-1) === 'officialSession') return Response.json({ prices: [], issues: [] })
    return Response.json(url === '/api/minutes' ? { quotes: [], issue: 'quota', paused: true } : [])
  })
  const result = await recoverSession(request)
  assert.match(result.issue, /quota/)
  assert.ok(actions.slice(1, -1).every((a) => a === 'eulerSessionGroup'))
  assert.equal(actions.at(-1), 'officialSession')
  assert.ok(actions.length > 1)
  deny = true
  actions.length = 0
  await recoverSession(request)
  assert.deepEqual(actions, ['minutes'])
})
test('risposte native: ISIN, valuta, finalità, date duplicate, età e simbolo del cambio', async (t) => {
  const env = process.env
  process.env = { EULERPOOL_API_TOKEN: 'synthetic', EODHD_API_TOKEN: 'synthetic' }
  t.after(() => {
    process.env = env
  })
  const bar = { date, currency: 'EUR', close: 102, adjusted_close: 9, final: true }
  let payload: unknown = [bar]
  mock(t, () => Response.json(payload))
  assert.equal((await eulerSession('PRY.MI'))[0].close, 102)
  payload = [{ ...bar, final: false }]
  assert.equal((await eulerSession('PRY.MI'))[0].indicative, 102)
  payload = [{ ...bar, isin: item('PRY.MI').isin }]
  await assert.rejects(eulerSession('1ABB.MI'), /ISIN/)
  payload = [bar, bar]
  assert.equal((await eodSession('PRY.MI'))[0].close, null)
  payload = [{ ...bar, currency: 'CHF' }]
  assert.equal((await eodSession('1ABB.MI'))[0].close, null)
  payload = {
    source: 'eulerpool-realtime',
    ticker: 'RRU.F',
    currency: 'EUR',
    price: 102,
    timestamp: now / 1000,
  }
  assert.equal((await eulerTrade('RRU.F')).session, 'open')
  const quote = { code: 'EURUSD.FOREX', close: 1.25, timestamp: now / 1000 }
  payload = { ...quote, code: 'USDEUR.FOREX' }
  await assert.rejects(sessionFx())
  payload = { ...quote, timestamp: now / 1000 - 901 }
  await assert.rejects(sessionFx())
  payload = quote
  assert.deepEqual(await sessionFx(), { rate: 1.25, timestamp: now })
  payload = { ...quote, code: 'RRU.F', timestamp: now / 1000 - 901 }
  assert.equal(await sessionQuote('RRU.F'), null)
})

test('gruppi privati: limiti, identificazione della sede e 404 isolato senza dettagli sensibili', async (t) => {
  const env = process.env
  process.env = { ...env, EODHD_API_TOKEN: 'synthetic' }
  t.after(() => {
    process.env = env
  })
  let calls = 0
  mock(t, (url) => {
    calls++
    if (url.includes('1ABB.MI')) return new Response('upstream-private', { status: 404 })
    return Response.json(series('PRY.MI', false))
  })
  const send = (codes: string[], extra = {}, site = 'same-origin') =>
    POST(
      new Request('http://localhost/api/market', {
        method: 'POST',
        headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'sessionGroup', codes, trade: false, ...extra }),
      }),
    )
  assert.equal((await send(['PRY.MI'], {}, 'cross-site')).status, 403)
  for (const invalid of [[], ['PRY.MI', 'PRY.MI'], ['PRY.INVALID'], [...positions.keys()].slice(0, 6)])
    assert.equal((await send(invalid)).status, 400)
  assert.equal((await send(['PRY.MI'], { quantity: 3 })).status, 400)
  assert.equal(calls, 0)
  const response = await send(['PRY.MI', '1ABB.MI'])
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body[0].isin, 'IT0004176001')
  assert.equal(body[0].bars.length, 2)
  assert.equal(body[1].status, 404)
  assert.equal(body[1].isin, 'CH0012221716')
  assert.doesNotMatch(JSON.stringify(body), /synthetic|upstream-private/)
  assert.equal(calls, 2)
})

test('un conflitto fra ISIN locale e sede non viene aggirato cambiando fonte', async (t) => {
  let calls = 0
  const code = 'PRY.MI'
  const row = { ...positions.get(code)!, isin: item('1ABB.MI').isin }
  mock(t, () => {
    calls++
    return Response.json([{ code, isin: item(code).isin, bars: series(code, true) }])
  })
  const result = await recoverSession({ ...request, positions: new Map([[code, row]]), needFx: false })
  assert.equal(calls, 1)
  const report = sessionReport(
    book,
    stats,
    mapping,
    { ...result, bars: { [code]: series(code, false) } },
    now,
  )
  assert.match(report.gaps.get(row.id)!, /ISIN/)
  assert.equal(report.moves.size, 0)
})
