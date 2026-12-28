import assert from 'node:assert/strict'
import test from 'node:test'
import { financialSeries } from '../src/financialMetrics.ts'
import type { Period } from '../src/market.ts'

function period(date: string, data: Partial<Period> = {}): Period {
  return {
    date,
    currency: 'EUR',
    filed: null,
    revenue: 100,
    income: 10,
    operating: 20,
    assets: 500,
    equity: 200,
    netDebt: 40,
    operatingCash: 14,
    fcf: 8,
    ...data,
  }
}

test('crescita a/a per chiusura omologa, anche se mancano trimestri intermedi', () => {
  const periods = [
    period('2025-06-30', { revenue: 125 }),
    period('2025-03-31'),
    period('2024-06-30'),
    period('2024-03-31', { revenue: 200 }),
    period('2023-12-31'),
  ]
  const { points } = financialSeries(periods, 'revenue')
  assert.deepEqual(
    points.map((p) => p.change),
    [null, null, null, -50, 25],
  )
  assert.deepEqual(points.at(-1)?.previous, { date: '2024-06-30', value: 100 })
  assert.equal(periods[0].date, '2025-06-30')
})

test('esercizi di 52/53 settimane sì; chiusure lontane, ambigue o non valide no', () => {
  const current = period('2025-02-01')
  const point = (...dates: string[]) =>
    financialSeries([current, ...dates.map((date) => period(date))], 'assets').points.at(-1)!
  assert.equal(point('2024-01-27').change, 0)
  assert.equal(point('2024-02-03').change, 0)
  assert.equal(point('2024-03-31').change, null)
  assert.equal(point('2024-01-32').change, null)
  assert.equal(point('2024-02-01', '2024-02-03').change, null)
  assert.match(point('2023-02-01').warning!, /assente/)
})

test('margini e conversione: livelli percentuali, variazioni in punti percentuali', () => {
  const periods = [period('2025-12-31'), period('2024-12-31', { income: -10 })]
  const latest = (key: 'operatingMargin' | 'netMargin' | 'fcfMargin' | 'conversion') =>
    financialSeries(periods, key).points.at(-1)!
  assert.equal(latest('operatingMargin').value, 20)
  assert.equal(latest('netMargin').change, 20)
  assert.equal(latest('fcfMargin').value, 8)
  assert.equal(latest('conversion').value, 80)
  assert.equal(latest('conversion').change, null)
  assert.match(latest('conversion').warning!, /Anno precedente/)
  assert.equal(financialSeries([period('2024-12-31', { fcf: -5 })], 'conversion').points[0].value, -50)
})

test('un margine invariato non genera barre di crescita per errori in virgola mobile', () => {
  const periods = [27e9, 27e9 / 1.035].map((revenue, i) =>
    period(`${2025 - i}-12-31`, { revenue, income: revenue * 0.09 }),
  )
  assert.equal(financialSeries(periods, 'netMargin').points[1].change, 0)
})

test('ricavi e utile non positivi o mancanti non sono denominatori validi', () => {
  for (const base of [0, -10, null, NaN, Infinity]) {
    const periods = [period('2025-12-31', { revenue: base, income: base })]
    for (const key of ['operatingMargin', 'conversion'] as const) {
      const [p] = financialSeries(periods, key).points
      assert.equal(p.value, null)
      assert.ok(p.warning)
    }
  }
})

test('assenza, zero e cambio di segno restano distinti anche nei flussi di cassa', () => {
  const latest = (fcf: number | null, prior: number | null) =>
    financialSeries([period('2025-12-31', { fcf }), period('2024-12-31', { fcf: prior })], 'fcf').points.at(
      -1,
    )!
  assert.equal(latest(null, 10).value, null)
  assert.equal(latest(0, 10).change, -100)
  assert.equal(latest(10, 0).previous?.value, 0)
  for (const p of [latest(10, 0), latest(-2, 10), latest(10, -2), latest(10, null)]) {
    assert.equal(p.change, null)
    assert.ok(p.warning)
  }
})

test('mai importi su scala comune o crescita fra valute diverse o sconosciute', () => {
  for (const currency of ['USD', 'n.d.', '', 'XXX']) {
    const periods = [period('2025-12-31'), period('2024-12-31', { currency })]
    const { points, mixed } = financialSeries(periods, 'income')
    assert.ok(mixed)
    assert.equal(points[0].value, null)
    assert.equal(points[1].value, 10)
    assert.equal(points[1].previous, null)
    assert.equal(points[1].change, null)
    assert.match(points[1].warning!, /Valuta/)
  }
  assert.equal(financialSeries([period('2025-12-31', { currency: 'n.d.' })], 'revenue').currency, null)
  assert.deepEqual(financialSeries([], 'revenue').points, [])
})
