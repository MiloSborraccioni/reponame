import type { Quote } from './market.ts'

export async function minutes(
  codes: string[],
  signal?: AbortSignal,
): Promise<{ quotes: Quote[]; issue: string; blocked?: string[] }> {
  const response = await fetch('/api/minutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codes }),
    signal,
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Verifica l’accesso alla versione web privata.')
  const data = await response.json()
  if (!response.ok || !Array.isArray(data.quotes)) throw Error(data.error || 'Nessun riscontro al minuto.')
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
  const response = await fetch('/api/market', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
    signal,
  })
  if (!response.headers.get('Content-Type')?.includes('application/json'))
    throw Error('Riapri Meridian online e verifica l’accesso.')
  const data = await response.json()
  if (!response.ok) throw new MarketError(data.error || 'Dati non disponibili.', response.status)
  return data
}
