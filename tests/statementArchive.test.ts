import assert from 'node:assert/strict'
import test from 'node:test'
import { eulerDirectory } from '../server/directory.ts'
import { parseReport } from '../server/eod.ts'
import { eulerReport } from '../server/eulerpool.ts'
import { statementLimits } from '../src/market.ts'

const item = eulerDirectory('MI').get('PRY.MI')!
const dates = (count: number, step: number) =>
  Array.from({ length: count }, (_, i) => new Date(Date.UTC(2026, -step * i, 0)).toISOString().slice(0, 10))

test('EODHD: quattro decenni di bilanci e periodi infrannuali, anche con flussi mancanti', () => {
  const rows = (dates: string[]) =>
    Object.fromEntries(dates.map((date) => [date, { date, currency_symbol: 'GBP', totalRevenue: 100 }]))
  const yearly = rows(dates(41, 12))
  const quarterly = rows(dates(164, 3))
  const cash = { ...yearly['1985-12-31'], freeCashFlow: 10 }
  const data = {
    General: { Name: 'Esempio', Code: 'RR', UpdatedAt: '2026-09-30' },
    Financials: {
      Income_Statement: { yearly, quarterly },
      Cash_Flow: { yearly: { cash } },
    },
  }
  const report = parseReport(data, 'RR.LSE')
  assert.equal(report.yearly.length, 41)
  assert.equal(report.quarterly.length, 164)
  assert.equal(report.yearly.at(-1)?.date, '1985-12-31')
  assert.equal(report.yearly.at(-1)?.fcf, 10)
  assert.equal(report.yearly.at(-2)?.fcf, null)
  Object.assign(yearly, { duplicate: yearly['2000-12-31'], pending: { ...cash, final: false } })
  const revised = parseReport(data, 'RR.LSE')
  assert.equal(revised.yearly.length, 41)
  assert.equal(revised.yearly.find((p) => p.date === '2000-12-31')?.revenue, null)
  assert.equal(revised.yearly.at(-1)?.revenue, 100)
  assert.ok(revised.warnings?.some((w) => w.includes('duplicate')))
})

test('Eulerpool: conserva gli esercizi precedenti al 2018; i trimestri non ereditano la cassa annuale', () => {
  const kpi = dates(12, 12).map((period) => ({ period, currency: 'EUR', revenue: 10e6, netIncome: 1e6 }))
  const flows = kpi.map(({ period }) => ({ period, netIncomeStartingLine: 1, fcf: 0.7 }))
  const quarters = dates(83, 3).map((period) => ({ period, revenue: 2 }))
  const report = eulerReport(item, null, { isin: item.isin, kpi }, flows, quarters, '2026-09-30')
  assert.equal(report.yearly.length, 12)
  assert.equal(report.yearly.at(-1)?.date, '2014-12-31')
  assert.equal(report.yearly.at(-1)?.fcf, 700000)
  assert.equal(report.quarterly.length, 83)
  assert.equal(report.quarterly.at(-1)?.revenue, 2e6)
  assert.equal(report.quarterly.at(-1)?.fcf, null)
})

test('limiti per frequenza: la riga duplicata sul confine non diventa un valore certo', () => {
  const rows = (count: number, step: number) => {
    const input = dates(count + 3, step).map((date) => ({
      period: date,
      date,
      currency: 'EUR',
      currency_symbol: 'EUR',
      revenue: 1,
      totalRevenue: 1,
    }))
    return [...input, input[count - 1]]
  }
  const yearly = rows(statementLimits.yearly, 12)
  const quarterly = rows(statementLimits.quarterly, 3)
  for (const report of [
    eulerReport(item, null, { isin: item.isin, kpi: yearly }, [], quarterly, '2026-09-30'),
    parseReport(
      {
        General: { Name: 'Esempio', Code: 'PRY', UpdatedAt: '2026-09-30' },
        Financials: { Income_Statement: { yearly: { ...yearly }, quarterly: { ...quarterly } } },
      },
      'PRY.MI',
    ),
  ]) {
    for (const key of ['yearly', 'quarterly'] as const) {
      assert.equal(report[key].length, statementLimits[key])
      assert.equal(report[key].at(-1)?.revenue, null)
      assert.ok(report[key].at(-2)?.revenue)
    }
  }
})
