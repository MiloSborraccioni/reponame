import type { Book } from './book.ts'

// Compare the complete base snapshot, not just the date: trades, dossier edits
// and model changes can all happen on the same day. Never merge accounting rows.
export function saveIfCurrent(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key: string,
  previous: Book,
  next: Book,
  allowFirstWrite: boolean,
) {
  const stored = storage.getItem(key)
  if (stored === null ? !allowFirstWrite : JSON.stringify(JSON.parse(stored)) !== JSON.stringify(previous))
    return false
  storage.setItem(key, JSON.stringify(next))
  return true
}

export async function withArchiveLock<T>(key: string, write: () => T) {
  if (typeof window !== 'undefined' && window.navigator.locks)
    return window.navigator.locks.request(key, async () => write())
  return write()
}
