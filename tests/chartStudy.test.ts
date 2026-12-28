import test from 'node:test'
import assert from 'node:assert/strict'
import { chartSymbol, study, validSymbol, widgetUrl } from '../src/chartStudy.ts'
import type { Stock } from '../src/book.ts'

test('TradingView: identifica ENGIE sul listino, senza dedurre una borsa USA dal solo suffisso', () => {
  const stock = { symbol: 'ENGIE', exchange: 'EPA', currency: 'EUR', name: 'Engie' } as Stock
  assert.equal(chartSymbol(stock), 'EURONEXT:ENGI')
  assert.equal(chartSymbol({ ...stock, exchange: 'US' }, 'AMD.US'), '')
  assert.equal(chartSymbol({ ...stock, exchange: 'NASDAQ' }, 'AMD.US'), 'NASDAQ:AMD')
  assert.equal(validSymbol('XETR:SAP&foo=1'), false)
  assert.equal(widgetUrl('XETR:SAP', 'invalid'), '')
  const url = new URL(widgetUrl('MIL:PRY', '60'))
  assert.equal(url.hostname, 'www.tradingview-widget.com')
  const settings = JSON.parse(decodeURIComponent(url.hash.slice(1)))
  assert.equal(settings.symbol, 'MIL:PRY')
  assert.equal(settings.hide_side_toolbar, false)
  assert.equal(settings.allow_symbol_change, false)
})
const now = Date.parse('2026-06-15T13:00Z')
const bars = Array.from({ length: 61 }, (_, i) => ({
  date: new Date(now - (60 - i) * 86400000).toISOString().slice(0, 10),
  adjusted: i + 1,
  close: null,
  volume: 100,
}))
test('lo studio esclude la giornata ancora aperta e usa solo i 20 riferimenti precedenti', () => {
  const data = study(bars, 'SAP.XETRA', now)!
  assert.equal(data.metrics.date, '2026-06-12')
  assert.equal(data.metrics.close, 58)
  assert.equal(data.metrics.high20, 57)
  assert.equal(data.metrics.low20, 38)
  assert.equal(data.metrics.sma20, 48.5)
  assert.equal(data.metrics.sma50, 33.5)
  assert.equal(data.metrics.rsi14, 100)
  assert.equal(data.metrics.volumeRatio, 1)
  assert.equal(data.stale, false)
})
test('serie parziali, duplicate o piatte non inventano livelli di momentum', () => {
  assert.equal(study(bars.slice(0, 50), 'MSFT.US', now), null)
  assert.equal(study([bars[0], ...bars], 'MSFT.US', now), null)
  const flat = study(
    bars.slice(0, 55).map((b) => ({ ...b, adjusted: 1, volume: null })),
    'MSFT.US',
    now,
  )!
  assert.equal(flat.metrics.rsi14, null)
  assert.equal(flat.metrics.volumeRatio, null)
  assert.equal(flat.stale, true)
})
