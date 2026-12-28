import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { analyze, makeBook, readCSV, type Book } from '../src/book.ts'
import { feedMapping } from '../src/market.ts'
import { offline } from '../src/procurement.ts'
import { quoteCoverage } from '../src/quoteCoverage.ts'
import { sessionReport } from '../src/session.ts'
import type { Session } from '../src/sessionDesk.tsx'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('/bridgeFocus.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { Bridge } = await import('../src/bridge.tsx')
css.deregister()

const book = makeBook(
  readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price
ENGIE;Engie;EPA;Utility;EUR;10;50;60
AMD;AMD;NASDAQ;Tech;USD;20;25;20`),
  1,
  '2026-12-01',
  '2026-12-01',
)
const now = Date.parse('2026-12-28T15:05:00Z')
const tick = { code: 'ENGI.PA', timestamp: now, price: 65, previous: 63 }
const unexpected = () => assert.fail('Azione al montaggio')

function render(b: Book, hidden = false, allowLocal?: boolean) {
  const mapping = feedMapping(b)
  const ticks = allowLocal == null ? [] : [tick]
  const coverage =
    allowLocal == null ? null : quoteCoverage(b, { id: 'test', mapping, allowLocal }, ticks, now)
  const stats = analyze(coverage?.marked ?? b)
  const session = {
    ...sessionReport(b, stats, mapping, { bars: {}, ticks }, now),
    positions: stats.rows,
    demo: b.demo,
    enabled: !!coverage,
    canLoad: !!coverage,
  } as Session
  return renderToStaticMarkup(
    createElement(Bridge, {
      book: b,
      stats,
      session,
      hidden,
      feed: { coverage, requested: !!coverage, changed: false, freshCount: coverage?.freshCount ?? 0 },
      vault: { available: false, active: false, attention: false },
      services: offline,
      alerts: 0,
      macro: 'Archivio locale',
      ask: unexpected,
      toggle: unexpected,
      open: unexpected,
      go: unexpected,
      sync: unexpected,
      quality: unexpected,
      chart: unexpected,
      showSession: unexpected,
    }),
  )
}

test('Sintesi: valore dal carico e data dei prezzi, senza simulare una seduta', () => {
  const html = render({ ...book, asOf: '2026-12-20' })
  assert.match(html, /1\.000,00 €.*0,00 €.*0,00%.*Dal carico/)
  assert.match(html, /data-mode="archive".*Rilevazione · 1 dic 2026/)
  assert.match(html, /Nessuna variazione disponibile/)
  assert.match(html, /Storico e bilanci/)
  assert.match(html, /aria-live="polite"[^>]*>ENGIE.*60,0%/)
  assert.doesNotMatch(html, /Diretta|Intraday|Recupera seduta|20 dic 2026/)
  assert.match(render({ ...book, quoteDate: undefined, fromPhoto: true }), /Prezzi senza data/)
})

test('Una variazione verificata non sostituisce il totale senza consenso alla stima mista', () => {
  const archive = render(book, false, false)
  assert.match(archive, /1\.000,00 €.*data-mode="archive"/)
  const mixed = render(book, false, true)
  assert.match(mixed, /1\.050,00 €.*\+50,00 €.*\+5,00%/)
  assert.match(mixed, /Stima mista.*1\/2 entro 15 min.*EODHD/)
  for (const html of [archive, mixed]) {
    assert.match(html, /Parziale · 1\/2 titoli · \+20,00 €/)
    assert.match(html, /Grafico ENGIE · \+3,17% · EODHD/)
    assert.doesNotMatch(html, /in rialzo|Diretta/)
  }
})

test('Importi nascosti: nessun controvalore, peso o parziale in euro nel markup', () => {
  const html = render(book, true, true)
  assert.match(html, /Mostra importi/)
  assert.match(html, /Parziale · 1\/2 titoli/)
  assert.doesNotMatch(html, /€|1\.050,00|capital-map|capital-slice|\+5,00%/)
})

test('Copertura intraday completa ma totale di seduta sospeso dopo un’operazione', () => {
  const html = render({ ...book, stocks: [book.stocks[0]], quantityChangeDate: '2026-12-28' }, false, false)
  assert.match(html, /data-mode="current".*Intraday.*1\/1 entro 15 min.*EODHD/)
  assert.match(html, /Totale sospeso · Quantità cambiate/)
  assert.doesNotMatch(html, /Diretta|in rialzo|\+20,00 €/)
})

test('Il conteggio della seduta include anche i titoli fuori dai quattro estremi', () => {
  const stocks = [2, 1, 0, -1, -2].map((change, i) => ({
    ...book.stocks[0],
    symbol: `A${i}`,
    change,
    dayEUR: change,
  }))
  const html = render(makeBook(stocks, 1, book.fxDate, book.asOf, true))
  assert.match(html, /Simulazione.*Prezzi illustrativi/)
  assert.match(html, /2<\/b> in rialzo.*2<\/b> in calo.*1 invariato/)
  assert.equal(html.match(/aria-label="Grafico /g)?.length, 4)
  assert.doesNotMatch(html, /entro 15 min|Diretta|Intraday/)
})
