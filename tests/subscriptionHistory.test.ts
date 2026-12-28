import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  appendHistory,
  historyKey,
  readHistory,
  setRetention,
  summarize,
  trend,
} from '../src/subscriptionHistory.ts'
import { SubscriptionTimeline } from '../src/subscriptionTimeline.tsx'
import type { Report } from '../src/subscriptions.ts'

function store() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

function fixture(used = 1) {
  const at = Date.parse('2026-07-18T22:01:00Z')
  const base = { at, state: 'verified', symbol: 'PRY.MI', email: 'private', secret: 'do-not-store' } as const
  const report: Report = {
    EODHD: { ...base, used, remaining: 100 - used, limit: 100, operation: 'passed', observedAt: at - 60000 },
    Eulerpool: { ...base, daily: 3, remaining: 1, operation: 'forbidden' },
    OpenAI: { ...base, operation: 'passed', inputTokens: 4, outputTokens: 1 },
  }
  return summarize(report)
}

test('consenso esplicito, ultimi 30 controlli e revoca anche durante una verifica in altra scheda', () => {
  const storage = store()
  assert.equal(appendHistory(storage, fixture()), null)
  assert.equal(storage.values.size, 0)
  setRetention(storage, [fixture()])
  assert.equal(readHistory(storage)?.length, 1)
  for (let i = 2; i <= 35; i++) appendHistory(storage, fixture(i))
  const saved = readHistory(storage)!
  assert.equal(saved.length, 30)
  assert.equal(saved[0].EODHD.used, 35)
  assert.equal(saved.at(-1)?.EODHD.used, 6)
  setRetention(storage, null)
  assert.equal(appendHistory(storage, fixture()), null)
  assert.equal(storage.values.size, 0)
})

test('solo giorno romano e campi autorizzati; nessun dato grezzo nemmeno dopo il ripristino', () => {
  const storage = store()
  const entry = fixture()
  assert.equal(entry.OpenAI.day, '2026-07-19')
  assert.equal(entry.Eulerpool.daily, 3)
  assert.equal(entry.OpenAI.outputTokens, 1)
  setRetention(storage, [entry])
  const raw = storage.getItem(historyKey)!
  assert.doesNotMatch(raw, /observedAt|"at"|PRY|secret|private|do-not-store/)
  storage.setItem(historyKey, raw.replace('"verified"', '"verified","raw":"private"'))
  appendHistory(storage, entry)
  assert.doesNotMatch(storage.getItem(historyKey)!, /private/)
  for (const bad of [
    '{',
    raw.replace('true', 'false'),
    raw.replace('verified', 'unknown'),
    raw.replace('2026-07-19', '2026-02-31'),
    raw.replace('"used":1', '"used":"private"'),
  ]) {
    storage.setItem(historyKey, bad)
    assert.throws(() => appendHistory(storage, entry))
    assert.equal(storage.getItem(historyKey), bad)
  }
  setRetention(storage, null)
  assert.equal(readHistory(storage), null)
})

test('andamento per servizio: accesso e prove sospese non contano come successi operativi', () => {
  const a = fixture()
  const b = fixture()
  b.EODHD.operation = 'outside'
  b.Eulerpool = { day: b.Eulerpool.day, state: 'skipped' }
  b.OpenAI = { day: b.OpenAI.day, state: 'verified' }
  assert.equal(trend(a.EODHD), 'passed')
  assert.equal(trend(a.Eulerpool), 'failure')
  assert.equal(trend(b.EODHD), 'access')
  assert.equal(trend(b.Eulerpool), 'skipped')
  assert.equal(trend(b.OpenAI), 'access')
  const html = renderToStaticMarkup(
    createElement(SubscriptionTimeline, {
      history: [b, a],
      retained: true,
      error: '',
      retain: () => {},
      record: () => {},
    }),
  )
  assert.match(html, /2 controlli/)
  assert.match(html, /data-trend="failure".*data-trend="skipped"/)
  assert.match(html, /Token: 4 in \/ 1 out/)
  assert.match(html, /Azzera cronologia/)
  assert.doesNotMatch(html, /private|PRY|do-not-store/)
})
