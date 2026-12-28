import { authorize, error, json, payload } from '../server/access.ts'
import { searchDirectory } from '../server/directory.ts'
import { inArea } from '../src/geography.ts'

export async function POST(req: Request) {
  const denied = await authorize(req, 'directory', 150)
  if (denied) return denied
  const body = await payload(req, 1024)
  if (
    !body ||
    typeof body.q !== 'string' ||
    body.q.length > 200 ||
    (!(body.scope && body.q === '') && !/[\p{L}\p{N}]/u.test(body.q)) ||
    (body.scope !== undefined && (typeof body.scope !== 'string' || !inArea(body.scope).length)) ||
    (body.mic !== undefined &&
      (typeof body.mic !== 'string' || !inArea(body.scope).some((p) => p.mics.includes(body.mic)))) ||
    Object.keys(body).some((key) => !['q', 'offset', 'scope', 'mic'].includes(key)) ||
    (body.offset !== undefined &&
      (!Number.isSafeInteger(body.offset) || body.offset < 0 || body.offset > 250000))
  ) {
    return error('Inserisci un nome o un ticker valido.', 400)
  }
  return json(searchDirectory(body.q, body.offset, body.scope, body.mic))
}
