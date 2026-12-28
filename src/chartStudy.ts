import { calendarDate, type Stock } from './book.ts'
import { listing, validCode } from './market.ts'
import type { Bar } from './priceHistory.ts'
import { lastSession } from './session.ts'

const exchanges: Record<string, string> = {
  XETRA: 'XETR',
  F: 'FWB',
  MI: 'MIL',
  PA: 'EURONEXT',
  AS: 'EURONEXT',
  BR: 'EURONEXT',
  LS: 'EURONEXT',
  MC: 'BME',
}
export function chartSymbol(s: Stock, code = listing(s)) {
  if (!validCode(code)) return ''
  const [ticker, venue] = code.split('.')
  const market =
    venue !== 'US'
      ? exchanges[venue]
      : ['NASDAQ', 'XNAS'].includes(s.exchange)
        ? 'NASDAQ'
        : ['NYSE', 'XNYS'].includes(s.exchange)
          ? 'NYSE'
          : ''
  return market ? `${market}:${ticker}` : ''
}
export const validSymbol = (symbol: string) =>
  /^(XETR|FWB|MIL|EURONEXT|BME|NASDAQ|NYSE):[A-Z0-9][A-Z0-9.-]{0,15}$/.test(symbol)

// The analyst may highlight measured levels, never provide drawing coordinates.
export const studyLevels = {
  high20: 'Massimo 20',
  low20: 'Minimo 20',
  sma20: 'MM20',
  sma50: 'MM50',
  close: 'Chiusura',
} as const
export type StudyLevel = keyof typeof studyLevels
export function readStudyAnswer(raw: string) {
  try {
    const { analysis, levels } = JSON.parse(raw)
    if (
      typeof analysis === 'string' &&
      analysis.trim() &&
      Array.isArray(levels) &&
      levels.every((k) => typeof k === 'string' && Object.hasOwn(studyLevels, k))
    )
      return { analysis, levels: [...new Set<StudyLevel>(levels)].slice(0, 3) }
  } catch {
    // A failed structured response must not produce a chart annotation.
  }
  throw Error('Analisi non leggibile. Gli indicatori locali restano disponibili.')
}

// Use the hosted iframe, not a third-party script running in Meridian's origin.
export function widgetUrl(symbol: string, interval: string) {
  if (!validSymbol(symbol) || !['15', '60', 'D', 'W'].includes(interval)) return ''
  const config = {
    symbol,
    interval,
    timezone: 'Europe/Rome',
    theme: 'dark',
    style: '1',
    locale: 'it',
    autosize: true,
    hide_side_toolbar: false,
    hide_top_toolbar: false,
    allow_symbol_change: false,
    save_image: true,
    calendar: false,
    withdateranges: true,
    hide_volume: false,
  }
  return `https://www.tradingview-widget.com/embed-widget/advanced-chart/?locale=it#${encodeURIComponent(JSON.stringify(config))}`
}

export function study(history: Bar[], code: string, now: number) {
  if (!validCode(code) || !Array.isArray(history)) return null
  const through = lastSession(code, now)
  const bars = history.filter((b) => calendarDate(b?.date) && b.date <= through).slice(-250)
  if (
    bars.length < 51 ||
    bars.some(
      (b, i) =>
        !(Number.isFinite(b.adjusted) && b.adjusted > 0 && b.adjusted <= 1e12) ||
        (i && b.date <= bars[i - 1].date),
    )
  )
    return null
  const prices = bars.map((b) => b.adjusted)
  const last = bars.at(-1)!
  const prior = prices.slice(-21, -1)
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  function average(n: number, i: number) {
    return i < n - 1 ? null : mean(prices.slice(i + 1 - n, i + 1))
  }
  let gain = 0,
    loss = 0
  for (let i = 1; i < prices.length; i++) {
    const delta = prices[i] - prices[i - 1]
    gain = (i <= 14 ? gain : (gain * 13) / 14) + Math.max(0, delta) / 14
    loss = (i <= 14 ? loss : (loss * 13) / 14) + Math.max(0, -delta) / 14
  }
  const volumes = bars.slice(-21, -1).map((b) => b.volume)
  const baseline = volumes.every((v) => v !== null && v >= 0 && Number.isFinite(v))
    ? mean(volumes as number[])
    : 0
  const rsi = gain + loss > 0 ? (100 * gain) / (gain + loss) : null
  const series = bars.map((b, i) => ({
    date: b.date,
    price: b.adjusted,
    fast: average(20, i),
    slow: average(50, i),
  }))
  const metrics = {
    date: last.date,
    close: last.adjusted,
    sma20: series.at(-1)!.fast!,
    sma50: series.at(-1)!.slow!,
    low20: Math.min(...prior),
    high20: Math.max(...prior),
    rsi14: rsi,
    volumeRatio:
      baseline && last.volume !== null && last.volume >= 0 && Number.isFinite(last.volume)
        ? last.volume / baseline
        : null,
  }
  return { series, metrics, through, stale: last.date !== through }
}
