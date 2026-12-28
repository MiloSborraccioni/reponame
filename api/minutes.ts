import { authorize, error, json, payload } from '../server/access.ts'
import { minuteBatch } from '../server/minutes.ts'
import { eodToken } from '../server/credentials.ts'
import { allowedCodes } from '../src/liveData.ts'

export const maxDuration = 20
export async function POST(req: Request) {
  const denied = await authorize(req, 'minutes', 4)
  if (denied) return denied
  const token = eodToken()
  if (!token) return error('EODHD non configurato.', 503)
  const query = await payload(req, 2048)
  if (!allowedCodes(query?.codes) || Object.keys(query).length !== 1)
    return error('Elenco dei ticker non valido.', 400)
  return json(await minuteBatch(query.codes, token, req.signal))
}
