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
  if (!response.ok) throw Error(data.error || 'Dati non disponibili.')
  return data
}
