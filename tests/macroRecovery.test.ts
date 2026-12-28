import test from 'node:test'
import assert from 'node:assert/strict'
import {
  loadSeries,
  loadEconomy,
  loadNews,
  savedEconomy,
  savedNews,
  savedSeries,
} from '../src/macroRecovery.ts'
import ecb from '../src/ecb.json' with { type: 'json' }
import economy from '../src/economy.json' with { type: 'json' }
import news from '../src/news.json' with { type: 'json' }

test('BCE XML: separa le valute, ordina i giorni e scarta valori ambigui e date impossibili', async () => {
  const { referenceRates } = await import(new URL('../server/macro.mjs', import.meta.url).href)
  const xml = `<gesmes:Envelope><Cube>
    <Cube time="2024-02-30"><Cube currency="USD" rate="1.05"/></Cube>
    <Cube time="2024-02-29"><Cube currency="USD" rate="1.04"/><Cube currency="CHF" rate="0.91"/></Cube>
    <Cube time="2024-02-28"><Cube currency="USD" rate="1.03"/><Cube currency="CHF" rate="0"/></Cube>
    <Cube time="2024-02-27"><Cube currency="USD" rate="1.02"/><Cube currency="USD" rate="1.01"/></Cube>
  </Cube></gesmes:Envelope>`
  const rows = referenceRates(xml)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].channel, 'eurofxref')
  assert.equal(rows[0].key, 'EXR/D.USD.EUR.SP00.A')
  assert.deepEqual(rows[0].points, [
    { date: '2024-02-28', value: 1.03 },
    { date: '2024-02-29', value: 1.04 },
  ])
})

test('riapertura: conserva i dati confermati per fonte, esclude copie corrotte e non riconferma offline', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const memory = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => memory.get(k),
      setItem: (k: string, v: string) => memory.set(k, v),
    },
  })
  const request = t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(url === '/api/macro' ? { series: ecb, news } : economy),
  )
  await Promise.all([loadSeries(ecb), loadNews(news), loadEconomy(economy)])
  assert.equal(memory.size, 11)
  const older = ecb.map((s) => ({ ...s, points: s.points.slice(0, -1) }))
  assert.deepEqual(savedSeries(older), ecb)
  assert.deepEqual(savedNews([]), news)
  assert.deepEqual(savedEconomy({ ...economy, une_rt_m: null }), economy)
  for (const [key, value] of memory) {
    if (key.endsWith(ecb[0].key)) memory.set(key, '{')
    if (key.endsWith('Fed')) memory.set(key, value.replace('www.federalreserve.gov', 'example.com'))
    if (key.endsWith('une_rt_m'))
      memory.set(
        key,
        JSON.stringify({ ...economy.une_rt_m, latest: { IT: { period: '2026-12', flag: '', value: 101 } } }),
      )
  }
  assert.deepEqual(savedSeries(older), [older[0], ...ecb.slice(1)])
  assert.ok(savedNews([]).every((n) => n.source === 'BCE'))
  assert.equal(savedEconomy({ ...economy, une_rt_m: null }).une_rt_m, null)
  request.mock.mockImplementation(async () => new Response(null, { status: 403 }))
  const offline = await loadSeries(savedSeries(older))
  assert.ok(offline.checks.every((c) => c.via === 'Archivio'))
  assert.deepEqual(offline.data[1], ecb[1])
})

test('BCE: mostra i tre cambi anche prima della risposta del portale statistico', async (t) => {
  let reply!: (response: Response) => void
  const pending = new Promise<Response>((resolve) => {
    reply = resolve
  })
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    const scope = new Headers(options.headers).get('X-Meridian-Macro')
    if (scope === 'indicators') return pending
    assert.equal(scope, 'rates')
    return Response.json({
      series: ecb.filter((s) => s.key.startsWith('EXR/')).map((s) => ({ ...s, channel: 'eurofxref' })),
    })
  })
  const request = loadSeries(ecb, ({ checks }) => {
    if (checks.filter((c) => c.via === 'BCE XML').length === 3)
      reply(Response.json({ series: ecb.filter((s) => !s.key.startsWith('EXR/')) }))
  })
  assert.deepEqual(
    (await request).checks.map((c) => c.via),
    ['BCE XML', 'Meridian', 'Meridian', 'Meridian', 'BCE XML', 'BCE XML'],
  )
})

test('BCE: recupera soltanto la serie mancante, senza credenziali o referrer', async (t) => {
  const [fx, ...rest] = ecb
  const calls = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url === '/api/macro') return Response.json({ series: rest })
    assert.equal(options.credentials, 'omit')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(new URL(url).hostname, 'data-api.ecb.europa.eu')
    assert.ok(url.includes(fx.key))
    return new Response(
      'KEY,TIME_PERIOD,OBS_VALUE\n' +
        fx.points
          .slice(-2)
          .map((p) => `${fx.key.replace('/', '.')},${p.date},${p.value}`)
          .join('\n'),
    )
  })
  const result = await loadSeries(ecb)
  assert.equal(calls.mock.callCount(), 3)
  assert.equal(result.checks[0].via, 'Diretta')
  assert.deepEqual(result.data[0].points, fx.points.slice(-2))
  assert.ok(result.checks.slice(1).every((c) => c.via === 'Meridian'))
})

test('un errore di sessione non scatena richieste esterne e non cancella le tre tabelle', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  const result = await loadEconomy(economy)
  assert.deepEqual(result.data, economy)
  assert.ok(result.checks.every((c) => c.via === 'Archivio' && c.reason === 'HTTP 401'))
  assert.equal(calls.mock.callCount(), 1)
})

test('Eurostat: un aggiornamento parziale non cancella le osservazioni della produzione', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', async (url: string | URL) =>
    typeof url === 'string'
      ? Response.json({ ...economy, sts_inpr_m: null })
      : new Response(null, { status: 503 }),
  )
  const result = await loadEconomy(economy)
  assert.deepEqual(result.data, economy)
  assert.equal(calls.mock.callCount(), 2)
  assert.deepEqual(
    result.checks.map((c) => c.via),
    ['Meridian', 'Meridian', 'Archivio'],
  )
})

test('comunicati: isola una fonte in errore e rifiuta origini non ufficiali', async (t) => {
  const incoming = news.map((n) => (n.source === 'Fed' ? { ...n, link: 'https://example.com/' } : n))
  t.mock.method(globalThis, 'fetch', async () => Response.json({ news: incoming }))
  const result = await loadNews(news)
  assert.deepEqual(
    result.checks.map((c) => c.via),
    ['Meridian', 'Archivio'],
  )
  assert.deepEqual(
    result.data.filter((n) => n.source === 'Fed'),
    news.filter((n) => n.source === 'Fed'),
  )
})
