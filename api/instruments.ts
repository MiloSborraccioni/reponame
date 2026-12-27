import { authorize, error, json, payload } from '../server/access.ts'
import { configured, ProviderError } from '../server/factset.ts'
import { issuers, listings, notationId, quote, regionalId } from '../server/instruments.ts'
import { estimates } from '../server/estimates.ts'
import { liquidity } from '../server/liquidity.ts'
import { validIsin } from '../src/isin.ts'

export async function POST(req: Request) {
  const denied = await authorize(req, 'instruments', 24)
  if (denied) return denied
  const body = await payload(req, 256)
  const { action, id } = body ?? {}
  if (typeof id !== 'string' || Object.keys(body).length !== 2) return error('Richiesta non valida.', 400)
  try {
    if (action === 'issuers' && validIsin(id)) return json(await issuers(id))
    if (!configured()) return error('Configura FactSet nella versione privata.', 503)
    if (action === 'listings' && validIsin(id)) return json(await listings(id))
    if (action === 'quote' && notationId.test(id)) return json(await quote(id))
    if (action === 'estimates' && regionalId.test(id)) return json(await estimates(id))
    if (action === 'liquidity' && regionalId.test(id)) return json(await liquidity(id))
    return error('Servizio o identificativo non valido.', 400)
  } catch (e) {
    return error(
      e instanceof ProviderError
        ? e.message
        : 'Dati non disponibili o incoerenti. Verifica la copertura e riprova.',
      502,
    )
  }
}
