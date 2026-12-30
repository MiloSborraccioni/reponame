import { measuredFetch } from './meter.ts'
import { analystModel } from './analystModel.ts'
import {
  dependencies,
  order,
  sources,
  tokenUsage,
  validOpinion,
  type Opinion,
  type Packet,
  type Role,
  type Round,
} from './committeeProtocol.ts'

export type Result = { role: Role; model: string; opinion: Opinion }
export type Usage = ReturnType<typeof tokenUsage>
export function usageSummary(attempts: Usage[]) {
  const measured = attempts.filter((u) => u !== undefined)
  if (!measured.length) return 'Consumo di token non disponibile.'
  const total = measured.reduce((sum, u) => sum + u.total_tokens, 0)
  const input = measured.reduce((sum, u) => sum + (u.input_tokens ?? 0), 0)
  const detail = measured.every((u) => u.input_tokens !== undefined)
    ? ` · ${input} in ingresso, ${total - input} in uscita`
    : ''
  const partial = measured.length !== attempts.length ? ' parziale' : ''
  const coverage = measured.length === 1 ? '1 invio' : `${measured.length} invii`
  return `Consumo${partial} · ${total} token${detail} · Dati OpenAI per ${coverage} su ${attempts.length}.`
}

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

export async function reserveRound(scope: Packet['scope'], signal: AbortSignal, waiting: () => void) {
  const times = starts[scope]
  signal.throwIfAborted()
  while (times.length >= 4) {
    const delay = times[0] + 61000 - performance.now()
    if (delay <= 0) {
      times.shift()
      break
    }
    waiting()
    signal.throwIfAborted()
    await pause(delay, signal)
    signal.throwIfAborted()
  }
  times.push(performance.now())
}

export async function runPanel(
  packet: Packet,
  prefix: Result[],
  limit: number,
  signal: AbortSignal,
  progress: (results: Result[], role: Role, waiting: boolean) => void,
  record: (usage: Usage) => void,
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > order.length - prefix.length)
    throw Error('Limite di invii non valido.')
  const ids = Object.keys(sources(packet))
  if (!ids.length || prefix.some((r, i) => r.role !== order[i] || !validOpinion(r.opinion, ids)))
    throw Error('Dati non verificabili.')
  let results = prefix
  for (const role of order.slice(prefix.length, prefix.length + limit)) {
    await reserveRound(packet.scope, signal, () => progress(results, role, true))
    progress(results, role, false)
    signal.throwIfAborted()
    const opinions = Object.fromEntries(dependencies(role).map((r, i) => [r, results[i].opinion]))
    const round: Round = { consent: true, role, packet, opinions }
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(analystModel.timeoutMs + 5000)])
    let usage: Usage
    let response, data
    try {
      response = await measuredFetch('OpenAI', `/api/${packet.scope}`, {
        method: 'POST',
        mode: 'same-origin',
        redirect: 'error',
        signal: timeout,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ round }),
      })
      data = await response.json()
      usage = tokenUsage(data?.usage)
    } finally {
      record(usage)
    }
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
