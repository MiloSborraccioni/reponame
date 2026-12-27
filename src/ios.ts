import Papa from 'papaparse'
import ecb from './ecb.json'

declare global {
  interface Window {
    meridianArchive?: string
    webkit?: {
      messageHandlers?: { meridian?: { postMessage: (value: Record<string, string>) => Promise<unknown> } }
    }
  }
}
export const device = window.webkit?.messageHandlers?.meridian

export function nativeAction(action: string, info: Record<string, string> = {}) {
  device?.postMessage({ action, ...info }).catch(() => window.alert('Azione non completata sul dispositivo.'))
}

export async function deviceRefresh() {
  const files = (await device!.postMessage({ action: 'refresh' })) as string[]
  const series = ecb.map((meta, i) => {
    const { data } = Papa.parse<Record<string, string>>(files[i], { header: true, skipEmptyLines: true })
    const points = data
      .filter(
        (r) => r.KEY === meta.key.replace('/', '.') && r.OBS_VALUE && Number.isFinite(Number(r.OBS_VALUE)),
      )
      .map((r) => ({ value: +r.OBS_VALUE, date: r.TIME_PERIOD }))
      .sort((a, b) => a.date.localeCompare(b.date))
    return { ...meta, points }
  })
  const news = files
    .slice(ecb.length)
    .flatMap((rss, i) => {
      const doc = new DOMParser().parseFromString(rss, 'application/xml')
      return Array.from(doc.querySelectorAll('item'))
        .slice(0, 12)
        .map((item) => {
          const get = (key: string) => item.querySelector(key)?.textContent?.trim() ?? ''
          const link = new URL(get('link'))
          if (link.origin !== (i ? 'https://www.federalreserve.gov' : 'https://www.ecb.europa.eu'))
            throw Error()
          return {
            title: get('title'),
            link: link.href,
            source: i ? 'Fed' : 'BCE',
            date: new Date(get('pubDate')).toISOString(),
          }
        })
    })
    .sort((a, b) => b.date.localeCompare(a.date))
  return { series, news }
}
