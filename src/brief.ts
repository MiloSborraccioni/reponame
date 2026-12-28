import { fmt, pct, total, type Analysis, type Book, type Position, type Thesis } from './book.ts'
import { savedScenarios } from './valuationPaths.ts'
import type ecb from './ecb.json'
import type releases from './news.json'

export const percent = (value: number) => `${fmt(value, 1)}%`
export const impact = (weight: number, shock: number) => pct((weight * shock) / 100 || 0)

// The same alert policy as the bell and the thesis list, supplied by the view.
export function portfolioBrief(book: Book, stats: Analysis, flag: (s: Position, thesis?: Thesis) => string) {
  const sectors = new Map<string, number>()
  const holdings = stats.rows.map((s) => {
    sectors.set(s.sector, (sectors.get(s.sector) ?? 0) + s.weight)
    const thesis = book.theses[s.id]
    const model = book.models?.[s.id]
    const estimates = savedScenarios(model, s.price)
    return {
      s,
      alert: flag(s, thesis),
      defined: Boolean(thesis?.idea?.trim()),
      estimates,
    }
  })
  const alerts = holdings.filter((h) => h.alert)
  const valued = holdings
    .filter((h) => h.estimates.length)
    .sort((a, b) => a.estimates[1].gap - b.estimates[1].gap)
  const weight = (list: typeof holdings) => total(list.map((h) => h.s.weight))

  // A tactical tag belongs to an execution, not to the current position or its entire history.
  const tactical = book.trades.filter((t) => t.tactical)
  const sales = tactical.filter((t) => t.type === 'Vendita')
  const realized = total(sales.map((t) => t.realized))
  const soldBasis = total(sales.map((t) => t.cash - t.realized))
  return {
    demo: book.demo,
    holdings,
    sectors: Array.from(sectors, ([name, weight]) => ({ name, weight })).sort((a, b) => b.weight - a.weight),
    top: stats.top,
    usd: stats.nav ? (100 * stats.usd) / stats.nav : 0,
    alerts,
    alertWeight: weight(alerts),
    undefinedWeight: weight(holdings.filter((h) => !h.defined)),
    valued,
    coverage: weight(valued),
    belowPrice: weight(valued.filter((h) => h.estimates[1].gap < 0)),
    tactical,
    sales: sales.length,
    buys: tactical.filter((t) => t.type === 'Acquisto').length,
    saleReturn: soldBasis > 0 ? (realized / soldBasis) * 100 : null,
    tacticalShare: book.trades.length ? (100 * tactical.length) / book.trades.length : null,
  }
}

export function marketBrief(series: typeof ecb, news: typeof releases) {
  const indicators = series.flatMap(({ key, name, points, unit }) => {
    const last = points.at(-1)
    const prev = points.at(-2)
    if (!last || !Number.isFinite(last.value)) return []
    const rate = unit === '%'
    const change =
      prev && Number.isFinite(prev.value)
        ? rate
          ? `${fmt((last.value - prev.value) * 100, 1)} pb`
          : prev.value
            ? pct((last.value / prev.value - 1) * 100)
            : ''
        : ''
    return [
      {
        key,
        name,
        unit,
        change,
        value: fmt(last.value, rate ? 2 : 4) + (rate ? '%' : ''),
        date: last.date,
        link: `https://data.ecb.europa.eu/data/datasets/${key.split('/')[0]}/${key.replace('/', '.')}`,
      },
    ]
  })
  const headlines = ['BCE', 'Fed'].flatMap((source) => {
    const host = source === 'BCE' ? 'www.ecb.europa.eu' : 'www.federalreserve.gov'
    const item = news
      .filter((n) => n.source === source && n.link.startsWith(`https://${host}/`) && n.title.trim())
      .sort((a, b) => b.date.localeCompare(a.date))[0]
    if (!item) return []
    const date = new Date(item.date).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
    return [{ source, date, title: item.title.replace(/&#39;/g, '’'), link: item.link }]
  })
  return { indicators, headlines }
}

export type Brief = ReturnType<typeof portfolioBrief>
export type Markets = ReturnType<typeof marketBrief>
export const questionLimit = 1000
export const contextLimit = 12000

// Explicit allowlist: never serialize a position, thesis, model, execution or raw feed object.
export function analystContext(b: Brief, markets: Markets, includeSymbols: boolean) {
  const lines: string[] = []
  if (b.holdings.length) {
    lines.push(
      `[P] ${b.demo ? 'Portafoglio simulato. ' : ''}Pesi sulle posizioni aperte. Prime tre (o meno): ${percent(b.top)}; quotate in USD: ${percent(b.usd)}.`,
      `Con avvisi tesi: ${percent(b.alertWeight)}; con stima: ${percent(b.coverage)}; con stima base sotto il prezzo: ${percent(b.belowPrice)} del totale.`,
    )
    if (includeSymbols) {
      const shown = b.holdings.slice(0, 15)
      lines.push('Simbolo · settore · peso (voci distinte anche a parità di simbolo):')
      for (const { s } of shown)
        lines.push(`${s.symbol} · ${s.sector.replace(/\s+/g, ' ')} · ${percent(s.weight)}`)
      if (shown.length < b.holdings.length)
        lines.push(
          `Altre posizioni: ${percent(total(b.holdings.slice(shown.length).map((h) => h.s.weight)))}.`,
        )
    }
  } else lines.push('[P] Nessuna posizione aperta.')
  if (b.tacticalShare != null)
    lines.push(
      `Quota delle registrazioni del diario contrassegnate come tattiche: ${percent(b.tacticalShare)}.`,
    )
  markets.indicators.forEach((m, i) => {
    const change = m.change ? `; variazione sulla rilevazione precedente: ${m.change}` : ''
    lines.push(`[M${i + 1}] BCE · ${m.name} · ${m.date}: ${m.value}${change}`)
  })
  markets.headlines.forEach((n, i) => {
    lines.push(`[N${i + 1}] ${n.source} · ${n.date}: ${JSON.stringify(n.title.slice(0, 350))}`)
  })
  return lines.join('\n').slice(0, contextLimit)
}
