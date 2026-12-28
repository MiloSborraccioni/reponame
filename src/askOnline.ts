import { measuredFetch } from './meter'
import { analystModel } from './analystModel'

export async function askOnline(
  question: string,
  context: string,
  signal: AbortSignal,
  mode: 'route' | 'technical',
) {
  const response = await measuredFetch('OpenAI', '/api/analyst', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(analystModel.timeoutMs + 4000)]),
    body: JSON.stringify({ question, context, [mode]: true, consent: true }),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || typeof data?.answer !== 'string')
    throw Error(
      data?.error === 'sign_in_required'
        ? 'Accedi di nuovo a Meridian.'
        : data?.error || 'Risposta non disponibile. Verifica l’accesso a Meridian.',
    )
  return data.answer as string
}
