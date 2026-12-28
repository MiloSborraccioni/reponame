import assert from 'node:assert/strict'
import test from 'node:test'
import ecb from '../src/ecb.json' with { type: 'json' }
import { historyTrace, nearestObservation, usdTranslation } from '../src/macroHistory.ts'

test('il cursore raggiunge ogni rilevazione BCE, inclusi gli estremi e i dati mensili', () => {
  for (const item of ecb) {
    const { dots, low, high } = historyTrace(item)
    assert.equal(dots.length, item.points.length)
    assert.equal(nearestObservation(-0.1, dots.length), 0)
    assert.equal(nearestObservation(1.1, dots.length), dots.length - 1)
    item.points.forEach(({ date, value }, index) => {
      const { x, y } = dots[index]
      const selected = dots[nearestObservation(x / 100, dots.length)]
      assert.equal(selected.date, date)
      assert.equal(selected.value, value)
      assert.ok(y >= 10 && y <= 90)
      assert.ok(value >= low.value && value <= high.value)
    })
  }
})

test('i tassi sui depositi procedono per variazioni effettive, senza date intermedie', () => {
  const points = [
    { date: '2020-01-01', value: -0.5 },
    { date: '2023-01-01', value: 0 },
    { date: '2023-01-16', value: 0.5 },
  ]
  const item = { name: 'Depositi BCE', key: 'FM/test', unit: '%', points }
  assert.equal(historyTrace(item).path, 'M0 90H50V50H100V10')
  assert.equal(historyTrace({ ...item, key: 'YC/test' }).path, 'M0 90L50 50L100 10')
  assert.equal(nearestObservation(0.24, 3), 0)
  assert.equal(nearestObservation(0.26, 3), 1)
})

test('storici costanti e una sola osservazione restano centrati e leggibili', () => {
  const point = { date: '2026-01', value: 2 }
  const item = { name: 'IPCA', key: 'HICP/test', unit: '%', points: [point] }
  assert.equal(historyTrace(item).path, 'M50 50')
  assert.equal(nearestObservation(1, 1), 0)
  const flat = historyTrace({ ...item, points: [point, { ...point, date: '2026-02' }] })
  assert.deepEqual(flat.ticks, [50])
  assert.equal(flat.path, 'M0 50L100 50')
})

test('effetto su titoli USD in euro: rapporto inverso dalla base scelta, a prezzi costanti', () => {
  assert.ok(Math.abs(usdTranslation(1000, 1, 1.25)! + 200) < 1e-8)
  assert.equal(usdTranslation(1000, 1.25, 1), 250)
  assert.equal(usdTranslation(1000, 1.1, 1.1), 0)
  assert.equal(usdTranslation(1000, 0, 1.1), null)
  assert.equal(usdTranslation(1000, 1.1, 0), null)
})
