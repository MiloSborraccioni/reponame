import assert from 'node:assert/strict'
import test from 'node:test'
import { parseReport, parseScreen } from '../server/eod.ts'
import { eulerCandidate } from '../server/eulerpool.ts'
import { analyze, makeBook } from '../src/book.ts'
import type { Report } from '../src/market.ts'
import { opportunities } from '../src/opportunities.ts'
import { reviewOpportunity } from '../src/opportunityReview.ts'
import { reportGap } from '../src/sourcePriority.ts'
import { checkStatements } from '../src/thesisEvidence.ts'
import { previewInput, validateRequest } from '../src/thesisProtocol.ts'

const day = '2026-05-18'
const code = 'SYN.MI'
const isin = 'ZZ0000000008'
const stock = {
  symbol: 'SYN',
  name: 'Sintetica',
  sector: 'Industria',
  currency: 'EUR',
  exchange: 'MI',
  quantity: 1,
  price: 12,
  cost: 10,
  isin,
} as const
const position = analyze(makeBook([stock], 1, day, day)).rows[0]
const item = { ...stock, symbol: code, mic: 'XMIL', country: 'Italy', market: 'Milan', cap: '' }
const metrics = { isin, currency: 'EUR', valuation: { marketCap: 1000 }, perShare: { eps: 1 } }
const bars = [11, 12, 13, 14, 15, 18].map((d, i) => ({
  date: `2026-05-${d}`,
  currency: 'EUR',
  final: true,
  adjusted_close: 11.6 + 0.08 * i,
  close: 17,
}))
const screen = eulerCandidate(item, metrics, bars, day)
const idea = opportunities([screen], 'MI', day).ideas[0]
const current = { date: '2025-12-31', filing_date: '2026-03-10', currency_symbol: 'EUR' }
const prior = { ...current, date: '2024-12-31', filing_date: '2025-03-10' }
const income = { ...current, netIncome: 10, totalRevenue: 120, operatingIncome: 18 }
const cash = { ...current, totalCashFromOperatingActivities: 12, freeCashFlow: 8 }
const balance = { ...current, totalStockholderEquity: 100, netDebt: 10 }
const raw = () => ({
  General: { Code: 'SYN', Name: stock.name, Exchange: 'MI', ISIN: isin, UpdatedAt: day },
  Highlights: { PERatio: 12, MostRecentQuarter: current.date },
  Financials: {
    Income_Statement: {
      yearly: { current: income, prior: { ...income, ...prior, totalRevenue: 100, operatingIncome: 15 } },
      quarterly: { current: { ...income, filing_date: '2026-01-30' }, prior: { ...income, ...prior } },
    },
    Balance_Sheet: { yearly: { current: balance } },
    Cash_Flow: {
      yearly: { current: cash, prior: { ...cash, ...prior } },
      quarterly: { current: { ...cash, filing_date: '2026-01-30' } },
    },
  },
})
const check = (r: Report) => reviewOpportunity(idea, r, day).status
const evidence = (report: Report) => checkStatements(position, { report }, day)
function preview(report: Report) {
  const options = { shareReports: true, shareDraft: false }
  const profile = { strategy: 'Growth', currency: 'EUR', demo: false } as const
  const thesis = {
    strategy: 'Growth',
    idea: '',
    watch: '',
    invalid: '',
    review: '',
    state: '',
    target: '',
    floor: '',
  }
  const input = previewInput(profile, null, evidence(report), thesis, options)
  const ctx = validateRequest({ ...options, consent: true, input }, day)
  assert.ok(ctx)
  return ctx
}

test('lo screener usa la stessa chiusura rettificata per P/E e rendimento, non il prezzo grezzo', () => {
  assert.equal(screen.price, 12)
  assert.equal(screen.week, (12 / 11.6 - 1) * 100)
  assert.equal(idea.pe, 12)
  const report = parseReport(raw(), code)
  assert.equal(check(report), 'qualified')
  assert.equal(reportGap(report, day), undefined)
  assert.equal(preview(report).source?.partial, false)
  assert.equal(preview(report).A?.fcfToIncome, 80)
})

test('duplicati patrimoniali e di cassa non dipendono dall’ordine né cancellano il conto economico', () => {
  const other = { ...cash, freeCashFlow: -8 }
  for (const pair of [
    [cash, other],
    [other, cash],
  ]) {
    const data = raw()
    Object.assign(data.Financials.Cash_Flow.yearly, { current: pair[0], duplicate: pair[1] })
    const report = parseReport(data, code)
    assert.equal(check(report), 'incomplete')
    assert.ok(reportGap(report, day))
    assert.equal(report.yearly[0].operatingCash, null)
    const ctx = preview(report)
    assert.equal(ctx.A?.salesYoY, 20)
    assert.equal(ctx.A?.fcfToIncome, null)
    assert.equal(ctx.source?.partial, true)
  }
  const data = raw()
  Object.assign(data.Financials.Balance_Sheet.yearly, { duplicate: { ...balance, netDebt: 200 } })
  const report = parseReport(data, code)
  assert.equal(report.yearly[0].equity, null)
  assert.equal(report.yearly[0].fcf, 8)
  assert.equal(check(report), 'incomplete')
})

test('il deposito di un prospetto supplementare non eredita la data del conto economico', () => {
  for (const filing_date of ['2026-06-01', '2025-12-30', '2026-02-30', 'errata', '2026-03-11']) {
    const data = raw()
    data.Financials.Cash_Flow.yearly.current = { ...cash, filing_date }
    data.Financials.Balance_Sheet.yearly.current = { ...balance, filing_date }
    const report = parseReport(data, code)
    assert.equal(check(report), 'incomplete')
    assert.equal(report.yearly[0].netDebt, null)
    assert.equal(preview(report).A?.fcfMargin, null)
    assert.equal(preview(report).T?.fcfToIncome, 80)
  }
  const data = raw()
  data.Financials.Income_Statement.yearly.current = { ...income, filing_date: '' }
  data.Financials.Balance_Sheet.yearly.current = { ...balance, filing_date: '2026-03-11' }
  const report = parseReport(data, code)
  assert.equal(check(report), 'incomplete')
  assert.equal(preview(report).A?.fcfMargin, null)
  assert.equal(preview(report).A?.operatingMargin, 15)
})

test('fine trimestre ≠ aggiornamento; un deposito successivo alla fonte non entra nell’anteprima', () => {
  const data = raw()
  data.General.UpdatedAt = ''
  const undated = parseReport(data, code)
  assert.equal(undated.asOf, '')
  assert.equal(undated.yearly[0].revenue, 120)
  assert.ok(reportGap(undated, day))
  assert.equal(check(undated), 'incomplete')
  assert.throws(() => evidence(undated), /data della fonte/)
  data.General.UpdatedAt = '2026-02-01'
  const report = { ...parseReport(raw(), code), asOf: data.General.UpdatedAt }
  for (const r of [report, parseReport(data, code)]) {
    assert.equal(check(r), 'incomplete')
    assert.ok(reportGap(r, day))
    const ctx = preview(r)
    assert.equal(ctx.A, undefined)
    assert.equal(ctx.T?.date, current.date)
    assert.equal(ctx.source?.partial, true)
  }
})

test('stime retrodatate escluse anche quando affiancano una riga consuntiva', () => {
  const data = raw()
  Object.assign(data.Financials.Cash_Flow.yearly, { estimate: { ...cash, forecast: true, freeCashFlow: -8 } })
  Object.assign(data.Financials.Income_Statement.yearly, { prior: { ...income, ...prior, is_estimate: 1 } })
  Object.assign(data.Financials.Balance_Sheet.yearly, { current: { ...balance, type: 'FORECAST' } })
  const report = parseReport(data, code)
  assert.equal(report.yearly.length, 1)
  assert.equal(report.yearly[0].equity, null)
  assert.equal(preview(report).A?.fcfToIncome, 80)
  assert.equal(preview(report).A?.salesYoY, null)
  assert.equal(check(report), 'incomplete')
  const row = {
    code: stock.symbol,
    name: stock.name,
    exchange: 'MI',
    currency_symbol: 'EUR',
    adjusted_close: 12,
    earnings_share: 1,
    refund_5d_p: 3,
    market_capitalization: 1e9,
    last_day_data_date: day,
    estimated: true,
  }
  assert.deepEqual(parseScreen({ data: [row] }, 'MI'), [])
  assert.equal(
    eulerCandidate(item, { ...metrics, perShare: { eps: 1, estimated: true } }, bars, day).eps,
    null,
  )
  assert.throws(() => eulerCandidate(item, metrics, [{ ...bars[0], projected: true }, ...bars.slice(1)], day))
})

test('perdite ambigue o non ancora pubblicate non sono esclusioni economiche definitive', () => {
  const report = parseReport(raw(), code)
  const [year, previous] = report.yearly
  const loss = { ...year, income: -1 }
  const q = { ...loss, date: '2026-03-31', filed: day }
  for (const r of [
    { ...report, yearly: [loss, year, previous] },
    { ...report, yearly: [{ ...loss, filed: '2026-06-01' }, previous] },
    { ...report, quarterly: [q, q] },
    { ...report, quarterly: [{ ...q, filed: '2026-06-01' }] },
  ]) {
    assert.equal(check(r), 'incomplete')
    assert.ok(reportGap(r, day))
  }
  assert.equal(check({ ...report, yearly: [loss, previous] }), 'excluded')
})
