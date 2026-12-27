const origin = 'https://api.factset.com'
export const configured = () =>
  !!(process.env.FACTSET_USERNAME_SERIAL?.trim() && process.env.FACTSET_API_KEY?.trim())

export class ProviderError extends Error {}

// Only server-side adapters choose the endpoint and the parameters.
export async function factset(path: string, query: Record<string, string>, data?: object): Promise<unknown> {
  if (!configured()) throw new ProviderError('Credenziali FactSet non configurate.')
  if (!/^\/(?:content|wealth)\/[a-z0-9/-]+$/.test(path)) throw Error('Invalid endpoint')
  const url = new URL(path, origin)
  url.search = new URLSearchParams(query).toString()
  const auth = Buffer.from(
    `${process.env.FACTSET_USERNAME_SERIAL!.trim()}:${process.env.FACTSET_API_KEY!.trim()}`,
  ).toString('base64')
  const response = await fetch(url, {
    method: data ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: 'application/json',
      ...(data && { 'Content-Type': 'application/json' }),
    },
    body: data ? JSON.stringify({ data }) : undefined,
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  })
  if (response.status === 401 || response.status === 403)
    throw new ProviderError('Accesso FactSet negato. Verifica credenziali, IP e licenza del servizio.')
  if (response.status === 429) throw new ProviderError('Limite FactSet raggiunto. Riprova più tardi.')
  if (!response.ok)
    throw new ProviderError('Richiesta FactSet non riuscita. Verifica copertura e disponibilità.')
  return response.json()
}
