import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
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

export function readSeries() {
  return Promise.all(
    series.map(async ([name, key, unit]) => {
      const response = await fetch(
        `https://data-api.ecb.europa.eu/service/data/${key}?lastNObservations=60&format=csvdata`,
        { signal: AbortSignal.timeout(20000) },
      )
      if (!response.ok) throw new Error(`${key} ${response.status}`)
      const data = Papa.parse(await response.text(), { header: true, skipEmptyLines: true }).data
      const points = data
        .filter((row) => row.OBS_VALUE && Number.isFinite(+row.OBS_VALUE) && row.TIME_PERIOD)
        .map((row) => ({ date: row.TIME_PERIOD, value: +row.OBS_VALUE }))
        .sort((a, b) => a.date.localeCompare(b.date))
      if (points.length < 2) throw new Error(key)
      return { name, key, unit, points }
    }),
  )
}

const feeds = [
  ['BCE', 'https://www.ecb.europa.eu/rss/press.html'],
  ['Fed', 'https://www.federalreserve.gov/feeds/press_monetary.xml'],
]
export async function readNews() {
  const batches = await Promise.all(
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
  )
  return batches.flat().sort((a, b) => b.date.localeCompare(a.date))
}

let pending,
  until = 0
export async function macroEndpoint(req, res, next) {
  if (req.url !== '/api/macro' || req.method !== 'GET') return next()
  if (Date.now() > until) {
    until = Date.now() + 900000
    pending = Promise.all([readSeries().catch(() => null), readNews().catch(() => null)]).then(
      ([series, news]) => ({ series, news }),
    )
  }
  const data = await pending
  res.writeHead(data.series || data.news ? 200 : 503, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(data))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = await readFile(new URL('./dist/index.html', import.meta.url))
  createServer((req, res) =>
    macroEndpoint(req, res, () => {
      if (req.url !== '/' && req.url !== '/index.html') return res.writeHead(404).end()
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(html)
    }),
  ).listen(Number(process.env.PORT || 4173), '127.0.0.1')
}
