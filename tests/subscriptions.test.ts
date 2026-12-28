import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { POST } from '../api/subscriptions.ts'
import { GET } from '../api/market.ts'
import { exercise } from '../server/operationalChecks.ts'
import { analystModel } from '../src/analystModel.ts'
import {
  automaticPremiumCheck,
  savePremiumCheck,
  validReport,
  expiresAt,
  type Report,
} from '../src/subscriptions.ts'

test('prova automatica su apertura privata: rispetta revoca e preferenza precedente', () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
  assert.equal(automaticPremiumCheck(storage), false)
  values.set('meridian.autoEulerCheck.v1', 'yes')
  assert.equal(automaticPremiumCheck(storage), false)
  values.set('meridian.autoEulerCheck.v1', 'no')
  assert.equal(automaticPremiumCheck(storage), false)
  savePremiumCheck(storage, true)
  assert.equal(automaticPremiumCheck(storage), true)
  savePremiumCheck(storage, false)
  assert.equal(automaticPremiumCheck(storage), false)
  assert.equal(automaticPremiumCheck({ getItem: () => 'unknown' }), false)
})

function request(body: unknown = { eulerpool: true }, site = 'same-origin') {
  return new Request('http://localhost/api/subscriptions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': site },
    body: JSON.stringify(body),
  })
}

function setup(t: TestContext) {
  const env = process.env
  t.after(() => {
    process.env = env
  })
  process.env = {
    EODHD_API_TOKEN: ' fixture-market ',
    EULERPOOL_API_TOKEN: 'fixture-euler',
    OPENAI_KEY: 'fixture-ai',
  }
}

test('controllo privato: nessuna chiamata senza chiavi, con demo, da altre origini o con parametri extra', async (t) => {
  setup(t)
  process.env = { EODHD_API_TOKEN: ' DeMo ', EULERPOOL_API_TOKEN: ' ', OPENAI_KEY: 'demo' }
  const mock = t.mock.method(globalThis, 'fetch', () => assert.fail('Chiamata non prevista'))
  assert.equal((await POST(request({}, 'cross-site'))).status, 403)
  assert.equal((await POST(request({ eulerpool: true, code: 'OTHER.US' }))).status, 400)
  const status = await (await GET(request())).json()
  assert.equal(status.market || status.ai || status.eulerpool, false)
  const report = await (await POST(request())).json()
  assert.ok(validReport(report))
  for (const item of Object.values(report)) assert.equal(item.state, 'missing')
  assert.equal(mock.mock.callCount(), 0)
})

test('le prove usano i tre token di produzione, mai prompt, profili, prezzi o token nella risposta', async (t) => {
  setup(t)
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.equal(init.body, undefined)
    const auth = new Headers(init.headers).get('Authorization')
    if (url === 'https://eodhd.com/api/user?fmt=json') {
      assert.equal(auth, 'Bearer fixture-market')
      return Response.json({
        apiRequests: 12,
        dailyRateLimit: 100000,
        apiRequestsDate: new Date().toISOString().slice(0, 10),
        email: 'private',
      })
    }
    if (url === `https://api.openai.com/v1/models/${analystModel.id}`) {
      assert.equal(auth, 'Bearer fixture-ai')
      return Response.json({ object: 'model', id: analystModel.id, owned_by: 'private' })
    }
    assert.equal(url, 'https://api.eulerpool.com/api/1/equity/metrics/IT0004176001')
    assert.equal(auth, 'Bearer fixture-euler')
    return Response.json(
      { isin: 'IT0004176001', currency: 'EUR', valuation: { marketCap: 1234 } },
      { headers: { 'X-RateLimit-Remaining': '44', 'X-RateLimit-Limit': '50' } },
    )
  })
  const [a, b] = await Promise.all([POST(request()), POST(request())])
  assert.equal(mock.mock.callCount(), 3)
  assert.equal(a.headers.get('cache-control'), 'private, no-store')
  const raw = await a.text()
  assert.doesNotMatch(raw, /fixture|private|marketCap|owned_by|email|IT000/)
  const report: Report = JSON.parse(raw)
  assert.deepEqual(report, await b.json())
  assert.ok(validReport(report))
  assert.equal(report.EODHD.remaining, 99988)
  assert.equal(report.Eulerpool.remaining, 44)
  for (const item of Object.values(report)) assert.equal(item.state, 'verified')
  const next = await (await POST(request({ eulerpool: false }))).json()
  assert.equal(next.Eulerpool.state, 'skipped')
  assert.equal(mock.mock.callCount(), 5)
})

test('risposte 200 ambigue, permessi, limiti e assenza di rete non diventano verifiche riuscite', async (t) => {
  setup(t)
  const start = Date.now()
  t.mock.method(Date, 'now', () => start + 120000)
  const cases: [() => Response, string][] = [
    [() => Response.json({ error: 'invalid API key private' }), 'unauthorized'],
    [() => Response.json({ message: 'quota exceeded private' }, { status: 403 }), 'quota'],
    [() => Response.json({ object: 'model', id: 'wrong' }), 'invalid'],
    [() => Response.json({ dailyRateLimit: 1, apiRequests: 1, apiRequestsDate: '2020-01-01' }), 'verified'],
    [() => Response.json({ isin: 'IT0004176001', currency: 'USD', valuation: { marketCap: 4 } }), 'invalid'],
    [
      () => {
        throw new TypeError('private')
      },
      'unavailable',
    ],
    [() => new Response('private', { status: 401 }), 'unauthorized'],
    [() => new Response('private', { status: 402 }), 'quota'],
    [() => new Response('private', { status: 403 }), 'forbidden'],
    [() => new Response('private', { status: 503 }), 'unavailable'],
    [() => new Response('private', { status: 429 }), 'limit'],
    [() => new Response('private', { status: 404 }), 'unsupported'],
  ]
  let i = 0
  t.mock.method(globalThis, 'fetch', async () => cases[i++][0]())
  for (let group = 0; group < 4; group++) {
    const res = await POST(request())
    const data = await res.json()
    assert.ok(validReport(data))
    assert.doesNotMatch(JSON.stringify(data), /private/)
    assert.deepEqual(
      Object.values(data).map((item) => item.state),
      cases.slice(3 * group, 3 * group + 3).map((c) => c[1]),
    )
    if (group === 1) assert.equal(data.EODHD.remaining, undefined)
  }
  assert.equal(i, 12)
  assert.equal(validReport({}), false)
})

test('distingue quota inclusa esaurita e rifiuti anche dopo la rotazione della chiave', async (t) => {
  setup(t)
  const start = Date.now()
  t.mock.method(Date, 'now', () => start + 240000)
  const account = {
    apiRequests: 100,
    dailyRateLimit: 100,
    apiRequestsDate: new Date().toISOString().slice(0, 10),
  }
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    switch (new Headers(init.headers).get('Authorization')) {
      case 'Bearer fixture-market':
        return Response.json(account)
      case 'Bearer rotated':
        return Response.json({ ...account, status: 403 })
      case 'Bearer fixture-euler':
        return Response.json(
          { isin: 'IT0004176001', currency: 'EUR', valuation: { marketCap: 123 } },
          { headers: { 'X-RateLimit-Remaining-Day': '0' } },
        )
      case 'Bearer fixture-ai':
        throw new DOMException('Timeout', 'TimeoutError')
      default:
        throw new Error()
    }
  })
  const a = await (await POST(request())).json()
  assert.equal(a.EODHD.state, 'exhausted')
  assert.equal(a.Eulerpool.state, 'exhausted')
  assert.equal(a.OpenAI.state, 'unavailable')
  process.env.EODHD_API_TOKEN = 'rotated'
  const b = await (await POST(request({ eulerpool: false }))).json()
  assert.equal(b.EODHD.state, 'forbidden')
})

const noon = Date.parse('2026-12-28T11:00:00Z')
function operationalSetup(t: TestContext, now = noon) {
  setup(t)
  // Isolate rate-limit windows from other tests and freeze exchange hours.
  t.mock.method(Date, 'now', () => now)
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string, init: RequestInit) => {
    const url = new URL(input)
    calls.push(url.pathname)
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    if (url.pathname === '/api/user') return Response.json({ apiRequests: 1, dailyRateLimit: 1000 })
    if (url.pathname.includes('/metrics/'))
      return Response.json({ isin: 'IT0004176001', currency: 'EUR', valuation: { marketCap: 200 } })
    if (url.pathname.includes('/models/')) return Response.json({ object: 'model', id: analystModel.id })
    if (url.pathname === '/history')
      return Response.json([{ s: 'PRY.MI', i: '1m', t: now - 120000, c: 10, v: 20 }])
    if (url.pathname.includes('/last-trade/'))
      return Response.json({
        ticker: url.pathname.split('/').at(-1),
        currency: 'EUR',
        isin: 'IT0004176001',
        ts: now - 30000,
        source: 'eulerpool-realtime',
        price: 10,
      })
    assert.equal(url.href, 'https://api.openai.com/v1/responses')
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(String(init.body)), {
      model: analystModel.id,
      store: false,
      max_output_tokens: 256,
      input: 'Reply only with OK.',
    })
    return Response.json({
      model: analystModel.id,
      status: 'completed',
      output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'OK' }] }],
    })
  })
  return calls
}

test('prova completa: una sola operazione per fonte, orario originale e nessun contenuto grezzo', async (t) => {
  const calls = operationalSetup(t, noon + 365 * 86400000)
  const [a, b] = await Promise.all([
    POST(request({ operational: true })),
    POST(request({ operational: true })),
  ])
  const report = await a.json()
  assert.ok(validReport(report, true))
  assert.deepEqual(report, await b.json())
  assert.equal(new Set(calls).size, 6)
  assert.equal(calls.length, 6)
  assert.deepEqual(
    Object.values(report).map((v) => v.operation),
    ['passed', 'passed', 'passed'],
  )
  assert.equal(expiresAt(report), Date.now() + 780000)
  assert.doesNotMatch(JSON.stringify(report), /marketCap|PRY|fixture|price|OK|assistant|IT000/)
  assert.equal(validReport({ ...report, EODHD: { state: 'verified', at: Date.now() } }, true), false)
  assert.equal(
    validReport({ ...report, Eulerpool: { ...report.Eulerpool, observedAt: Date.now() - 901000 } }, true),
    false,
  )
})

test('fuori orario nessuna prova intraday, il controllo IA resta indipendente', async (t) => {
  const calls = operationalSetup(t, noon + 365 * 86400000 + 8 * 3600000)
  const report = await (await POST(request({ operational: true }))).json()
  assert.ok(validReport(report, true))
  assert.equal(report.EODHD.operation, 'outside')
  assert.equal(report.Eulerpool.operation, 'outside')
  assert.equal(report.OpenAI.operation, 'passed')
  assert.equal(calls.length, 4)
})

test('non genera dopo il rifiuto, non accetta chiusure o quotazioni scadute e non espone errori', async (t) => {
  setup(t)
  const now = noon + 366 * 86400000
  t.mock.method(Date, 'now', () => now)
  const mock = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { pathname } = new URL(input)
    if (pathname === '/api/user') return Response.json({ apiRequests: 1, dailyRateLimit: 1000 })
    if (pathname.includes('/metrics/'))
      return Response.json({ isin: 'IT0004176001', currency: 'EUR', valuation: { marketCap: 200 } })
    if (pathname.includes('/models/')) return new Response('private', { status: 401 })
    if (pathname === '/history')
      return Response.json([{ s: 'PRY.MI', i: '1m', t: now - 960000, c: 10, v: 20 }])
    return Response.json({ source: 'eulerpool-daily-close', price: 100 })
  })
  assert.equal((await POST(request({ operational: true, input: 'other' }))).status, 400)
  const report = await (await POST(request({ operational: true }))).json()
  assert.ok(validReport(report, true))
  assert.equal(mock.mock.callCount(), 5)
  assert.equal(report.EODHD.operation, 'stale')
  assert.equal(report.Eulerpool.operation, 'stale')
  assert.equal(report.OpenAI.state, 'unauthorized')
  assert.equal(report.OpenAI.operation, undefined)
  assert.doesNotMatch(JSON.stringify(report), /private/)
})

test('una risposta incompleta, un modello diverso o un limite non certificano la generazione', async (t) => {
  const message = { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'OK' }] }
  const base = { status: 'completed', model: analystModel.id, output: [message] }
  const responses = [
    Response.json({ ...base, status: 'incomplete' }),
    Response.json({ ...base, model: `${analystModel.id}-other` }),
    Response.json({ ...base, output: [message, message] }),
    new Response('private', { status: 429 }),
    Response.json({ ...base, model: `${analystModel.id}-2026-12-01` }),
  ]
  const mock = t.mock.method(globalThis, 'fetch', async () => responses.shift())
  for (const operation of ['invalid', 'invalid', 'invalid', 'limit', 'passed']) {
    assert.deepEqual(await exercise('OpenAI', 'fixture'), { operation })
  }
  assert.equal(mock.mock.callCount(), 5)
})

test('metriche abilitate, scambio negato dal piano e credito IA esaurito non attivano sostituzioni', async (t) => {
  setup(t)
  t.mock.method(Date, 'now', () => noon + 371 * 86400000)
  delete process.env.EODHD_API_TOKEN
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('/metrics/'))
      return Response.json(
        { isin: 'IT0004176001', currency: 'EUR', valuation: { marketCap: 10 } },
        { headers: { 'X-RateLimit-Remaining-Day': '9' } },
      )
    if (url.includes('/models/')) return Response.json({ object: 'model', id: analystModel.id })
    if (url.includes('/last-trade/'))
      return Response.json({ error: { code: 'plan_or_tier_required', message: 'private' } }, { status: 403 })
    return Response.json({ error: { code: 'insufficient_quota', message: 'private' } }, { status: 429 })
  })
  const report = await (await POST(request({ operational: true }))).json()
  assert.ok(validReport(report, true))
  assert.equal(report.Eulerpool.state, 'verified')
  assert.equal(report.Eulerpool.daily, 9)
  assert.equal(report.Eulerpool.operation, 'forbidden')
  assert.equal(report.OpenAI.operation, 'quota')
  assert.doesNotMatch(JSON.stringify(report), /private/)
  assert.equal(mock.mock.callCount(), 4)
})

test('l’uso di token è misurato anche su una generazione incompleta, mai stimato', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ status: 'incomplete', usage: { input_tokens: 11, output_tokens: 256, private: true } }),
  )
  assert.deepEqual(await exercise('OpenAI', 'fixture'), {
    operation: 'invalid',
    inputTokens: 11,
    outputTokens: 256,
  })
})

test('Latest è esplicito, privato e separato dalla diretta anche al limite dei 15 minuti', async (t) => {
  setup(t)
  t.mock.method(Date, 'now', () => noon + 400 * 86400000)
  const ticker = 'PRY.MI'
  const quote = {
    ticker,
    timestamp: (Date.now() - 900000) / 1000,
    price: 55.55,
    currency: 'EUR',
    mic: 'XMIL',
  }
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.eulerpool.com/api/1/market/quotes/latest?stocks=PRY.MI')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer fixture-euler')
    return Response.json({ [ticker]: quote })
  })
  const latest = { latest: ticker }
  assert.equal((await POST(request(latest, 'cross-site'))).status, 403)
  assert.equal((await POST(request({ ...latest, operational: true }))).status, 400)
  assert.equal((await POST(request({ latest: 'PRY.MI&stocks=AAPL' }))).status, 400)
  const res = await POST(request(latest))
  assert.deepEqual(await res.json(), {
    code: ticker,
    ticker,
    isin: 'IT0004176001',
    timestamp: quote.timestamp * 1000,
    checkedAt: Date.now(),
    price: 55.55,
    currency: 'EUR',
    currencyConfirmed: true,
    source: 'Eulerpool · Quotes Latest',
    delayed: true,
  })
  assert.equal(mock.mock.callCount(), 1)
})
