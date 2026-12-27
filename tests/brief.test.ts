import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, execute, makeBook, type Book, type Stock, type Trade } from '../src/book.ts'
import { analystContext, impact, marketBrief, portfolioBrief } from '../src/brief.ts'

const date = '2026-01-05'
const stock: Stock = {
  symbol: 'ALFA',
  exchange: 'MIL',
  name: 'Azienda privata',
  sector: 'Industria',
  currency: 'EUR',
  quantity: 12,
  cost: 40,
  price: 50,
}
const book = makeBook(
  [
    stock,
    { ...stock, symbol: 'BETA', currency: 'USD', quantity: 10 },
    { ...stock, symbol: 'ALFA', exchange: 'PAR', sector: 'Salute', quantity: 5 },
  ],
  1.25,
  date,
  date,
)
const model = { eps: 2, multiple: 20, growth: 10, years: 5, discount: 10, date, source: 'Fonte privata' }
const trade: Trade = {
  date,
  symbol: 'MIL:ALFA',
  type: 'Vendita',
  price: 45,
  fee: 2,
  qty: 2,
  tactical: true,
  note: 'Nota privata',
  fx: 1,
}
const brief = (b: Book) =>
  portfolioBrief(b, analyze(b), (_s, t) => (t?.state === 'Invalidata' ? t.state : ''))
const emptyMarkets = marketBrief([], [])

test('pesi convertiti, settori e impatti a cambi invariati', () => {
  const b = brief(book)
  assert.deepEqual(b.sectors, [
    { name: 'Industria', weight: 80 },
    { name: 'Salute', weight: 20 },
  ])
  assert.equal(b.usd, 32)
  assert.equal(b.holdings[0].s.weight, 48)
  assert.equal(impact(b.usd, -5), '-1,60%')
  assert.equal(impact(b.sectors[0].weight, -10), '-8,00%')
  assert.equal(impact(48, 10), '+4,80%')
  assert.equal(impact(0, -5), '0,00%')
})

test('avvisi e stime usano la coppia borsa/simbolo, non contano posizioni chiuse né stime invalide', () => {
  const thesis = {
    idea: 'Idea privata',
    watch: 'Riservato',
    strategy: '',
    invalid: '',
    review: date,
    target: '',
    floor: '',
    state: 'Invalidata',
  }
  const b = brief({
    ...book,
    theses: { 'PAR:ALFA': thesis, 'PAR:CHIUSA': thesis },
    models: {
      'MIL:ALFA': { ...model, eps: 3 },
      'PAR:ALFA': model,
      'MIL:BETA': { ...model, eps: 0 },
      'PAR:CHIUSA': model,
    },
  })
  assert.deepEqual(
    b.alerts.map((h) => h.s.id),
    ['PAR:ALFA'],
  )
  assert.equal(b.alertWeight, 20)
  assert.equal(b.undefinedWeight, 80)
  assert.equal(b.coverage, 68)
  assert.equal(b.belowPrice, 20)
  assert.deepEqual(
    b.valued.map((h) => h.s.id),
    ['PAR:ALFA', 'MIL:ALFA'],
  )
  assert.ok(Math.abs(b.valued[0].estimates[1].gap + 20) < 1e-7)
  assert.doesNotMatch(analystContext(b, emptyMarkets, true), /privat|Riservato|Invalidata|CHIUSA|2026/)
})

test('tattiche: P/L sul carico ceduto aggregato, senza confondere dividendi, incassi e vendite ordinarie', () => {
  const dividend = execute(book, { ...trade, type: 'Dividendo' })
  assert.equal(brief(dividend).saleReturn, null)
  const sale = execute(dividend, trade)
  const second = execute(sale, { ...trade, symbol: 'MIL:BETA', price: 35, fee: 0, fx: 2 })
  const b = brief(execute(second, { ...trade, tactical: false }))
  assert.equal(b.sales, 2)
  assert.equal(b.tactical.length, 3)
  assert.equal(b.tacticalShare, 75)
  assert.equal(b.saleReturn, 2.5) // (8 - 5) / (80 + 40)
  assert.doesNotMatch(analystContext(b, emptyMarkets, true), /Nota privata|Vendita|Dividendo|2026/)
})

test('macro: punti base e cambi distinti; una notizia ufficiale per fonte, con data in Italia', () => {
  const news = {
    source: 'Fed',
    title: 'Meeting',
    date: '2026-01-05T23:30:00Z',
    link: 'https://www.federalreserve.gov/test',
  }
  const m = marketBrief(
    [
      {
        key: 'FM/DEPO',
        name: 'Depositi',
        unit: '%',
        points: [
          { date, value: 2 },
          { date: '2026-02-01', value: 1.75 },
        ],
      },
      {
        key: 'EXR/USD',
        name: 'EUR/USD',
        unit: 'USD',
        points: [
          { date, value: 1 },
          { date: '2026-01-06', value: 1.01 },
        ],
      },
      { key: 'YC/AAA', name: 'AAA', unit: '%', points: [{ date, value: 2 }] },
      { key: 'YC/BBB', name: 'BBB', unit: '%', points: [] },
    ],
    [
      { ...news, title: 'Archivio', date: '2025-10-01' },
      {
        ...news,
        title: 'Non ufficiale',
        date: '2026-12-01',
        link: 'https://www.federalreserve.gov.invalid/',
      },
      news,
    ],
  )
  assert.deepEqual(
    m.indicators.map((r) => r.change),
    ['-25,0 pb', '+1,00%', ''],
  )
  assert.deepEqual(m.headlines, [{ ...news, date: '2026-01-06' }])
  const text = analystContext(brief(book), m, false)
  assert.match(text, /\[M2\] BCE · EUR\/USD/)
  assert.match(text, /\[N1\] Fed · 2026-01-06: "Meeting"/)
  assert.doesNotMatch(text, /ALFA|BETA|Industria|Salute|https:|Archivio/)
})

test('stessi pesi, stesso contesto: nessun importo, costo, controvalore, borsa, nome o dato di seduta', () => {
  const changed = {
    ...book,
    stocks: book.stocks.map((s) => ({
      ...s,
      name: 'Riservato',
      exchange: 'ALT',
      cost: 6789,
      price: s.price * 42,
      quantity: s.quantity * 37,
      dayEUR: 4567,
      change: 26,
    })),
  }
  const text = analystContext(brief(book), emptyMarkets, true)
  assert.match(text, /ALFA · Industria · 48,0%/)
  assert.doesNotMatch(text, /Azienda|MIL|PAR|€|\$/)
  assert.equal(analystContext(brief(changed), emptyMarkets, true), text)
  assert.match(analystContext(brief({ ...book, demo: true }), emptyMarkets, false), /Portafoglio simulato/)
})

test('contesto limitato sulle 500 posizioni e nessuna divisione per zero a portafoglio vuoto', () => {
  const stocks = Array.from({ length: 500 }, (_, i) => ({
    ...stock,
    symbol: `ABC${i}`,
    sector: 'X'.repeat(100),
  }))
  const text = analystContext(brief(makeBook(stocks, 1, date)), emptyMarkets, true)
  assert.ok(text.length <= 12000)
  assert.match(text, /Altre posizioni: 97,0%/)
  assert.doesNotMatch(text, /ABC15/)
  const empty = brief(makeBook([], 1, date))
  assert.equal(empty.usd, 0)
  assert.equal(empty.saleReturn, null)
  assert.equal(analystContext(empty, emptyMarkets, true), '[P] Nessuna posizione aperta.')
})
