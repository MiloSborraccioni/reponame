import { makeBook, readCSV, type Book } from './book.ts'
import { attachActivity, parseActivity } from './activity.ts'
import { withArchiveLock } from './archiveWrite.ts'

export const storageKey = 'meridian.v1'

// Called after the private production check. Existing photo archives receive
// the missing lot history once, without restoring the initial stock snapshot.
export async function addPhotoHistory(
  book: Book,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  signal: AbortSignal,
) {
  if (!book.fromPhoto || book.demo || book.activity) return book
  const response = await fetch('/__cursor/assets/activity.json', {
    cache: 'no-store',
    credentials: 'same-origin',
    mode: 'same-origin',
    signal,
  })
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw Error()
  const activity = parseActivity(await response.json())
  signal.throwIfAborted()
  return withArchiveLock(storageKey, () => {
    signal.throwIfAborted()
    const current = storage.getItem(storageKey)
    if (current !== JSON.stringify(book)) throw Error('Archivio modificato durante il download.')
    const next = attachActivity(book, activity)
    storage.setItem(storageKey, JSON.stringify(next))
    return next
  })
}

// Never replace a real archive. The private copy is only a starting point, not a sync source.
export async function startPortfolio(storage: Pick<Storage, 'getItem' | 'setItem'>, signal: AbortSignal) {
  function stored() {
    const raw = storage.getItem(storageKey)
    if (!raw) return
    const book: Book = JSON.parse(raw)
    if (!Array.isArray(book?.stocks) || typeof book.demo !== 'boolean')
      throw Error('Archivio locale non riconosciuto')
    return { raw, book }
  }
  const saved = stored()
  if (saved && !saved.book.demo) return saved.book
  const snapshot = await loadOpening(signal)
  if (!snapshot) return
  signal.throwIfAborted()
  // Re-read after the download: another tab may have saved a real book.
  return withArchiveLock(storageKey, () => {
    signal.throwIfAborted()
    const current = stored()
    if (current && !current.book.demo) return current.book
    if (current) storage.setItem('meridian.demo.backup', current.raw)
    storage.setItem(storageKey, JSON.stringify(snapshot))
    return snapshot
  })
}

export async function loadOpening(signal: AbortSignal): Promise<Book | undefined> {
  const access = await fetch('/api/market', {
    cache: 'no-store',
    mode: 'same-origin',
    signal,
  })
  if (!access.ok || !access.headers.get('content-type')?.includes('application/json'))
    throw Error('Riapri Meridian online e accedi al tuo account.')
  const viewer = await access.json()
  if (viewer.preview === true) return
  if (viewer.privateOpening !== true)
    throw Error('Accesso privato non verificato. Riapri Meridian dal sito pubblicato e accedi di nuovo.')
  const response = await fetch('/__cursor/assets/opening.json', {
    cache: 'no-store',
    credentials: 'same-origin',
    mode: 'same-origin',
    signal,
  })
  if (!response.ok || response.headers.get('content-type')?.includes('text/html'))
    throw Error('Copia delle foto non disponibile. Controlla la pubblicazione privata o importa un CSV.')
  const { csv, fx, fxDate } = await response.json()
  if (
    typeof csv !== 'string' ||
    typeof fx !== 'number' ||
    typeof fxDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(fxDate)
  )
    throw Error('Copia iniziale non valida')
  // The FX observation has a known date. The screenshots don't establish a valuation date.
  return { ...makeBook(readCSV(csv), fx, fxDate), fromPhoto: true }
}
