import { analystModel } from './analystModel.ts'
import { order, sources, tokenUsage, validOpinion, type Packet } from './committeeProtocol.ts'
import type { Result, Usage } from './committeeRun.ts'

const prefix = 'meridian.committee.v1.'
type StorageArea = Pick<Storage, 'setItem' | 'getItem' | 'removeItem' | 'length' | 'key'>
export type SavedResearch = { saved: number; rows: Result[]; attempts: Usage[] }

// Match the full preview, model and local dossier identity without storing any of them verbatim.
// Never use a ticker alone: anonymous packets from different dossiers can otherwise look identical.
export async function archiveTarget(packet: Packet, dossier: string) {
  const ids = Object.keys(sources(packet))
  if (!ids.length || (packet.scope === 'thesis' && !dossier)) return
  const input = JSON.stringify([analystModel.id, analystModel.effort, dossier, packet])
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  const digest = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
  return { key: prefix + digest, ids }
}
type Target = NonNullable<Awaited<ReturnType<typeof archiveTarget>>>

function checked(target: Target, data: unknown): SavedResearch | undefined {
  if (!data || typeof data !== 'object') return
  const { saved, rows, attempts, key } = data as SavedResearch & { key: string }
  if (
    key !== target.key ||
    !Number.isSafeInteger(saved) ||
    saved <= 0 ||
    saved > Date.now() ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > order.length ||
    rows.some(
      (r, i) =>
        !r ||
        r.role !== order[i] ||
        typeof r.model !== 'string' ||
        !/^[\w.-]{1,100}$/.test(r.model) ||
        !validOpinion(r.opinion, target.ids),
    ) ||
    !Array.isArray(attempts) ||
    attempts.length < rows.length ||
    attempts.length > 1000 ||
    attempts.some((item) => item != null && !tokenUsage(item))
  )
    return
  return {
    saved,
    rows: rows.map(({ role, model, opinion }) => ({ role, model, opinion })),
    attempts: attempts.map(tokenUsage),
  }
}

export function saveResearch(
  storage: StorageArea,
  target: Target,
  consent: boolean,
  rows: Result[],
  attempts: Usage[],
) {
  if (consent !== true) return false
  const key = target.key
  const data = checked(target, { saved: Date.now(), rows, attempts, key })
  if (!data) return false
  storage.setItem(key, JSON.stringify({ key, ...data }))
  return true
}

export function loadResearch(storage: StorageArea, target: Target) {
  const raw = storage.getItem(target.key)
  if (!raw || raw.length > 200000) return
  try {
    return checked(target, JSON.parse(raw))
  } catch {
    return
  }
}

export function deleteResearch(storage: StorageArea, target?: Target) {
  if (target) return storage.removeItem(target.key)
  for (let i = storage.length - 1; i >= 0; i--) {
    const key = storage.key(i)
    if (key?.startsWith(prefix)) storage.removeItem(key)
  }
}
