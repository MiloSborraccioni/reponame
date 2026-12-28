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

export async function marketData<T>(query: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const six = query.action === 'sixSessionGroup'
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
