import { tokenUsage } from './committeeProtocol.ts'

export const services = [
  'EODHD',
  'Eulerpool',
  'Listini',
  'OpenAI',
  'Abbonamenti',
  'SIX',
  'Capital IQ',
] as const
type Service = (typeof services)[number]
type Entry = {
  service: Service
  at: number
  ms: number
  status: number
  usage?: ReturnType<typeof tokenUsage>
}
const key = 'meridian.meter.v1'
export const meterEvent = 'meridian-meter'
export function journal(): Entry[] | null {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!Array.isArray(list)) return null
    return list.slice(-250).flatMap((r: Entry) => {
      if (!r || !services.includes(r.service) || ![r.at, r.ms, r.status].every(Number.isSafeInteger))
        return []
      return [{ service: r.service, at: r.at, ms: r.ms, status: r.status, usage: tokenUsage(r.usage) }]
    })
  } catch {
    return null
  }
}
export function enableMeter(on: boolean) {
  if (on) localStorage.setItem(key, '[]')
  else localStorage.removeItem(key)
  window.dispatchEvent(new Event(meterEvent))
}
export function summary(rows: Entry[], service: Service, input: number, output: number) {
  const samples = rows.filter((r) => r.service === service)
  const ok = samples.filter((r) => r.status >= 200 && r.status < 300).length
  const measured = samples.flatMap((r) =>
    r.usage?.input_tokens !== undefined && r.usage.output_tokens !== undefined ? [r.usage] : [],
  )
  const cost =
    measured.length && [input, output].every((x) => Number.isFinite(x) && x >= 0)
      ? measured.reduce((n, u) => n + u.input_tokens! * input + u.output_tokens! * output, 0) / 1e6
      : null
  return {
    count: samples.length,
    ok,
    ms: samples.length ? Math.round(samples.reduce((n, r) => n + r.ms, 0) / samples.length) : null,
    tokens: samples.reduce((n, r) => n + (r.usage?.total_tokens ?? 0), 0),
    priced: measured.length,
    cost,
  }
}
export async function measuredFetch(service: Service, path: string, options: RequestInit) {
  if (!journal()) return fetch(path, options)
  const at = Date.now()
  let status = 0,
    usage: ReturnType<typeof tokenUsage>
  try {
    const res = await fetch(path, options)
    status = res.status
    if (service === 'OpenAI') {
      try {
        usage = tokenUsage((await res.clone().json())?.usage)
      } catch {
        /* optional counts */
      }
    }
    return res
  } finally {
    // Never persist the URL, payload, ticker, account, model output or provider error text.
    try {
      const list = journal()
      if (list) {
        list.push({ service, status, at, ms: Math.max(0, Date.now() - at), usage })
        localStorage.setItem(key, JSON.stringify(list.slice(-250)))
        window.dispatchEvent(new Event(meterEvent))
      }
    } catch {
      /* monitoring must never interrupt a request */
    }
  }
}
