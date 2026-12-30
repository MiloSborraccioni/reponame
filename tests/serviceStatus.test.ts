import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { offline } from '../src/procurement.ts'
import { analystNotice, initialStatus, keyLabel, watchServiceStatus } from '../src/serviceStatus.ts'

const active = { privateOpening: true, market: true, ai: true, eulerpool: true }

function setup(t: TestContext, onLine = true) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1000 })
  const page = Object.assign(new EventTarget(), { hidden: false })
  const events = new EventTarget()
  const network = { onLine }
  const calls: { signal: AbortSignal; reply: (response: Response) => void; fail: () => void }[] = []
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    (_path: string, options: RequestInit) =>
      new Promise<Response>((reply, fail) => calls.push({ signal: options.signal!, reply, fail })),
  )
  let status = initialStatus()
  const refresh = t.mock.fn()
  const monitor = watchServiceStatus((next) => (status = next), refresh, page, events, network)
  t.after(() => {
    monitor.dispose()
    for (const call of fetch.mock.calls) {
      const [path, init] = call.arguments
      assert.equal(path, '/api/market')
      assert.equal(init?.method, 'GET')
      assert.equal(init?.cache, 'no-store')
      assert.equal(init?.redirect, 'manual')
      assert.equal(init?.body, undefined)
    }
  })
  return {
    calls,
    status: () => status,
    refresh,
    monitor,
    emit: (type: string) => events.dispatchEvent(new Event(type)),
    visible(value: boolean) {
      page.hidden = !value
      page.dispatchEvent(new Event('visibilitychange'))
    },
    network,
  }
}

test('solo un false esplicito nella versione privata conferma una chiave assente', async (t) => {
  const { calls, status, emit } = setup(t)
  assert.match(analystNotice(status()), /in corso/)
  calls[0].reply(Response.json({ privateOpening: true, market: true }))
  await settle()
  assert.match(analystNotice(status()), /non comunicato/)
  assert.equal(status().access.ai, false)
  assert.equal(keyLabel(status(), 'eulerpool'), 'Stato non comunicato')
  emit('focus')
  calls[1].reply(Response.json({ ...active, ai: false, eulerpool: false }))
  await settle()
  assert.match(analystNotice(status()), /OpenAI non è configurata/)
  assert.equal(keyLabel(status(), 'eulerpool'), 'Chiave non configurata')
  assert.equal(keyLabel(status(), 'market'), 'Chiave configurata')
})

test('timeout WebKit: libera lo slot anche senza rigetto e ignora risposte tardive', async (t) => {
  const { calls, status, refresh } = setup(t)
  t.mock.timers.tick(9000)
  assert.equal(calls[0].signal.aborted, true)
  assert.equal(status().phase, 'temporary')
  assert.doesNotMatch(analystNotice(status()), /chiave/i)
  t.mock.timers.tick(3000)
  calls[0].reply(new Response(null, { status: 403 }))
  calls[1].reply(Response.json(active))
  await settle()
  assert.equal(status().privateOpening, true)
  assert.deepEqual(status().access, { ...offline, market: true, ai: true, eulerpool: true })
  assert.equal(refresh.mock.callCount(), 1)
})

test('WebKit con timer congelati: al rientro non usa la risposta oltre il timeout', async (t) => {
  const { calls, status, emit } = setup(t)
  t.mock.timers.setTime(60_000)
  emit('focus')
  assert.equal(calls[0].signal.aborted, true)
  assert.equal(calls.length, 2)
  t.mock.timers.setTime(120_000)
  calls[1].reply(Response.json(active))
  await settle()
  assert.equal(status().phase, 'temporary')
  assert.deepEqual(status().access, offline)
})

test('ritenta solo errori transitori con attese crescenti e un limite', async (t) => {
  const { calls, status, monitor } = setup(t)
  for (const [delay, response] of [
    [3000, new Response(null, { status: 503 })],
    [10000, new Response(null, { status: 408 })],
    [30000, Response.json({ market: 'no' })],
  ] as const) {
    const count = calls.length
    calls[count - 1].reply(response)
    await settle()
    assert.equal(status().phase, 'temporary')
    t.mock.timers.tick(delay - 1)
    assert.equal(calls.length, count)
    t.mock.timers.tick(1)
    assert.equal(calls.length, count + 1)
  }
  calls[3].fail()
  await settle()
  t.mock.timers.tick(60_000)
  assert.equal(calls.length, 4)
  monitor.retry()
  calls[4].reply(new Response(null, { status: 429 }))
  await settle()
  t.mock.timers.tick(60_000)
  assert.equal(calls.length, 5)
  assert.equal(status().phase, 'temporary')
})

test('rientro da background: annulla la verifica sospesa e accorpa gli eventi di ripresa', async (t) => {
  const { calls, visible, emit, status, monitor } = setup(t)
  visible(false)
  assert.equal(calls[0].signal.aborted, true)
  visible(true)
  emit('pageshow')
  emit('focus')
  calls[0].reply(Response.json(active))
  await settle()
  assert.equal(status().phase, 'checking')
  assert.equal(calls.length, 2)
  emit('pagehide')
  emit('pageshow')
  assert.equal(calls[1].signal.aborted, true)
  calls[2].reply(Response.json(active))
  await settle()
  assert.equal(status().access.ai, true)
  monitor.dispose()
  emit('focus')
  t.mock.timers.tick(30 * 60_000)
  assert.equal(calls.length, 3)
})

test('rete e guasti transitori conservano solo il riscontro visivo, non i permessi', async (t) => {
  const { calls, status, emit, network } = setup(t, false)
  assert.equal(calls.length, 0)
  assert.equal(status().phase, 'offline')
  network.onLine = true
  emit('online')
  calls[0].reply(Response.json(active))
  await settle()
  emit('focus')
  assert.equal(status().privateOpening, true)
  calls[1].fail()
  await settle()
  assert.equal(status().phase, 'temporary')
  assert.equal(status().hadPrivateAccess, true)
  assert.equal(status().privateOpening, false)
  assert.deepEqual(status().access, offline)
  assert.match(analystNotice(status()), /all’ultima verifica/)
  for (const key of ['market', 'eulerpool', 'ai'] as const)
    assert.match(keyLabel(status(), key), /all’ultima verifica/)
  network.onLine = false
  emit('offline')
  t.mock.timers.tick(60_000)
  assert.equal(calls.length, 2)
  assert.match(analystNotice(status()), /offline/)
  network.onLine = true
  emit('online')
  calls[2].reply(Response.json(active))
  await settle()
  assert.equal(status().phase, 'verified')
})

for (const [cause, denied] of Object.entries({
  '401': new Response(null, { status: 401 }),
  '403': new Response(null, { status: 403 }),
  redirect: Response.redirect('https://example.invalid/login'),
  login: new Response('<html>', { headers: { 'Content-Type': 'text/html; charset=UTF-8' } }),
  'sessione non verificata': Response.json(offline),
})) {
  test(`${cause}: revoca immediata, nessun tentativo senza Riprova`, async (t) => {
    const { calls, status, emit, monitor, visible } = setup(t)
    calls[0].reply(Response.json(active))
    await settle()
    emit('focus')
    calls[1].reply(denied)
    await settle()
    assert.equal(status().phase, 'session')
    assert.deepEqual(status().access, offline)
    assert.equal(status().hadPrivateAccess, false)
    assert.deepEqual(status().last, {})
    assert.match(analystNotice(status()), /accedi di nuovo/)
    visible(false)
    visible(true)
    emit('online')
    emit('focus')
    emit('pageshow')
    t.mock.timers.tick(30 * 60_000)
    assert.equal(calls.length, 2)
    monitor.retry()
    calls[2].reply(Response.json(active))
    await settle()
    assert.equal(status().access.ai, true)
  })
}

test('anteprima e scadenza in background non ereditano accessi privati', async (t) => {
  const { calls, status, visible } = setup(t)
  calls[0].reply(Response.json(active))
  await settle()
  visible(false)
  t.mock.timers.tick(15 * 60_000)
  visible(true)
  assert.equal(status().phase, 'checking')
  assert.deepEqual(status().access, offline)
  calls[1].reply(Response.json({ ...active, preview: true }))
  await settle()
  assert.equal(status().privateOpening, false)
  assert.deepEqual(status().access, offline)
  assert.match(analystNotice(status()), /anteprima/)
  assert.equal(keyLabel(status(), 'market'), 'Anteprima')
})

test('su localhost i servizi espliciti di sviluppo non aprono né inizializzano il portafoglio privato', async (t) => {
  Object.defineProperty(globalThis, 'location', {
    value: new URL('http://127.0.0.1:5183'),
    configurable: true,
  })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'location')
  })
  const { calls, status, emit } = setup(t)
  calls[0].reply(Response.json({ preview: true, market: true, ai: true, eulerpool: false }))
  await settle()
  assert.equal(status().phase, 'verified')
  assert.equal(status().access.ai, true)
  assert.equal(status().access.market, true)
  assert.equal(status().access.eulerpool, false)
  assert.equal(status().privateOpening, false)
  assert.equal(status().hadPrivateAccess, false)
  emit('focus')
  calls[1].reply(Response.json({ preview: true, market: false }))
  await settle()
  assert.equal(status().phase, 'preview')
  assert.deepEqual(status().access, offline)
})
