import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import {
  daysBetween,
  percentile,
  priorities,
  signals,
  spread,
  transmission,
  type Extras,
} from '../src/macroSignals.ts'

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`)
const points = (...values: number[]) => values.map((value, i) => ({ date: `2026-01-0${i + 1}`, value }))
const series = [
  { key: 'YC/test', name: '10A', unit: '%', points: points(2, 3, 3.5, 4) },
  { key: 'EXR/D.USD.test', name: 'EUR/USD', unit: 'USD', points: points(1, 1.5, 1.1) },
  {
    key: 'HICP/test',
    name: 'IPCA',
    unit: '%',
    points: [3, 2, 2.4, 2.5].map((value, i) => ({ date: `2026-0${i + 1}`, value })),
  },
]
const extras: Extras = {
  us: [
    { date: '2026-01-01', two: 3.8, ten: 4 },
    { date: '2026-01-03', two: 4.5, ten: 4.25 },
  ],
  tips: points(2, 1.5),
  eur2: points(2, 2.5, 2.7),
  events: [],
}
const stocks = readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price
EU;A;MIL;Industria;EUR;1;100;100
US;B;NYSE;Industria;USD;1;125;125`)
const stats = analyze(makeBook(stocks, 1.25, '2026-01-03'))

test('percentili sulle sole osservazioni precedenti con parità a metà peso', () => {
  assert.equal(percentile(points(0)), null)
  assert.equal(percentile(points(0, 0, 0)), 50)
  assert.equal(percentile(points(3, 3, 1, 1)), 17)
  assert.equal(percentile(points(-1, 1, 2)), 100)
})

test('curve e break-even: solo date comuni, mai l’ultima riga disallineata', () => {
  assert.deepEqual(spread(points(4, 5, 6), points(2, 3).slice(1)), [{ date: '2026-01-02', value: 2 }])
  const { metrics, replay } = signals(series, extras, 1)
  const curve = metrics.find((m) => m.name === 'USA 10A − 2A')!
  close(curve.last!.value, -0.25)
  close(curve.delta!, -45)
  const breakeven = metrics.find((m) => m.name === 'Break-even USA')!
  assert.deepEqual(breakeven.last, { date: '2026-01-01', value: 2 })
  assert.equal(breakeven.delta, null)
  assert.equal(replay?.to, '2026-01-03')
  assert.equal(replay?.from, '2026-01-01')
  close(replay!.shocks.euro, 150)
  close(replay!.shocks.usa, 25)
  close(replay!.shocks.fx, 10)
  assert.equal(signals(series, extras, 2).replay, null)
  assert.equal(signals(series, extras, 1).decomposition, null)
  const paired = signals(series, { ...extras, tips: points(2, 1.5, 2.1, 2.4) }, 1).decomposition!
  close(paired.real, 10)
  close(paired.inflation, 15)
  assert.equal(paired.to, '2026-01-03')
})

test('assenza del server: trend IPCA trimestrale distinto dalla variazione mensile, nessuna curva sintetica', () => {
  const { regime, metrics, replay } = signals(series, null, 20)
  assert.match(regime, /sopra.*in calo/)
  assert.equal(metrics[0].delta, -50)
  assert.equal(metrics.length, 3)
  assert.equal(replay, null)
  assert.deepEqual(signals([], null, 20).metrics, [])
  const gap = { ...series[2], points: [{ date: '2025-12', value: 1 }, ...series[2].points.slice(1)] }
  assert.equal(signals([gap], null, 20).metrics[0].delta, null)
})

test('tassi per valuta, cambio inverso e interazione riconciliati con le singole posizioni', () => {
  const r = transmission(stats, { euro: 100, usa: -100, fx: 10 }, 5)
  close(r.euro, -5)
  close(r.usa, 5)
  close(r.exchange, 105 / 1.1 - 105)
  close(r.impact, 95 + 105 / 1.1 - stats.nav)
  close(
    r.impact,
    r.rows.reduce((n, p) => n + p.impact, 0),
  )
  assert.equal(r.rows[0].symbol, 'EU')
  close(transmission(stats, { euro: 10, usa: 100, fx: -20 }, 0).impact, 25)
})

test('priorità per esposizione, senza duplicati, date future o notizie scadute', () => {
  const fed = {
    title: 'Federal Reserve issues FOMC statement',
    date: '2026-02-01',
    link: 'fed',
    source: 'Fed',
  }
  const ecb = { ...fed, title: 'Monetary policy decisions', link: 'ecb', source: 'BCE' }
  const news = [
    fed,
    ecb,
    ecb,
    { ...fed, date: '2025-11-01', link: 'old' },
    { ...fed, date: '2026-02-05', link: 'next' },
  ]
  const ranked = (usd: number) =>
    priorities(news, { ...stats, usd }, Date.parse('2026-02-02')).map((n) => n.source)
  assert.deepEqual(ranked(0), ['BCE', 'Fed'])
  assert.deepEqual(ranked(200), ['Fed', 'BCE'])
})

test('calendari: fine riunione, cambio mese, proiezioni e conteggio senza effetti dell’ora legale', async () => {
  const { fedMeetings, ecbMeetings } = await import(
    new URL('../server/macroExtras.mjs', import.meta.url).href
  )
  const fed = `2027 FOMC Meetings
    <div class="fomc-meeting__month"><strong>Oct/Nov</strong></div><div class="fomc-meeting__date">31-1*</div>
    <div class="fomc-meeting__month"><strong>December</strong></div><div class="fomc-meeting__date">8-9</div>
    Monetary Policy Strategy Meeting`
  assert.deepEqual(fedMeetings(fed), [{ source: 'Fed', projections: true, date: '2027-11-01' }])
  const ecb = `<dt>03/02/2027</dt><dd>ECB: monetary policy meeting (Day 1)</dd>
    <dt>04/02/2027</dt><dd>ECB: monetary policy meeting (Day 2), followed by press conference</dd>
    <dt>24/02/2027</dt><dd>ECB: non-monetary policy meeting</dd>`
  assert.deepEqual(ecbMeetings(ecb), [{ source: 'BCE', date: '2027-02-04' }])
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2)
})

test('feed parziali: cache condivisa, righe vuote o non numeriche escluse e nessun dato USA inventato', async (t) => {
  const start = Date.now()
  const clock = t.mock.method(Date, 'now', () => start)
  const { readExtras } = await import(new URL('../server/macroExtras.mjs', import.meta.url).href)
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('type=daily_treasury_yield_curve')) {
      const year = url.match(/field_tdr_date_value=(\d{4})/)![1]
      return new Response(`Date,"2 Yr","10 Yr"
01/01/${year},3.2,4.1
01/02/${year},,3.9
01/03/${year},3.6,N/A`)
    }
    return new Response(null, { status: 503 })
  })
  const pending = readExtras()
  assert.equal(readExtras(), pending)
  const data: Extras = await pending
  assert.ok(data.us.length > 0)
  for (const row of data.us) {
    assert.ok(row.date.endsWith('-01-01'))
    assert.equal(row.two, 3.2)
    assert.equal(row.ten, 4.1)
  }
  assert.deepEqual([data.tips, data.eur2, data.events], [[], [], []])
  clock.mock.mockImplementation(() => start + 61_000)
  const next = readExtras()
  assert.notEqual(next, pending)
  await next
})

test('macro: una serie o un comunicato mancanti non nascondono le altre fonti e la cache riprova', async (t) => {
  const { macroData, readSeries } = await import(new URL('../server/macro.mjs', import.meta.url).href)
  const start = Date.now()
  const clock = t.mock.method(Date, 'now', () => start)
  let partial = true
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (partial && (url.includes('SR_10Y') || url.includes('federalreserve')))
      return new Response(null, { status: 503 })
    if (url.includes('/service/data/')) {
      const key = url.split('/service/data/')[1].split('?')[0].replace('/', '.')
      return new Response(
        `KEY,TIME_PERIOD,OBS_VALUE\nWRONG,2026-01-01,99\n${key},2026-01-02,1\n${key},2026-01-03,2`,
      )
    }
    const item = `<item><title>Test</title><link>${url}</link><pubDate>2026-01-01</pubDate></item>`
    return new Response(`<rss><channel>${item}${item}</channel></rss>`)
  })
  await assert.rejects(readSeries())
  const first = await macroData()
  assert.equal(first.series.length, 5)
  assert.equal(first.series[0].points.length, 2)
  assert.equal(first.news.length, 2)
  partial = false
  clock.mock.mockImplementation(() => start + 61_000)
  const next = await macroData()
  assert.equal(next.series.length, 6)
  assert.equal(next.news.length, 4)
})
