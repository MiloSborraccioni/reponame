import { analystModel } from './analystModel.ts'
import {
  dependencies,
  order,
  sources,
  validOpinion,
  type Opinion,
  type Packet,
  type Role,
  type Round,
} from './committeeProtocol.ts'

export type Result = { role: Role; model: string; opinion: Opinion }

// Respect the same four-calls/minute window as the single-request routes.
const starts: Record<Packet['scope'], number[]> = { analyst: [], thesis: [] }
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}

export async function runPanel(
  packet: Packet,
  prefix: Result[],
  signal: AbortSignal,
  progress: (results: Result[], role: Role, waiting: boolean) => void,
) {
  const ids = Object.keys(sources(packet))
  if (!ids.length || prefix.some((r, i) => r.role !== order[i] || !validOpinion(r.opinion, ids)))
    throw Error('Dati non verificabili.')
  let results = prefix
  const times = starts[packet.scope]
  for (const role of order.slice(results.length)) {
    signal.throwIfAborted()
    const delay = times.length < 4 ? 0 : times[0] + 61000 - performance.now()
    if (delay > 0) {
      progress(results, role, true)
      signal.throwIfAborted()
      await pause(delay, signal)
      signal.throwIfAborted()
    }
    progress(results, role, false)
    signal.throwIfAborted()
    const opinions = Object.fromEntries(dependencies(role).map((r, i) => [r, results[i].opinion]))
    const round: Round = { consent: true, role, packet, opinions }
    times.push(performance.now())
    if (times.length > 4) times.shift()
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(analystModel.timeoutMs + 5000)])
    const response = await fetch(`/api/${packet.scope}`, {
      method: 'POST',
      mode: 'same-origin',
      redirect: 'error',
      signal: timeout,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ round }),
    })
    const data = await response.json()
    timeout.throwIfAborted()
    if (
      !response.ok ||
      !validOpinion(data?.opinion, ids) ||
      typeof data.model !== 'string' ||
      !/^[\w.-]{1,100}$/.test(data.model)
    )
      throw Error(typeof data?.error === 'string' ? data.error : 'Risposta non verificabile.')
    results = [...results, { role, opinion: data.opinion, model: data.model }]
  }
  return results
}
