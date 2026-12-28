import assert from 'node:assert/strict'
import test from 'node:test'
import { parseQuotes, parseScreen } from '../server/eod.ts'
import { intradayQuote, marketDate, type Candidate, type Period, type Report } from '../src/market.ts'
import { noFilters, opportunities, shortlist } from '../src/opportunities.ts'
import { reviewOpportunity, sectorEvidence } from '../src/opportunityReview.ts'

const day = '2026-05-18' // Monday
function stock(code: string, patch: Partial<Candidate> = {}): Candidate {
  return {
    code: `${code}.MI`,
    isin: 'ZZ0000000008',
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
    isin: ' zz0000000008 ',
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
  assert.equal(ideas[0].isin, 'ZZ0000000008')
  assert.equal(
    parseScreen({ data: [{ ...item, isin: undefined, ISIN: 'IT0003128367' }] }, 'MI')[0].isin,
    'IT0003128367',
  )
  assert.equal(parseScreen({ data: [{ ...item, ISIN: 'IT0003128367' }] }, 'MI')[0].isin, undefined)
  assert.equal(ideas[0].pe, 10.8)
  assert.equal(ideas[0].week, 3.1)
  assert.equal(ideas[0].yieldPct!.toFixed(1), '3.4')
  assert.ok(ideas[0].income && ideas[0].momentum)
})

test('il parser EODHD non promuove scambi fuori seduta a prezzi intraday', () => {
  const raw = {
    code: 'A.US',
    close: 50,
    timestamp: 1780000000,
    session: 'extended-hours',
  }
  const [quote] = parseQuotes([raw], [raw.code])
  assert.equal(quote.session, 'extended-hours')
  assert.equal(intradayQuote(quote, quote.timestamp), false)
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
    ['BOTH.MI', 'B.MI', 'Z.MI', 'BIG.MI', 'A.MI'],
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
  assert.deepEqual(screen([target, ...peers]).ideas[0].benchmark, {
    median: 24,
    peers: 5,
  })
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

test('filtri locali senza limite, virgola decimale e distinzione tra dividendo zero e non noto', () => {
  const rows = [
    stock('A'),
    stock('B'),
    stock('C', { yieldPct: 0 }),
    stock('D', { sector: 'INDUSTRIA', price: 15.5, week: 0, yieldPct: 3.5 }),
    stock('E', { sector: 'Industria', price: 15.5, week: 0, yieldPct: 2 }),
  ]
  const { ideas } = screen(rows)
  assert.equal(shortlist(ideas).matched, 4)
  for (const search of ['BIT:D', 'D IM', 'D.MI', 'D Group S.p.A. Euronext Milan']) {
    assert.deepEqual(
      shortlist(ideas, { ...noFilters, search }).picks.map((r) => r.code),
      ['D.MI'],
      search,
    )
  }
  assert.equal(shortlist(ideas, { ...noFilters, search: 'D.PA' }).matched, 0)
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

const period = (date: string, patch: Partial<Period> = {}): Period => ({
  date,
  currency: 'EUR',
  filed: null,
  revenue: 100,
  operating: 15,
  income: 10,
  fcf: 8,
  operatingCash: 13,
  equity: 70,
  netDebt: 20,
  assets: 150,
  ...patch,
})
const current = period('2025-12-31', {
  revenue: 115,
  operating: 18,
  income: 12,
})
const prior = period('2024-12-31')
const q1 = period('2026-03-31')
const lastQ1 = period('2025-03-31')
const report: Report = {
  code: 'A.MI',
  isin: 'ZZ0000000008',
  exchange: 'MI',
  name: 'A',
  asOf: day,
  pe: 12,
  growth: null,
  margin: null,
  roe: null,
  yearly: [current, prior],
  quarterly: [q1, lastQ1],
}
const idea = screen([stock('A')]).ideas[0]
const check = (patch: Partial<Report>) => reviewOpportunity(idea, { ...report, ...patch }, day)

test('strategie: cambiano candidati e prove richieste, non solo il titolo della scheda', () => {
  const quiet = stock('A', { week: 0 })
  assert.equal(screen([quiet]).ideas.length, 0)
  assert.equal(opportunities([quiet], 'MI', day, 'quality').ideas.length, 1)
  assert.equal(opportunities([quiet], 'MI', day, 'tactical').excluded.weak, 1)
  assert.equal(opportunities([quiet], 'MI', day, 'garp').excluded.peers, 1)
  const quality = { ...idea, strategy: 'quality' as const }
  assert.equal(reviewOpportunity(quality, report, day).status, 'excluded')
  const rich = { ...report, yearly: [{ ...current, fcf: 11 }, prior] }
  const review = reviewOpportunity(quality, rich, day)
  assert.equal(review.status, 'qualified')
  assert.match(review.thesis, /91,67%/)
  assert.ok(review.watch && review.catalyst)
  const garp = { ...idea, strategy: 'garp' as const, benchmark: { median: 20, peers: 5 } }
  assert.equal(reviewOpportunity(garp, report, day).status, 'qualified')
  assert.equal(
    reviewOpportunity(garp, { ...report, yearly: [{ ...current, income: 10.8 }, prior] }, day).status,
    'excluded',
  )
  const compounder = { ...idea, strategy: 'compounder' as const }
  const old = period('2023-12-31', { revenue: 90, income: 9 })
  const multi = { ...report, yearly: [current, prior, old] }
  assert.equal(reviewOpportunity(compounder, report, day).status, 'incomplete')
  assert.equal(reviewOpportunity(compounder, multi, day).status, 'qualified')
  assert.equal(
    reviewOpportunity(compounder, { ...multi, yearly: [current, prior, old, old] }, day).status,
    'incomplete',
  )
  assert.equal(
    reviewOpportunity(compounder, { ...multi, yearly: [current, prior, { ...old, equity: 500 }] }, day)
      .status,
    'excluded',
  )
  const special = { ...idea, strategy: 'special' as const }
  assert.equal(reviewOpportunity(special, report, day).status, 'excluded')
  assert.equal(
    reviewOpportunity(
      special,
      { ...report, yearly: [{ ...current, operating: 22, netDebt: 14 }, prior] },
      day,
    ).status,
    'qualified',
  )
  const tactical = { ...idea, strategy: 'tactical' as const }
  assert.equal(reviewOpportunity(tactical, report, day).status, 'excluded')
  assert.equal(reviewOpportunity(tactical, { ...report, quarterly: [] }, day).status, 'incomplete')
  assert.equal(
    reviewOpportunity(tactical, { ...report, quarterly: [{ ...q1, income: 11 }, lastQ1] }, day).status,
    'qualified',
  )
})

test('rapporti settoriali reali, nessuna conferma senza capitale regolamentare o flussi immobiliari', () => {
  for (const [sector, pattern] of [
    ['Banche', /CET1/],
    ['Assicurazioni', /Solvency/],
    ['Real Estate', /FFO/],
  ] as const) {
    const company = { ...idea, sector }
    const result = reviewOpportunity(company, report, day)
    assert.equal(result.status, 'incomplete')
    assert.match(result.reason, pattern)
    assert.match(
      sectorEvidence(company, report, day),
      sector === 'Real Estate' ? /debito netto\/attivo 13,33%/ : /patrimonio\/attivo 46,67%/,
    )
    assert.doesNotMatch(sectorEvidence(company, { ...report, isin: undefined }, day), /%/)
  }
})

test('nessun limite di tre: cinque tesi distinte motivate, senza riempire la selezione con chi non passa', () => {
  const { ideas } = screen(['A', 'B', 'C', 'D', 'E'].map((code) => stock(code)))
  const results = shortlist(ideas).picks.map((i) => reviewOpportunity(i, { ...report, code: i.code }, day))
  assert.equal(results.length, 5)
  for (const review of results) {
    assert.equal(review.status, 'qualified')
    assert.match(review.operations, /15,00%.*20,00%/)
    assert.match(review.cash, /66,67%/)
    assert.match(review.interim, /Trimestre/)
    assert.match(review.stress, /13,33×/)
    assert.match(review.stress, /25,00%/)
    assert.match(review.thesis, /Mancano confronti/)
    assert.ok(review.risk && review.watch)
  }
})

test('un buon prezzo non compensa margini, flussi o risultati recenti deboli', () => {
  for (const patch of [
    { operating: 14 },
    { income: 9 },
    { revenue: 99 },
    { equity: 0 },
    { netDebt: 71 },
    { fcf: 7 },
    { operatingCash: 0 },
  ]) {
    assert.equal(
      check({ yearly: [{ ...current, ...patch }, prior] }).status,
      'excluded',
      JSON.stringify(patch),
    )
  }
  assert.equal(check({ yearly: [current, { ...prior, fcf: -1 }] }).status, 'excluded')
  assert.equal(check({ quarterly: [{ ...q1, income: 9 }, lastQ1] }).status, 'excluded')
  assert.equal(check({ quarterly: [{ ...q1, income: -1 }, lastQ1] }).status, 'excluded')
  assert.equal(check({ quarterly: [] }).status, 'qualified')
})

test('nessuna conferma con identificazione, valuta, deposito, omologhi o freschezza incerti', () => {
  for (const patch of [
    { code: 'A.US' },
    { pe: null },
    { pe: 17 },
    { asOf: '2026-05-19' },
    { asOf: '2026-02-28' },
    { yearly: [] },
    { yearly: [current, prior, prior] },
    { yearly: [{ ...current, netDebt: null }, prior] },
    { yearly: [current, { ...prior, currency: 'USD' }] },
    { yearly: [{ ...current, filed: '2026-06-01' }, prior] },
    { quarterly: [q1] },
    { quarterly: [q1, q1, lastQ1] },
  ])
    assert.equal(check(patch).status, 'incomplete', JSON.stringify(patch))
  assert.equal(reviewOpportunity(idea, report, '2026-12-31').status, 'incomplete')
  for (const sector of ['Financial Services', 'Real Estate', '', 'Banks'])
    assert.equal(reviewOpportunity({ ...idea, sector }, report, day).status, 'incomplete')
})

test('anche il P/E basso deve reggere lo stress e il confronto settoriale; crescita richiesta sopra 16×', () => {
  const withPeers = (price: number, median: number) =>
    screen([
      stock('A', { price }),
      ...Array.from({ length: 5 }, (_, i) => stock(`P${i}`, { price: median, week: 0 })),
    ]).ideas[0]
  assert.equal(reviewOpportunity(withPeers(12, 13), report, day).status, 'excluded')
  const expensive = withPeers(24, 30)
  const pass = reviewOpportunity(expensive, { ...report, pe: 24 }, day)
  assert.equal(pass.status, 'qualified')
  assert.match(pass.thesis, /20,00%.*5 altri/)
  assert.equal(
    reviewOpportunity(expensive, { ...report, pe: 24, yearly: [{ ...current, income: 10 }, prior] }, day)
      .status,
    'excluded',
  )
  assert.equal(reviewOpportunity(expensive, { ...report, pe: 27.1 }, day).status, 'excluded')
})
