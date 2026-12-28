import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, supported } from '../server/intelligence.ts'
import { developments, nextCodes, readingsFor, type Monitor, type Reading } from '../src/intelligenceData.ts'
const at = Date.parse('2026-05-11T06:00:00Z')
const codes = ['A.US', 'B.US', 'C.US', 'D.US']
const reading = (code: string, estimate: number): Reading => ({
  code,
  quote: null,
  news: null,
  earnings: {
    fetchedAt: at,
    expiresAt: at + 900000,
    items: [
      {
        periodEnd: '2026-03-31',
        reportDate: '2026-05-18',
        actual: null,
        estimate,
        upcoming: true,
        currency: 'USD',
        surprisePct: null,
        session: null,
      },
    ],
  },
})
test('rotazione, confronto omogeneo per titolo e notifica esplicita', () => {
  const m: Monitor = { codes, briefing: 'save', materialAlerts: true }
  assert.equal(supported(codes, 50), true)
  assert.equal(supported(codes), false)
  const a = advance(m, {}, { at, readings: nextCodes(m).map((c) => reading(c, 10)) }, true)
  assert.deepEqual(nextCodes(a.next), ['D.US'])
  const b = advance(a.next, {}, { at: at + 900000, readings: [reading('D.US', 10)] }, true)
  assert.equal(b.next.editions?.morning?.signals.length, 4)
  assert.equal(readingsFor(b.next, 'B.US')?.latest.at, at)
  const latest = { at: at + 1800000, readings: nextCodes(b.next).map((c) => reading(c, 9)) }
  const c = advance(b.next, {}, latest, true)
  assert.equal(c.next.prior?.at, at)
  assert.equal(c.push, true)
  assert.equal(advance({ ...b.next, materialAlerts: false }, {}, latest).push, false)
  assert.equal(advance(b.next, c.notified, latest).push, false)
})
test('revisioni e parole chiave non confrontano valute, vecchie notizie o società diverse', () => {
  const a = reading('A.US', 10),
    b = reading('A.US', 12)
  a.earnings!.items[0].currency = 'EUR'
  a.news = { fetchedAt: at, expiresAt: at + 900000, items: [] }
  b.news = {
    ...a.news,
    items: [0, 2].map((d) => ({
      link: `https://example.org/${d}`,
      title: 'Profit warning',
      date: new Date(at - 86400000 * d).toISOString(),
      source: 'example.org',
      polarity: null,
    })),
  }
  assert.equal(developments(b, a, at).revisions.length, 0)
  assert.equal(developments(b, a, at).headlines.length, 1)
  assert.equal(developments(b, { ...a, code: 'B.US' }, at).headlines.length, 0)
})
