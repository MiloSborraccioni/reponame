import { authorize, error, json, payload } from '../server/access.ts'
import { marketQuery, ProviderError } from '../server/eod.ts'
import { getIdentity } from '../cursor/identity.ts'
import { configured } from '../server/factset.ts'
import { lsegConfigured } from '../server/lseg.ts'
import { calendarConfigured } from '../server/calendar.ts'
import { openAIKey } from '../server/openai.ts'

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
    market:
      active &&
      (viewer.simulated || viewer.appVisibility === 'private') &&
      !!process.env.EODHD_API_TOKEN?.trim(),
    ai: active && !!openAIKey(),
    institutional: active && configured(),
    lseg: active && lsegConfigured(),
    calendar: active && calendarConfigured(),
  })
}
export async function POST(req: Request) {
  const denied = await authorize(req, 'market', 20)
  if (denied) return denied
  if (!process.env.EODHD_API_TOKEN?.trim()) return error('Configura EODHD per interrogare il mercato.', 503)
  try {
    const pending = marketQuery(await payload(req, 2048))
    if (!pending) return error('Listino o richiesta non validi.', 400)
    return json(await pending)
  } catch (e) {
    if (e instanceof ProviderError) return error(e.message, 502)
    return error('Dati EODHD non disponibili. Verifica ticker, copertura e limiti del piano.', 502)
  }
}
