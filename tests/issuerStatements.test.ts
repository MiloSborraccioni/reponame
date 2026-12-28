import assert from 'node:assert/strict'
import test from 'node:test'
import { marketQuery } from '../server/eod.ts'
import { annualGrowth } from '../src/financialMetrics.ts'
import { reportingCurrency, validCode, type Report } from '../src/market.ts'
import { prioritizedReport, reportGap } from '../src/sourcePriority.ts'
import { statementFacts } from '../src/statementFacts.ts'
import { checkStatements } from '../src/thesisEvidence.ts'
import { analyze, makeBook, readCSV } from '../src/book.ts'

const day = '2026-12-28'
const listings = [
  ['ABJ.XETRA', 'ABBN.SW', 'CH0012221716', 'CHF', 'USD'],
  ['1NESN.MI', 'NESN.SW', 'CH0038863350', 'CHF', 'CHF'],
  ['RRU.F', 'RR.LSE', 'GB00B63H8491', 'GBX', 'GBP'],
]
const raw = ([, code, isin, unit, currency]: string[]) => {
  const periods = (dates: string[]) =>
    Object.fromEntries(
      dates.map((date, i) => [
        date,
        {
          date,
          currency_symbol: currency,
          totalRevenue: 2 ** (8 - i) * 1e6,
          netIncome: 10000,
          operatingIncome: 20000,
          netDebt: 8000,
          totalStockholderEquity: 4000,
          totalAssets: 7000,
          freeCashFlow: 5000,
          totalCashFromOperatingActivities: 6000,
        },
      ]),
    )
  const values = {
    yearly: periods(Array.from({ length: 8 }, (_, i) => `${2025 - i}-12-31`)),
    quarterly: periods(
      code === 'ABBN.SW'
        ? ['2026-06-30', '2026-03-31', '2025-12-31', '2025-09-30', '2025-06-30']
        : ['2026-06-30', '2025-12-31', '2025-06-30'],
    ),
  }
  return {
    General: {
      Code: code.split('.')[0],
      Name: 'Titolo',
      Exchange: code.split('.')[1],
      ISIN: isin,
      CurrencyCode: unit,
      UpdatedAt: day,
    },
    Highlights: { PERatio: 10, ReturnOnEquityTTM: 0.1 },
    Financials: { Income_Statement: values, Balance_Sheet: values, Cash_Flow: values },
  }
}

test('conti esteri con stesso ISIN, nessun prezzo o multiplo estero e rapporti in valuta del bilancio', async (t) => {
  const env = process.env
  process.env = { ...env, EODHD_API_TOKEN: 'fixture' }
  t.after(() => {
    process.env = env
  })
  t.mock.method(Date, 'now', () => Date.parse(day + 'T19:00Z'))
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const path = new URL(url).pathname
    calls.push(path)
    return Response.json(raw(listings.find((x) => path.endsWith('/' + x[1]))!))
  })
  for (const [code, primary, isin, , currency] of listings) {
    assert.equal(validCode(primary), false)
    assert.equal(marketQuery({ action: 'history', code: primary }), null)
    const report = (await marketQuery({ action: 'report', code })) as Report
    assert.deepEqual(calls.splice(0), ['/api/fundamentals/' + primary])
    assert.equal(report.statementCode, primary)
    assert.equal(report.code, code)
    assert.equal(report.pe, null)
    assert.equal(report.roe, null)
    assert.equal(reportingCurrency(report), currency)
    assert.equal(reportGap(report, day), undefined)
    const data = statementFacts([report], 'yearly', '2025-12-31', day, isin)
    assert.equal(data.currency, currency)
    assert.equal(data.facts?.[1].selected?.value, 10000)
    assert.equal(annualGrowth(report.yearly, 'income', 3), 0)
    assert.equal(annualGrowth(report.yearly, 'revenue', 5), 100)
    for (const patch of [{ currency: 'XYZ' }, { revenue: null }, { date: '2023-12-31' }]) {
      const rows = report.yearly.slice()
      rows[1] = { ...rows[1], ...patch }
      assert.equal(annualGrowth(rows, 'revenue', 3), null)
    }
    const [symbol, venue] = code.split('.')
    const book = makeBook(
      readCSV(
        `symbol;name;exchange;sector;currency;quantity;cost;price;isin\n${symbol};Titolo;${venue};Industria;EUR;1;12;14;${isin}`,
      ),
      1.1,
      day,
      day,
      false,
    )
    const checked = checkStatements(analyze(book).rows[0], { report }, day)
    assert.equal(checked.annual?.salesYoY, 100)
    assert.equal(!!checked.quarter, primary === 'ABBN.SW')
  }
})

test('nessun trasferimento di bilancio se ISIN, mercato o valuta non coincidono', async (t) => {
  const env = process.env
  process.env = { ...env, EODHD_API_TOKEN: 'fixture' }
  t.after(() => {
    process.env = env
  })
  let clock = Date.parse(day + 'T21:00Z')
  t.mock.method(Date, 'now', () => clock)
  let response = raw(listings[0])
  t.mock.method(globalThis, 'fetch', async () => Response.json(response))
  for (const change of [{ ISIN: listings[1][2] }, { Exchange: 'MI' }, { CurrencyCode: 'EUR' }]) {
    clock += 3600001
    response = raw(listings[0])
    Object.assign(response.General, change)
    await assert.rejects(async () => marketQuery({ action: 'report', code: listings[0][0] }), { status: 422 })
  }
})

test('priorità alla sede di pubblicazione per i soli bilanci e controllo dell’identità anche nel browser', async (t) => {
  const [code, statementCode, isin] = listings[0]
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)).action)
    return Response.json({ code, statementCode, isin, exchange: 'SW', yearly: [], quarterly: [] })
  })
  await assert.rejects(prioritizedReport(code, { market: true, eulerpool: true }), /ISIN/)
  assert.deepEqual(calls, ['report'])
})
