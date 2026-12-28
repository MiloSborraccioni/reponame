import assert from 'node:assert/strict'
import test from 'node:test'
import { parseReport } from '../server/eod.ts'
import { reconcile, conflict } from '../src/reconciliation.ts'
import type { Report } from '../src/market.ts'

const day = '2026-10-23'
const date = '2025-12-31'
const eod = parseReport(
  {
    General: { Name: 'Società', Code: 'PRY', Exchange: 'mi', ISIN: 'IT0004176001', UpdatedAt: day },
    Financials: {
      Income_Statement: {
        currency_symbol: 'EUR',
        yearly: { [date]: { date, totalRevenue: '100000000', netIncome: 0 } },
      },
      Balance_Sheet: {
        currency_symbol: 'EUR',
        yearly: { [date]: { date, totalStockholderEquity: 75000000 } },
      },
      Cash_Flow: { currency_symbol: 'EUR', yearly: { [date]: { date, freeCashFlow: -1000000 } } },
    },
  },
  'PRY.MI',
)
const euler: Report = {
  ...eod,
  source: 'Eulerpool',
  yearly: [{ ...eod.yearly[0], revenue: 98000000, fcf: 1000000, operatingCash: 9000000 }],
}

test('confronto Milano: soglia inclusiva, zero, cambio di segno e voci assenti restano distinti', () => {
  const result = reconcile(eod, euler, day)
  assert.deepEqual(result, reconcile(euler, eod, day))
  assert.equal(result.reason, undefined)
  assert.equal(result.comparable, 4)
  assert.deepEqual(
    result.values?.map((item) => item.gap),
    [2, 0, 0, null, 200],
  )
  assert.deepEqual(
    result.conflicts?.map((item) => item.label),
    ['Cassa libera'],
  )
  const pair = { base: euler, other: eod }
  assert.match(conflict(eod, pair, day)!, /cassa libera/)
  assert.equal(conflict(euler, pair, day), conflict(eod, pair, day))
  assert.equal(conflict(euler, undefined, day), undefined)
  assert.equal(conflict({ ...euler, yearly: eod.yearly }, pair, day), undefined)
})

test('nessun confronto tra azioni, mercati, valute, periodi o fonti incompatibili', () => {
  const p = eod.yearly[0]
  for (const patch of [
    { isin: 'IT0003128367' },
    { isin: undefined },
    { code: 'ALT.MI' },
    { exchange: 'F' },
    { asOf: '2027-01-01' },
    { yearly: [p, p] },
    { yearly: [{ ...p, date: '2024-12-31' }] },
    { yearly: [{ ...p, currency: 'USD' }] },
    { yearly: [{ ...p, filed: '2027-04-30' }] },
    { yearly: [{ ...p, revenue: null, income: null, equity: null, operatingCash: null, fcf: null }] },
    { yearly: [] },
  ])
    assert.ok(reconcile({ ...eod, ...patch }, euler, day).reason)
  assert.ok(reconcile(euler, euler, day).reason)
  const latest = reconcile({ ...eod, yearly: [{ ...p, date: '2026-06-30' }, p] }, euler, day)
  assert.equal(latest.date, date)
  assert.equal(latest.latest, false)
})
