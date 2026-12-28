import test from 'node:test'
import assert from 'node:assert/strict'
import { versionDiff } from '../src/vault.ts'
import { makeBook, type Stock } from '../src/book.ts'
import { journal, enableMeter, measuredFetch, summary } from '../src/meter.ts'
test('preview a sola lettura: uscite, entrate, modifiche e movimenti invariati', () => {
  const s: Stock = {
    exchange: 'MI',
    symbol: 'ABC',
    currency: 'EUR',
    name: 'A',
    quantity: 2,
    price: 2,
    cost: 1,
    sector: 'A',
  }
  const b = makeBook([s, { ...s, symbol: 'DEF' }], 1, '2025-01-01')
  assert.ok(versionDiff(b, JSON.parse(JSON.stringify(b))).identical)
  const d = versionDiff(b, {
    ...b,
    stocks: [
      { ...s, price: 3 },
      { ...s, symbol: 'GHI' },
    ],
    evidence: { x: 'nota' },
  })
  assert.deepEqual(d.added, ['MI:GHI'])
  assert.deepEqual(d.removed, ['MI:DEF'])
  assert.deepEqual(d.changed, ['MI:ABC'])
  assert.deepEqual(d.sections, ['Documenti'])
  assert.equal(b.stocks[0].price, 2)
})
test('registro facoltativo, conteggi separati e nessun dato di richiesta o risposta', async (t) => {
  const raw = new Map<string, string>()
  const globals = {
    localStorage: {
      getItem: (k: string) => raw.get(k),
      setItem: (k: string, v: string) => raw.set(k, v),
      removeItem: (k: string) => raw.delete(k),
    },
    window: new EventTarget(),
  }
  for (const [key, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ answer: 'private', usage: { input_tokens: 100, output_tokens: 50, extra: 'hidden' } }),
  )
  const run = () => measuredFetch('OpenAI', '/private', { body: 'holding' })
  await run()
  assert.equal(journal(), null)
  enableMeter(true)
  assert.equal((await (await run()).json()).answer, 'private')
  assert.doesNotMatch([...raw.values()].join(''), /private|holding|hidden/)
  assert.equal(summary(journal()!, 'OpenAI', 1, 4).cost, 0.0003)
  assert.equal(summary(journal()!, 'OpenAI', NaN, 4).cost, null)
  enableMeter(false)
  assert.equal(raw.size, 0)
})
