import { readArchive } from './opening.ts'
import { stockKey, type Book } from './book.ts'

// Object order is immaterial (JSONB can reorder keys); sequence order is not.
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
    return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(a[k as keyof typeof a], b[k as keyof typeof b]))
  )
}
export function versionDiff(local: Book, remote: Book) {
  const stocks = (b: Book) => Object.fromEntries(b.stocks.map((s) => [stockKey(s), s]))
  const left = stocks(local),
    right = stocks(remote)
  const added = Object.keys(right).filter((k) => !Object.hasOwn(left, k))
  const removed = Object.keys(left).filter((k) => !Object.hasOwn(right, k))
  const changed = Object.keys(left).filter((k) => Object.hasOwn(right, k) && !same(left[k], right[k]))
  const fields: Partial<Record<keyof Book, string>> = {
    theses: 'Tesi',
    revisions: 'Revisioni',
    statementHistory: 'Bilanci',
    dcf: 'DCF',
    models: 'Valutazioni EPS',
    accounting: 'Contabilità',
    activity: 'Storico',
    archivedResearch: 'Ricerca archiviata',
    snapshots: 'Fotografie',
    riskHypotheses: 'Rischi',
    evidence: 'Documenti',
    trades: 'Operazioni',
    fx: 'Cambio',
    fxDate: 'Data cambio',
    asOf: 'Data archivio',
    quantityChangeDate: 'Data quantità',
    quoteDate: 'Data prezzi',
    demo: 'Modalità',
    fromPhoto: 'Origine',
  }
  const sections = (Object.keys(fields) as (keyof Book)[])
    .filter((k) => !same(local[k], remote[k]))
    .map((k) => fields[k])
  return { added, removed, changed, sections, identical: same(local, remote) }
}

export type Version = {
  revision: number
  vault: string
  saved: string
  positions: number
  transactions: number
}
export type Anchor = Pick<Version, 'revision' | 'vault'> & { digest: string }
const key = 'meridian.vault.anchor.v1'
export const backupKey = 'meridian.beforeSync.v1'
export function anchor(): Anchor | null {
  try {
    const a = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      a &&
      typeof a.vault === 'string' &&
      Number.isSafeInteger(a.revision) &&
      a.revision > 0 &&
      typeof a.digest === 'string'
    )
      return a
  } catch {}
  return null
}
export function remember(value: Anchor | null) {
  if (value) localStorage.setItem(key, JSON.stringify(value))
  else localStorage.removeItem(key)
}
export async function digest(raw: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
  return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('')
}

// The digest represents the last mutually accepted document. Comparing it to
// the local archive also detects offline saves made before the app restarted.
export function direction(base: Anchor | null, head: Version | undefined, local: string) {
  if (!base) return 'detached'
  if (!head || base.vault !== head.vault || base.revision > head.revision) return 'unlinked'
  if (base.revision < head.revision) return base.digest === local ? 'download' : 'conflict'
  return base.digest === local ? 'current' : 'upload'
}

async function call(body: object) {
  const data = JSON.stringify(body)
  if (new Blob([data]).size > 3_900_000)
    throw Error('Archivio oltre il limite di 3,9 MB. È conservato sul dispositivo.')
  const r = await fetch('/api/vault', {
    method: 'POST',
    body: data,
    headers: { 'Content-Type': 'application/json' },
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  })
  if (!r.ok)
    throw Error(
      r.status === 409
        ? 'Salvataggi simultanei. Aggiorna e confronta le copie.'
        : 'Archivio privato non raggiungibile. I dati locali restano disponibili.',
    )
  return r.json()
}
function valid(v: Version) {
  return (
    v &&
    Number.isSafeInteger(v.revision) &&
    v.revision > 0 &&
    typeof v.vault === 'string' &&
    Number.isFinite(Date.parse(v.saved)) &&
    [v.positions, v.transactions].every(Number.isSafeInteger)
  )
}
export async function listVersions(): Promise<Version[]> {
  const { versions } = await call({ action: 'list' })
  if (!Array.isArray(versions) || !versions.every(valid)) throw Error('Elenco delle copie non valido.')
  return versions
}
export async function download(v: Version) {
  const { document } = await call({
    action: 'read',
    vault: v.vault,
    revision: v.revision,
  })
  const book = readArchive(document)
  if (book.demo || book.stocks.length !== v.positions || book.trades.length !== v.transactions)
    throw Error('Copia non valida.')
  return book
}
export async function upload(raw: string, v?: Version): Promise<Version> {
  const saved = await call({
    action: 'save',
    vault: v?.vault ?? null,
    revision: v?.revision ?? 0,
    document: raw,
  })
  if (!valid(saved) || saved.revision !== (v?.revision ?? 0) + 1 || (v && saved.vault !== v.vault))
    throw Error('Salvataggio da verificare.')
  return saved
}
