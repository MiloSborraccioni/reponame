import { authorize, error, json, payload } from '../server/access.ts'
import { searchDirectory } from '../server/directory.ts'

export async function POST(req: Request) {
  const denied = await authorize(req, 'directory', 150)
  if (denied) return denied
  const body = await payload(req, 512)
  if (
    !body ||
    typeof body.q !== 'string' ||
    body.q.length > 80 ||
    !/[\p{L}\p{N}]/u.test(body.q) ||
    Object.keys(body).some((key) => key !== 'q' && key !== 'offset') ||
    (body.offset !== undefined &&
      (!Number.isSafeInteger(body.offset) || body.offset < 0 || body.offset > 250000))
  ) {
    return error('Inserisci un nome o un ticker valido.', 400)
  }
  return json(searchDirectory(body.q, body.offset))
}
