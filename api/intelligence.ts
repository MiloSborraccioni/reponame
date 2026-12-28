import { getIdentity } from '../cursor/identity.ts'
import { authorize, error, json, payload } from '../server/access.ts'
import { eodToken } from '../server/credentials.ts'
import { sql } from '../server/db.ts'
import {
  advance,
  check,
  runnerOwner,
  personOwner,
  supported,
  type Checkpoints,
} from '../server/intelligence.ts'
import { notifyOwner } from '../server/push.ts'
import { nextCodes, type Monitor } from '../src/intelligenceData.ts'

type Row = { monitor: Monitor; notified: Checkpoints; revision: string }

export async function POST(req: Request) {
  const viewer = await getIdentity(req)
  const runner = runnerOwner(viewer)
  if (!runner) {
    const denied = await authorize(req, 'intelligence', 12)
    if (denied) return denied
  }
  const owner = runner ?? personOwner(viewer)
  if (!owner) return error('Accesso privato richiesto.', 403)
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return error('Richiesta non valida.', 415)
  const data = await payload(req, 2048)
  const action = data?.action
  if (!!runner !== (action === 'run')) return error('Operazione non autorizzata.', 403)
  const allowedFields =
    action === 'enable'
      ? ['action', 'codes', 'briefing', 'materialAlerts']
      : action === 'foreground'
        ? ['action', 'codes']
        : ['action']
  if (!action || Object.keys(data).some((field) => !allowedFields.includes(field)))
    return error('Richiesta non valida.', 400)
  try {
    if (action === 'status') {
      const [row] = await sql<Row>('SELECT monitor FROM meridian_intelligence WHERE owner=$1', [owner])
      return json(row?.monitor ?? { codes: [] })
    }
    if (action === 'disable') {
      // Erase data and invalidate in-flight writes, retaining only the rate limit.
      await sql(
        `UPDATE meridian_intelligence SET revision=gen_random_uuid(),
        monitor='{"codes":[]}', notified='{}' WHERE owner=$1`,
        [owner],
      )
      return json({ codes: [] })
    }
    const token = eodToken()
    if (!token) return error('EODHD non configurato.', 503)
    if (action === 'enable' && supported(data.codes, 50)) {
      const { briefing } = data
      if (briefing !== undefined && !['off', 'save', 'notify'].includes(briefing))
        return error('Preferenza briefing non valida.', 400)
      if (data.materialAlerts !== undefined && typeof data.materialAlerts !== 'boolean')
        return error('Preferenza non valida.', 400)
      const monitor: Monitor = { codes: data.codes, briefing, materialAlerts: data.materialAlerts }
      await sql(
        `INSERT INTO meridian_intelligence(owner, monitor) VALUES ($1,$2::jsonb)
        ON CONFLICT(owner) DO UPDATE SET revision=gen_random_uuid(), monitor=EXCLUDED.monitor,
        notified=COALESCE((SELECT jsonb_object_agg(key,value)
          FROM jsonb_each(meridian_intelligence.notified)
          WHERE split_part(key,':',2)='briefing' OR ($2::jsonb->'codes') ? split_part(key,':',2)), '{}'::jsonb)`,
        [owner, JSON.stringify(monitor)],
      )
      return json(monitor)
    }
    const foreground = action === 'foreground'
    if (foreground ? !supported(data.codes, 50) : action !== 'refresh' && action !== 'run')
      return error('Richiesta non valida.', 400)

    // Shared lease across invocations and processes. No database lock during provider I/O.
    const [row] = await sql<Row>(
      `UPDATE meridian_intelligence SET revision=gen_random_uuid(),
      next_run=now()+interval '15 minutes' WHERE owner=$1 AND next_run<=now()
      AND jsonb_array_length(monitor->'codes')>0
      AND ($2::jsonb IS NULL OR monitor->'codes'=$2::jsonb) RETURNING revision, monitor, notified`,
      [owner, foreground ? JSON.stringify(data.codes) : null],
    )
    if (!row) return error('Verifica i codici attivi o attendi 15 minuti dall’ultimo avvio.', 429)
    const edition = await check(nextCodes(row.monitor), token, req.signal)
    const { next, notified, push } = advance(row.monitor, row.notified, edition, !!runner || foreground)
    const saved = await sql(
      `UPDATE meridian_intelligence SET monitor=$3::jsonb, notified=$4::jsonb
      WHERE owner=$1 AND revision=$2 RETURNING 1`,
      [owner, row.revision, JSON.stringify(next), JSON.stringify(notified)],
    )
    if (!saved.length) return error('Configurazione cambiata. Rileggi il briefing.', 409)
    // Commit checkpoints before attempting delivery: at most once, including on failure.
    if (push) await notifyOwner(owner).catch(() => {})
    const covered = edition.readings.some((r) => r.quote || r.news || r.earnings)
    return runner ? json({ checked: covered }, covered ? 200 : 502) : json(next)
  } catch {
    return error('Monitor non disponibile. Verifica connessione e archivio privato.', 503)
  }
}
