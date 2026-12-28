import { authorize, error, json, payload } from '../server/access.ts'
import { capitalIq, capitalIqConfigured, CapitalIqError } from '../server/capitalIq.ts'
import { six, sixConfigured, SixError, sixSession } from '../server/six.ts'
import { validCode } from '../src/market.ts'
import { validIsin } from '../src/isin.ts'
import { sixListing } from '../src/sixData.ts'

export async function POST(request: Request) {
  const denied = await authorize(request, 'research', 12)
  if (denied) return denied
  const body = await payload(request, 256)
  if (body?.action === 'sixSessionGroup') {
    const { codes, trade } = body
    if (
      Object.keys(body).length !== 3 ||
      typeof trade !== 'boolean' ||
      !Array.isArray(codes) ||
      !codes.length ||
      codes.length > 5 ||
      new Set(codes).size !== codes.length ||
      !codes.every((code) => validCode(code) && !code.endsWith('.US'))
    )
      return error('Gruppo SIX non valido.', 400)
    if (!sixConfigured()) return error('Certificato o chiave SIX non configurati.', 503)
    return json(await Promise.all(codes.map((code) => sixSession(code, trade))))
  }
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
