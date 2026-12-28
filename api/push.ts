import { authorizeViewer, error, json, payload } from '../server/access.ts'
import { publicKey, register, remove, validDevice, validEndpoint } from '../server/push.ts'

export async function POST(req: Request) {
  const viewer = await authorizeViewer(req, 'push', 10)
  if (viewer instanceof Response) return viewer
  if (!viewer.simulated && (!Number.isSafeInteger(viewer.userId) || viewer.userId < 1))
    return error('Account non verificato.', 403)
  const owner = viewer.simulated ? viewer.sub : `user:${viewer.userId}`
  const body = await payload(req, 4096)
  try {
    if (body?.action === 'publicKey') return json({ publicKey: await publicKey() })
    if (body?.action === 'add' && validDevice(body.device))
      return (await register(owner, body.device))
        ? json({ ok: true })
        : error('Non è possibile aggiungere altri dispositivi.', 409)
    if (body?.action === 'remove' && validEndpoint(body.endpoint)) {
      await remove(owner, body.endpoint)
      return json({ ok: true })
    }
    return error('Dispositivo o servizio push non supportato.', 400)
  } catch {
    return error('Preferenze push non disponibili.', 503)
  }
}
