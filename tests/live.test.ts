import { EventEmitter } from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import type WebSocket from 'ws'
import { POST } from '../api/live.ts'
import { liveResponse } from '../server/live.ts'
import { allowedCodes, euroDollar, freshFx, recentTicks, tradeFor, wireSymbol } from '../src/liveData.ts'
import { analyze, makeBook } from '../src/book.ts'
import { markedBook } from '../src/market.ts'

test('diretta privata: consenso limitato ai codici, richieste non valide non aprono socket', async (t) => {
  const old = process.env
  process.env = { ...old, EODHD_API_TOKEN: 'fixture' }
  t.after(() => {
    process.env = old
  })
  const send = (body: unknown, site = 'same-origin') =>
    POST(
      new Request('http://localhost/api/live', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', 'sec-fetch-site': site },
      }),
    )
  assert.equal((await send({ codes: ['ABC.MI'] }, 'cross-site')).status, 403)
  for (const input of [
    { codes: ['ABC.MI'], amount: 1 },
    { codes: ['ABC.MI', 'ABC.MI'] },
    { codes: ['/'] },
    { codes: [] },
  ])
    assert.equal((await send(input)).status, 400)
  delete process.env.EODHD_API_TOKEN
  assert.equal((await send({ codes: ['ABC.MI'] })).status, 503)
})
test('scambi: controlli di sede, seduta, data, sequenza e P/L', () => {
  const now = Date.parse('2026-01-07T15:30Z')
  const symbols = new Map([
    ['PRY.MI', 'PRY.MI'],
    ['AAPL', 'AAPL.US'],
  ])
  const row = { s: 'PRY.MI', p: 67, t: now, ms: 'open' }
  const valid = tradeFor(symbols, row, now)!
  assert.equal(wireSymbol('AAPL.US'), 'AAPL')
  assert.equal(wireSymbol('PRY.MI'), 'PRY.MI')
  for (const patch of [
    { s: 'PRY' },
    { p: 0 },
    { t: now - 900001 },
    { t: now + 5000 },
    { ms: 'closed' },
    { ms: 'extended-hours' },
  ])
    assert.equal(tradeFor(symbols, { ...row, ...patch }, now), undefined)
  assert.equal(tradeFor(symbols, { ...row, s: 'AAPL', ms: 'extended-hours' }, now)?.code, 'AAPL.US')
  assert.deepEqual(recentTicks(['PRY.MI'], [valid, { ...valid, timestamp: now - 1, price: 12 }], now), [
    valid,
  ])
  const book = makeBook(
    [
      {
        name: 'Esempio',
        exchange: 'MI',
        symbol: 'PRY',
        currency: 'EUR',
        quantity: 2,
        cost: 60,
        price: 61,
        sector: 'Industria',
      },
    ],
    1.1,
    '',
  )
  const map = { 'MI:PRY': 'PRY.MI' }
  const overlay = markedBook(book, map, [{ ...valid, previous: 34 }], now)!
  assert.equal(analyze(overlay).nav, 134)
  assert.equal(analyze(overlay).day, null)
  assert.match(markedBook(book, map, [valid], now + 60001)!.marks.get('MI:PRY')!.source, /ultimo scambio/)
  assert.ok(markedBook(book, map, [valid], now + 900000))
  assert.equal(markedBook(book, map, [valid], now + 900001), null)
  assert.equal(book.stocks[0].price, 61)
})
class Socket extends EventEmitter {
  sent = ''
  closed = false
  send(text: string) {
    this.sent = text
  }
  terminate() {
    this.closed = true
  }
}
test('il cambio occupa un solo posto nella diretta e non è un titolo per il recupero al minuto', () => {
  const codes = Array.from({ length: 49 }, (_, i) => `T${i}.US`)
  assert.ok(allowedCodes([...codes, 'EURUSD'], true))
  assert.ok(!allowedCodes([...codes, 'EURUSD']))
  assert.ok(!allowedCodes([...codes, 'EURUSD', 'PRY.MI'], true))
  assert.ok(!allowedCodes(['USDJPY'], true))
  const now = Date.now()
  const row = { s: 'EURUSD', a: 1.2, b: 1.1, t: now }
  const tick = euroDollar(row, now)!
  assert.equal(tick.rate, 1.15)
  assert.ok(freshFx(tick, now + 900000))
  assert.ok(!freshFx(tick, now + 900001))
  for (const edit of [{ s: 'USDEUR' }, { a: 1 }, { b: 0 }, { b: NaN }, { a: '1.2' }, { t: now + 4000 }])
    assert.equal(euroDollar({ ...row, ...edit }, now), undefined)
})
test('EUR/USD: il cambio ha un canale separato, non entra tra i prezzi azionari', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  const socket = new Socket()
  const controller = new AbortController()
  const response = liveResponse(['EURUSD'], 'fixture', controller.signal, (url) => {
    assert.equal(url.pathname, '/ws/forex')
    return socket as unknown as WebSocket
  })
  socket.emit('open')
  assert.equal(JSON.parse(socket.sent).symbols, 'EURUSD')
  // Drain the initial pulse before advancing the clock: a slow client
  // intentionally holds back the next server flush.
  const reader = response.body!.getReader()
  const read = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value))
  assert.deepEqual(await read(), { kind: 'pulse' })
  const time = Date.now()
  socket.emit('message', JSON.stringify({ s: 'EURUSD', a: 1.2, b: 1.1, t: time }))
  t.mock.timers.tick(1000)
  controller.abort()
  assert.deepEqual(await read(), { kind: 'fx', tick: { rate: 1.15, timestamp: time } })
  assert.ok((await reader.read()).done)
})
test('sessione limitata: rinnovo esplicito a scadenza, mai dopo la revoca', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  for (const abort of [false, true]) {
    const socket = new Socket()
    const controller = new AbortController()
    const response = liveResponse(
      ['AAPL.US'],
      'fixture',
      controller.signal,
      () => socket as unknown as WebSocket,
    )
    socket.emit('message', '{"status_code":200}')
    if (abort) controller.abort()
    t.mock.timers.tick(50_000)
    assert.ok(socket.closed)
    const events = (await response.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).kind)
    assert.equal(events.includes('renew'), !abort)
    assert.ok(events.includes('ready'))
    assert.ok(!events.includes('ticks'))
  }
})
test('canali indipendenti, simboli canonici, errori sanitizzati, cancellazione a monte', async () => {
  const eu = new Socket(),
    us = new Socket()
  const signal = new AbortController()
  const response = liveResponse(
    ['PRY.MI', 'ASML.AS', 'AAPL.US'],
    'fixture',
    signal.signal,
    (url) => (url.pathname === '/ws/eu' ? eu : us) as unknown as WebSocket,
  )
  eu.emit('open')
  us.emit('open')
  assert.equal(JSON.parse(eu.sent).symbols, 'PRY.MI,ASML.AS')
  assert.equal(JSON.parse(us.sent).symbols, 'AAPL')
  eu.emit('message', '{"status_code":422,"message":"fixture"}')
  assert.ok(eu.closed && !us.closed)
  us.emit('message', JSON.stringify({ s: 'AAPL', p: 22, t: Date.now(), ms: 'open', extra: 'fixture' }))
  const reader = response.body!.getReader()
  let text = ''
  for (let i = 0; i < 3; i++) text += new TextDecoder().decode((await reader.read()).value)
  await reader.cancel()
  assert.ok(us.closed)
  assert.match(text, /AAPL.US/)
  assert.match(text, /rifiutato/)
  assert.doesNotMatch(text, /fixture/)
})
test('il rifiuto di abilitazione è distinto dalla semplice assenza di scambi', async () => {
  const socket = new Socket()
  const response = liveResponse(
    ['PRY.MI'],
    'fixture',
    new AbortController().signal,
    () => socket as unknown as WebSocket,
  )
  socket.emit('unexpected-response', {}, { statusCode: 403, destroy: () => {} })
  assert.match(await response.text(), /Accesso negato/)
  assert.equal(socket.closed, true)
})
