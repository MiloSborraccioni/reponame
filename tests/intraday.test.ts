import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Intraday, IntradayContext } from '../src/intraday.tsx'
import type { Quote } from '../src/market.ts'

test('Ricerca: riusa solo quotazioni recenti dello stesso titolo e distingue la verifica manuale', (t) => {
  const now = Date.parse('2026-12-28T13:20:00Z')
  t.mock.method(Date, 'now', () => now)
  const current: Quote = {
    code: 'PRY.MI',
    price: 76,
    previous: null,
    source: 'Eulerpool',
    isin: 'IT0004176001',
    session: 'open',
    timestamp: now - 120000,
  }
  const render = (quote: Quote) =>
    renderToStaticMarkup(
      createElement(
        IntradayContext.Provider,
        { value: { market: true, eulerpool: true, quotes: [quote] } },
        createElement(Intraday, { code: current.code, isin: current.isin }),
      ),
    )
  assert.match(render(current), /76,000 EUR · Eulerpool · intraday · 14:18:00 Roma/)
  for (const change of [
    { code: 'PRY.US' },
    { isin: 'US0378331005' },
    { timestamp: now - 900001 },
    { closeDate: '2026-12-28' },
    { session: 'extended-hours' as const },
  ]) {
    const html = render({ ...current, ...change })
    assert.doesNotMatch(html, /76,000/)
    assert.match(html, /EODHD · minuto.*Eulerpool · scambio/)
  }
})
