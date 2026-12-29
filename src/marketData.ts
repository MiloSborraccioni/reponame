import { measuredFetch } from './meter.ts'
import type { Quote } from './market.ts'

export async function minutes(
  codes: string[],
  signal?: AbortSignal,
): Promise<{ quotes: Quote[]; issue: string; blocked?: string[]; paused?: boolean }> {
  const response = await measuredFetch('EODHD', '/api/minutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codes }),
    signal,
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new MarketError('Verifica l’accesso alla versione web privata.', response.status)
  const data = await response.json().catch(() => null)
  if (!response.ok || !Array.isArray(data?.quotes))
    throw new MarketError(data?.error || 'Nessun riscontro al minuto.', response.status)
  return data
}

export class MarketError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

// The private market route admits 20 requests per minute. One assisted
// analysis can span several windows; pace its sequential reads, not manual
// requests. A real 429 still stops the run, with no automatic retry.
const assisted = new WeakMap<AbortSignal, (message: string) => void>()
const recent: number[] = []
export function paceAnalysis(signal: AbortSignal, progress: (message: string) => void) {
  assisted.set(signal, progress)
}
function reserve(signal?: AbortSignal): Promise<void> | undefined {
  const notify = signal && assisted.get(signal)
  signal?.throwIfAborted()
  const now = Date.now()
  while (recent.length && recent[0] <= now - 61000) recent.shift()
  if (!notify || !signal || recent.length < 19) {
    recent.push(now)
    return
  }
  notify('Pausa per il limite di richieste. Riprendo automaticamente…')
  return new Promise<void>((resolve) => {
    const timer = setTimeout(finish, Math.max(100, recent[0] + 61000 - now))
    function finish() {
      clearTimeout(timer)
      signal!.removeEventListener('abort', finish)
      resolve()
    }
    signal.addEventListener('abort', finish, { once: true })
  }).then(() => reserve(signal))
}

export async function marketData<T>(query: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const six = query.action === 'sixSessionGroup'
  const delay = !six && reserve(signal)
  if (delay) await delay
  signal?.throwIfAborted()
  if (signal && assisted.has(signal)) signal = AbortSignal.any([signal, AbortSignal.timeout(60000)])
  const response = await measuredFetch(
    six
      ? 'SIX'
      : query.action === 'officialSession' || query.action === 'milan' || query.action === 'tradeBoard'
        ? 'Listini'
        : String(query.action).startsWith('euler')
          ? 'Eulerpool'
          : 'EODHD',
    six ? '/api/research' : '/api/market',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(query),
      signal,
    },
  )
  const json = response.headers.get('Content-Type')?.includes('application/json')
  if (!response.ok) {
    // Gateways may return HTML, an empty body or truncated JSON. A parsing
    // failure must never turn an access denial into a retryable network error.
    const data = json ? await response.json().catch(() => null) : null
    signal?.throwIfAborted()
    const message = typeof data?.error === 'string' && data.error ? data.error : 'Dati non disponibili.'
    throw new MarketError(message, response.status)
  }
  if (!json) throw Error('Riapri Meridian online e verifica l’accesso.')
  return response.json()
}
