import { authorize, error, json, payload } from '../server/access.ts'
import { marketQuery, ProviderError } from '../server/eod.ts'
import { eulerConfigured, EulerError, eulerQuery, eulerClose, eulerTrade } from '../server/eulerpool.ts'
import { validCode } from '../src/market.ts'
import { getIdentity } from '../cursor/identity.ts'
import { configured } from '../server/factset.ts'
import { lsegConfigured } from '../server/lseg.ts'
import { calendarConfigured } from '../server/calendar.ts'
import { eodToken, openAIKey } from '../server/credentials.ts'

export async function GET(req: Request) {
  const viewer = await getIdentity(req)
  const active = viewer.verified && viewer.kind === 'person' && viewer.stage === 'production'
  return json({
    ...(viewer.verified && (viewer.simulated || viewer.stage === 'preview') ? { preview: true } : {}),
    ...(viewer.verified &&
    !viewer.simulated &&
    viewer.kind === 'person' &&
    viewer.stage === 'production' &&
    viewer.appVisibility === 'private'
      ? { privateOpening: true }
      : {}),
    market: active && (viewer.simulated || viewer.appVisibility === 'private') && !!eodToken(),
    eulerpool: active && (viewer.simulated || viewer.appVisibility === 'private') && eulerConfigured(),
    ai: active && !!openAIKey(),
    institutional: active && configured(),
    lseg: active && lsegConfigured(),
    calendar: active && calendarConfigured(),
  })
}
export async function POST(req: Request) {
  const denied = await authorize(req, 'market', 20)
  if (denied) return denied
  const input = await payload(req, 2048)
  if (
    input?.action === 'probeEuler' ||
    input?.action === 'eulerTrade' ||
    input?.action === 'eulerScreen' ||
    input?.action === 'eulerReport' ||
    input?.action === 'eulerCatalog'
  ) {
    try {
      if (input.action === 'probeEuler' || input.action === 'eulerTrade') {
        if (!validCode(input.code) || Object.keys(input).length !== 2)
          return error('Codice o listino non valido.', 400)
        if (input.action === 'eulerTrade') return json(await eulerTrade(input.code))
        const { price, date, isin } = await eulerClose(input.code)
        return json({
          code: input.code,
          source: 'Eulerpool',
          price,
          closeDate: date,
          isin,
          timestamp: 0,
          previous: null,
        })
      }
      return json(await eulerQuery(input))
    } catch (e) {
      if (e instanceof EulerError) return error(e.message, e.status)
      return error('Eulerpool non disponibile.', 502)
    }
  }
  if (!eodToken() && !(input?.action === 'milan' && eulerConfigured()))
    return error('Configura EODHD per interrogare il mercato.', 503)
  try {
    const pending = marketQuery(input)
    if (!pending) return error('Listino o richiesta non validi.', 400)
    return json(await pending)
  } catch (e) {
    if (e instanceof ProviderError) {
      // Preserve hard stops and temporary failures for the client's alternate-source policy.
      if ([401, 402, 403, 429, 503, 504].includes(e.status)) return error(e.message, e.status)
      if (input?.action === 'report' && [404, 422].includes(e.status)) return error(e.message, 422)
      return error(e.message, 502)
    }
    return error('Dati EODHD non disponibili. Verifica ticker, copertura e limiti del piano.', 502)
  }
}
