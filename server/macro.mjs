import Papa from 'papaparse'
import { XMLParser } from 'fast-xml-parser'

const series = [
  ['EUR/USD', 'EXR/D.USD.EUR.SP00.A', 'USD'],
  ['Depositi BCE', 'FM/B.U2.EUR.4F.KR.DFR.LEV', '%'],
  ['Euro AAA 10A', 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y', '%'],
  ['Inflazione area euro', 'HICP/M.U2.N.000000.4D0.ANR', '%'],
  ['EUR/GBP', 'EXR/D.GBP.EUR.SP00.A', 'GBP'],
  ['EUR/CHF', 'EXR/D.CHF.EUR.SP00.A', 'CHF'],
]

// Snapshot generation requires every source. The interactive dashboard can
// retain the last dated readings for individual sources that failed.
async function collect(requests, partial) {
  if (!partial) return Promise.all(requests)
  const results = await Promise.allSettled(requests)
  return results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
}

export function readSeries(partial = false) {
  return collect(
    series.map(async ([name, key, unit]) => {
      const response = await fetch(
        `https://data-api.ecb.europa.eu/service/data/${key}?lastNObservations=60&format=csvdata`,
        { signal: AbortSignal.timeout(20000) },
      )
      if (!response.ok) throw new Error(`${key} ${response.status}`)
      const data = Papa.parse(await response.text(), { header: true, skipEmptyLines: true }).data
      const points = data
        .filter(
          (row) =>
            row.KEY === key.replace('/', '.') &&
            row.OBS_VALUE?.trim() &&
            Number.isFinite(+row.OBS_VALUE) &&
            row.TIME_PERIOD,
        )
        .map((row) => ({ date: row.TIME_PERIOD, value: +row.OBS_VALUE }))
        .sort((a, b) => a.date.localeCompare(b.date))
      if (points.length < 2) throw new Error(key)
      return { name, key, unit, points }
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
      const res = await fetch(url, { signal: AbortSignal.timeout(12000) })
      if (!res.ok) throw Error(source)
      const items = new XMLParser({ processEntities: false }).parse(await res.text()).rss.channel.item
      return items
        .slice(0, 12)
        .map((item) => ({
          source,
          title: String(item.title).trim().replaceAll('&amp;', '&'),
          link: String(item.link),
          date: new Date(item.pubDate).toISOString(),
        }))
        .filter((item) => new URL(item.link).origin === new URL(url).origin)
    }),
    partial,
  )
  return batches.flat().sort((a, b) => b.date.localeCompare(a.date))
}

let pending,
  until = 0
export async function macroData() {
  if (Date.now() > until) {
    until = Date.now() + 60_000
    pending = Promise.all([readSeries(true), readNews(true)]).then(([values, news]) => {
      const complete =
        values.length === series.length && feeds.every(([name]) => news.some((item) => item.source === name))
      if (complete) until = Date.now() + 900_000
      return { series: values.length ? values : null, news: news.length ? news : null }
    })
  }
  return pending
}
