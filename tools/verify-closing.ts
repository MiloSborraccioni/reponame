// Metered, after hours only. No access to a saved book, no provider payloads in logs.
import { POST } from '../api/market.ts'
import { analyze, makeBook, readCSV } from '../src/book.ts'
import { feedIdentity, feedMapping } from '../src/market.ts'
import { portfolioPrices, dueClosures, priceSummary } from '../src/portfolioPrices.ts'
import { recoverSession } from '../src/sessionRecovery.ts'
import { sessionReport } from '../src/session.ts'

if (!process.argv.includes('--consumo')) throw Error('Chiamate reali: conferma con --consumo.')
const start = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
const book = makeBook(
  readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price;isin
ASML;ASML;AMS;Tech;EUR;1;1;1;NL0010273215
PRY;Prysmian;BIT;Industria;EUR;1;1;1;IT0004176001
AAPL;Apple;NASDAQ;Tech;USD;1;1;1;US0378331005`),
  1,
  start,
  start,
)
const mapping = feedMapping(book)
const stats = analyze(book)
const now = Date.now()
const empty = sessionReport(book, stats, mapping, { bars: {}, ticks: [] }, now)
if (dueClosures(mapping, empty, new Map(), now).length !== stats.rows.length)
  throw Error('Eseguire solo quando tutti e tre i listini sono chiusi.')
const upstream = globalThis.fetch
const controller = new AbortController()
globalThis.fetch = async (input, init) => {
  if (typeof input !== 'string' || !input.startsWith('/')) return upstream(input, init)
  if (input !== '/api/market') throw Error('Endpoint inatteso.')
  const response = await POST(
    new Request('http://localhost/api/market', {
      ...init,
      headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
    }),
  )
  const action = JSON.parse(String(init?.body)).action
  const payload = await response.clone().json()
  const statuses = Array.isArray(payload) ? payload.map((r) => r.status ?? 200) : []
  console.log(action, response.status, statuses)
  if ([response.status, ...statuses].some((n) => [401, 402, 403, 429].includes(n))) controller.abort()
  return response
}
try {
  const data = await recoverSession({
    positions: new Map(stats.rows.map((row) => [mapping[row.id], row])),
    eod: true,
    euler: true,
    needFx: true,
    allowClosingFx: true,
    automatic: true,
    ticks: [],
    signal: controller.signal,
  })
  const report = sessionReport(book, stats, mapping, data, Date.now())
  const feed = { id: feedIdentity(book.stocks), mapping, intraday: true, afterHours: true, allowLocal: true }
  const result = portfolioPrices(book, report, feed, mapping)
  const strict = portfolioPrices(book, report, { ...feed, allowLocal: false }, mapping)
  for (const row of stats.rows) {
    const observation = report.moves.get(row.id) ?? report.standalone.get(row.id)
    const mark = result?.stats.rows.find((s) => s.id === row.id)?.marketMark
    console.log(
      mapping[row.id],
      mark?.source ?? 'archivio',
      observation?.closeDate,
      report.moves.has(row.id),
      { provisional: report.provisional.get(row.id)?.date },
    )
  }
  const changed = !!result && result.stats.nav !== stats.nav
  const prices = result && priceSummary(result.stats.rows)
  console.log({
    fx: report.conversion ? 'intraday' : report.closingFx?.date,
    changed,
    strict: !!strict,
    coverage: prices?.detail,
    day: report.amount != null,
  })
  if (!changed || prices?.local) process.exitCode = 1
} finally {
  globalThis.fetch = upstream
}
