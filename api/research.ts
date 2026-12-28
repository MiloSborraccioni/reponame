import { authorize, error, json, payload } from '../server/access.ts'
import { capitalIq, capitalIqConfigured, CapitalIqError } from '../server/capitalIq.ts'
import { six, sixConfigured, SixError } from '../server/six.ts'
import { validIsin } from '../src/isin.ts'
import { sixListing } from '../src/sixData.ts'

export async function POST(request: Request) {
  const denied = await authorize(request, 'research', 12)
  if (denied) return denied
  const body = await payload(request, 256)
  if (typeof body?.isin !== 'string' || !validIsin(body.isin)) return error('ISIN non valido.', 400)
  const { isin, action, mic, currency } = body
  try {
    if (action === 'capitalIq' && Object.keys(body).length === 2) {
      if (!capitalIqConfigured()) return error('Credenziali API Capital IQ non configurate.', 503)
      return json(await capitalIq(isin))
    }
    if (
      (action === 'snapshot' || action === 'history') &&
      typeof mic === 'string' &&
      Object.keys(body).length === 4
    ) {
      const listing = sixListing(isin, mic, currency)
      if (!listing) return error('Verifica sede e valuta SIX.', 400)
      if (!sixConfigured()) return error('Certificato o chiave SIX non configurati.', 503)
      return json(await six(listing, action))
    }
    return error('Parametri di ricerca non validi.', 400)
  } catch (e) {
    return error(
      e instanceof SixError || e instanceof CapitalIqError
        ? e.message
        : 'Servizio di ricerca non disponibile.',
      502,
    )
  }
}
