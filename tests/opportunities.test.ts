import assert from 'node:assert/strict'
import test from 'node:test'
import { parseScreen } from '../server/eod.ts'
import { marketDate, type Candidate } from '../src/market.ts'
import { noFilters, opportunities, shortlist } from '../src/opportunities.ts'

const day = '2026-05-18' // Monday
function stock(code: string, patch: Partial<Candidate> = {}): Candidate {
  return {
    code: `${code}.MI`,
    name: `${code} SpA`,
    date: day,
    price: 12,
    eps: 1,
    cap: 1e9,
    sector: 'Software',
    week: 3,
    yieldPct: null,
    ...patch,
  }
}
const screen = (rows: Candidate[]) => opportunities(rows, 'MI', day)

test('screener: usa i campi normalizzati, senza moltiplicare una seconda volta le percentuali', () => {
  const item = {
    code: 'NOVA',
    name: 'Nova',
    sector: 'Industria',
    exchange: 'MI',
    currency_symbol: '€',
    market_capitalization: 20e9,
    adjusted_close: 54,
    earnings_share: '5',
    refund_5d_p: '3.1',
    dividend_yield: 0.034,
    last_day_data_date: day,
  }
  const sample = parseScreen({ data: [item, { ...item, currency_symbol: '$' }] }, 'MI')
  const { ideas } = screen(sample)
  assert.equal(ideas.length, 1)
  assert.equal(ideas[0].pe, 10.8)
  assert.equal(ideas[0].week, 3.1)
  assert.equal(ideas[0].yieldPct!.toFixed(1), '3.4')
  assert.ok(ideas[0].income && ideas[0].momentum)
})

test('nessuna quota da riempire: anche i 100 maggiori titoli possono essere tutti esclusi', () => {
  const rows = Array.from({ length: 100 }, (_, i) => stock(`S${i}`, { cap: 1e12 - i, week: 1.99 }))
  const { ideas, excluded } = screen(rows)
  assert.equal(excluded.weak, 100)
  assert.deepEqual(shortlist(ideas).picks, [])
  assert.deepEqual(screen([]).ideas, [])
})

test('più conferme, P/E, data e ticker: classifica stabile, non per capitalizzazione', () => {
  const rows = [
    stock('BIG', { cap: 1e12, price: 8, date: '2026-05-15' }),
    stock('Z', { price: 8 }),
    stock('B', { price: 8 }),
    stock('A', { price: 14, week: -2, yieldPct: 3 }),
    stock('BOTH', { price: 16, week: 2, yieldPct: 3 }),
  ]
  const { ideas } = screen(rows)
  assert.deepEqual(ideas, screen(rows.toReversed()).ideas)
  assert.deepEqual(
    shortlist(ideas).picks.map((r) => r.code),
    ['BOTH.MI', 'B.MI', 'Z.MI'],
  )
  assert.equal(rows[0].code, 'BIG.MI')
})

test('rifiuta dati incerti, anomalie, perdita e duplicati senza ricostruire valori mancanti', () => {
  const rows = [
    stock('A', { eps: null }),
    stock('B', { week: null, yieldPct: 5 }),
    stock('C', { week: NaN }),
    stock('D', { eps: Infinity }),
    stock('E', { yieldPct: -1 }),
    stock('F', { eps: 0 }),
    stock('G', { eps: -1 }),
    stock('H', { price: 3.99 }),
    stock('I', { price: 35.01 }),
    stock('J', { week: 8.01 }),
    stock('K', { week: -2.01, yieldPct: 6 }),
    stock('L', { yieldPct: 8.01 }),
    stock('M'),
    stock('M', { week: 1 }),
    stock('N', { price: Infinity }),
    stock('O', { cap: -1 }),
    stock('P', { code: 'P.US' }),
    stock('Q', { code: 'Q Q.MI' }),
    stock('R', { name: ' ' }),
    stock('S', { price: 0 }),
    stock('T', { price: 4, week: 8, yieldPct: 8 }),
  ]
  const { ideas, excluded } = screen(rows)
  assert.deepEqual(
    ideas.map((r) => r.code),
    ['T.MI'],
  )
  assert.equal(excluded.missing, 5)
  assert.equal(excluded.valuation, 4)
  assert.equal(excluded.extremes, 3)
  assert.equal(excluded.duplicate, 2)
  assert.equal(excluded.invalid, 6)
  assert.equal(Object.values(excluded).reduce((n, count) => n + count, 0) + ideas.length, rows.length)
})

test('freschezza per giorno del listino: confine incluso, niente date impossibili, future o festive nel weekend', () => {
  const { ideas, excluded } = screen([
    stock('A', { date: '2026-05-13' }),
    stock('B', { date: '2026-05-12' }),
    stock('C', { date: '2026-05-19' }),
    stock('D', { date: '2026-02-30' }),
    stock('E', { date: '2026-05-17' }),
    stock('F', { date: '' }),
  ])
  assert.deepEqual(
    ideas.map((r) => r.code),
    ['A.MI'],
  )
  assert.equal(excluded.stale, 1)
  assert.equal(excluded.invalid, 4)
  const us = stock('US', { code: 'US.US' })
  assert.equal(opportunities([us], 'US', marketDate(us.code, Date.parse(`${day}T01:00Z`))).ideas.length, 0)
})

test('P/E oltre 16×: rialzo e confronto con almeno cinque altri titoli omogenei, senza auto-inclusione', () => {
  const target = stock('X', { price: 24, week: 2 })
  const peers = [30, 24, 10, 23, 26].map((price, i) => stock(`C${i}`, { price, week: 0 }))
  assert.deepEqual(screen([target, ...peers]).ideas[0].benchmark, { median: 24, peers: 5 })
  assert.deepEqual(screen([target, ...peers, stock('EXTRA', { price: 28, week: 0 })]).ideas[0].benchmark, {
    median: 25,
    peers: 6,
  })
  assert.equal(screen([{ ...target, price: 24.01 }, ...peers]).excluded.expensive, 1)
  assert.equal(screen([{ ...target, week: 1.99, yieldPct: 4 }, ...peers]).ideas.length, 0)
  const few = [
    target,
    ...peers.slice(0, 4),
    stock('LOST', { eps: -1 }),
    stock('OTHER', { sector: 'Salute', week: 0 }),
    stock('OLD', { date: '2026-05-15', week: 0 }),
  ]
  assert.equal(screen(few).excluded.peers, 1)
  assert.equal(screen([target, ...peers].map((r) => ({ ...r, sector: '' }))).ideas.length, 0)
})

test('filtri locali prima del limite, virgola decimale e distinzione tra dividendo zero e non noto', () => {
  const rows = [
    stock('A'),
    stock('B'),
    stock('C', { yieldPct: 0 }),
    stock('D', { sector: 'INDUSTRIA', price: 15.5, week: 0, yieldPct: 3.5 }),
    stock('E', { sector: 'Industria', price: 15.5, week: 0, yieldPct: 2 }),
  ]
  const { ideas } = screen(rows)
  assert.equal(shortlist(ideas).matched, 4)
  const filters = { search: ' industria ', maxPE: '15,5', minYield: '3,5' }
  assert.deepEqual(
    shortlist(ideas, filters).picks.map((s) => s.code),
    ['D.MI'],
  )
  assert.equal(shortlist(ideas, { ...filters, maxPE: '15,49' }).matched, 0)
  assert.equal(shortlist(ideas, { ...noFilters, minYield: '0' }).matched, 2)
  assert.equal(shortlist(ideas, { ...noFilters, maxPE: '1e2' }).invalid, true)
  assert.equal(shortlist(ideas, { ...noFilters, minYield: '-1' }).invalid, true)
})
