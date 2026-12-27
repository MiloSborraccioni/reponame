import { authorize, error, json, payload } from '../server/access.ts'
import { lseg, LsegError, lsegConfigured } from '../server/lseg.ts'
import { validIsin } from '../src/isin.ts'
import { queries } from '../src/lsegData.ts'

export async function POST(request: Request) {
  const denied = await authorize(request, 'lseg', 15)
  if (denied) return denied
  if (!lsegConfigured()) return error('Credenziali LSEG non configurate.', 503)
  const body = await payload(request, 256)
  if (
    typeof body?.isin !== 'string' ||
    !validIsin(body.isin) ||
    typeof body.dataset !== 'string' ||
    !Object.hasOwn(queries, body.dataset) ||
    Object.keys(body).length !== 2
  )
    return error('Scegli un ISIN valido e un modulo LSEG.', 400)
  try {
    return json(await lseg(body.isin, body.dataset))
  } catch (e) {
    return error(e instanceof LsegError ? e.message : 'LSEG non disponibile. Riprova più tardi.', 502)
  }
}
