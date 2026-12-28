import { authorize, error, payload } from '../server/access.ts'
import { liveResponse } from '../server/live.ts'
import { allowedCodes } from '../src/liveData.ts'

export const maxDuration = 60
export async function POST(req: Request) {
  const denied = await authorize(req, 'live', 5)
  if (denied) return denied
  const token = process.env.EODHD_API_TOKEN?.trim()
  if (!token) return error('Collega EODHD in App Secrets per verificare la diretta.', 503)
  const query = await payload(req, 1024)
  if (!allowedCodes(query?.codes) || Object.keys(query).length !== 1)
    return error('Seleziona da 1 a 15 ticker distinti e validi.', 400)
  if (req.signal.aborted) return error('Connessione annullata.', 408)
  return liveResponse(query.codes, token, req.signal)
}
