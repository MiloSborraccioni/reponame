import { XMLParser } from 'fast-xml-parser'
import { downloadSeries, series, validPoint } from '../src/ecbSeries.ts'

// Snapshot generation requires every source. The interactive dashboard can
// retain the last dated readings for individual sources that failed.
async function collect(requests, partial) {
  if (!partial) return Promise.all(requests)
  const results = await Promise.allSettled(requests)
  return results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
}

// One independent ECB distribution for all three daily reference rates.
// Never fill a hole in a series with a point from another publication.
export function referenceRates(xml) {
  const doc = new XMLParser({ processEntities: false, ignoreAttributes: false, removeNSPrefix: true }).parse(
    xml,
  )
  const days = doc.Envelope?.Cube?.Cube
  if (!Array.isArray(days)) return []
  return series
    .filter(([, key]) => key.startsWith('EXR/'))
    .flatMap(([name, key, unit]) => {
      const points = days
        .flatMap((day) => {
          const rows = [day.Cube].flat().filter((r) => r?.['@_currency'] === unit)
          const p = { date: day['@_time'], value: Number(rows[0]?.['@_rate']) }
          return rows.length === 1 && p.date?.length === 10 && validPoint(p, unit) ? [p] : []
        })
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-60)
      if (points.length < 2 || new Set(points.map((p) => p.date)).size !== points.length) return []
      return [{ name, key, unit, points, channel: 'eurofxref' }]
    })
}
async function exchangeRates() {
  const res = await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml', {
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  })
  return res.ok ? referenceRates(await res.text()) : []
}
const fxSeries = series.filter(([, key]) => key.startsWith('EXR/'))
const indicators = series.filter(([, key]) => !key.startsWith('EXR/'))
export function readSeries(partial = false, requested = series) {
  const rates = partial && requested !== indicators ? exchangeRates().catch(() => []) : Promise.resolve([])
  return collect(
    requested.map(async (meta) => {
      const fx = partial && meta[1].startsWith('EXR/')
      if (fx) {
        const result = (await rates).find((s) => s.key === meta[1])
        if (result) return result
      }
      return downloadSeries(meta, partial ? (fx ? 5000 : 26000) : 30000)
    }),
    partial,
  )
}

const feeds = [
  ['BCE', 'https://www.ecb.europa.eu/rss/press.html'],
  ['Fed', 'https://www.federalreserve.gov/feeds/press_monetary.xml'],
]
export async function readNews(partial = false) {
  const batches = await collect(
    feeds.map(async ([source, url]) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(7000) })
      if (!res.ok) throw Error(source)
      const items = new XMLParser({ processEntities: false }).parse(await res.text()).rss.channel.item
      const batch = [items]
        .flat()
        .flatMap((item) => {
          const link = URL.parse(item?.link, url)
          const date = Date.parse(item?.pubDate)
          if (!item?.link || !item.title || link?.origin !== new URL(url).origin || !(date <= Date.now()))
            return []
          return [
            {
              source,
              title: String(item.title).trim().replaceAll('&amp;', '&'),
              link: link.href,
              date: new Date(date).toISOString(),
            },
          ]
        })
        .slice(0, 12)
      if (!batch.length) throw Error(source)
      return batch
    }),
    partial,
  )
  return batches.flat().sort((a, b) => b.date.localeCompare(a.date))
}

// A stalled yield curve must not hold back monetary policy releases (or vice versa).
function cached(load, complete) {
  let pending,
    until = 0
  return () => {
    if (Date.now() >= until) {
      until = Date.now() + 60_000
      pending = load(true).then((rows) => {
        if (complete(rows)) until = Date.now() + 900_000
        return rows.length ? rows : null
      })
    }
    return pending
  }
}
const rates = cached(
  () => readSeries(true, fxSeries),
  (rows) => rows.length === fxSeries.length,
)
const statistics = cached(
  () => readSeries(true, indicators),
  (rows) => rows.length === indicators.length,
)
const releases = cached(readNews, (rows) =>
  feeds.every(([name]) => rows.some((item) => item.source === name)),
)
export async function macroData(scope) {
  const [fx, stats, news] = await Promise.all([
    scope === 'news' || scope === 'indicators' ? null : rates(),
    scope === 'news' || scope === 'rates' ? null : statistics(),
    ['series', 'rates', 'indicators'].includes(scope) ? null : releases(),
  ])
  // Preserve the original response shape and series order for older clients.
  const values = [...(fx ?? []), ...(stats ?? [])]
  return {
    series: values.length ? series.flatMap(([, key]) => values.filter((v) => v.key === key)) : null,
    news,
  }
}
