import { calendarDate, makeBook, readCSV, stockKey, validFx, type Book, type Thesis } from './book.ts'
import { attachActivity, parseActivity } from './activity.ts'
import { applyPhotoUpdate, needsPhotoUpdate } from './photoUpdate.ts'
import { withArchiveLock } from './archiveWrite.ts'
import { validAccounting } from './accounting.ts'
import { validStatementHistory } from './statementHistory.ts'
import { validDcf } from './dcf.ts'
import { validRiskHypotheses } from './riskLabFactors.ts'

export const storageKey = 'meridian.v1'

// Do not attempt to repair a damaged book by filling in zeroes or downloading
// a replacement. The original bytes may be the user's only copy.
export function readArchive(raw: string): Book {
  const b: Book = JSON.parse(raw)
  const positive = (n: number) => Number.isFinite(n) && n > 0
  const text = (v: unknown) => typeof v === 'string'
  const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
  const dated = (date: string) => date === '' || calendarDate(date)
  const thesis = (t: Thesis) => record(t) && Object.values(t).every(text)
  const invalid = 'Archivio locale incompleto o non valido. I dati sono conservati: non cancellarli.'
  if (
    typeof b?.demo !== 'boolean' ||
    (b.accounting !== undefined && !validAccounting(b.accounting)) ||
    (b.riskHypotheses !== undefined && !validRiskHypotheses(b.riskHypotheses)) ||
    (b.statementHistory !== undefined && !validStatementHistory(b.statementHistory)) ||
    (b.dcf !== undefined && (!record(b.dcf) || !Object.values(b.dcf).every(validDcf))) ||
    (b.evidence !== undefined && (!record(b.evidence) || !Object.values(b.evidence).every(text))) ||
    !validFx(b.fx) ||
    !dated(b.fxDate) ||
    !dated(b.asOf) ||
    (b.quoteDate !== undefined && !dated(b.quoteDate)) ||
    (b.quantityChangeDate !== undefined && !calendarDate(b.quantityChangeDate)) ||
    !Array.isArray(b.stocks) ||
    !b.stocks.every(
      (s) =>
        s &&
        [s.symbol, s.exchange, s.name, s.sector].every((v) => text(v) && v.trim()) &&
        ['USD', 'EUR'].includes(s.currency) &&
        [s.cost, s.quantity, s.price].every(positive) &&
        [s.change, s.dayEUR].every((v) => v === undefined || Number.isFinite(v)) &&
        (s.isin === undefined || text(s.isin)) &&
        (!s.opened || calendarDate(s.opened)) &&
        Number.isFinite((s.quantity * Math.max(s.price, s.cost)) / (s.currency === 'USD' ? b.fx : 1)),
    ) ||
    new Set(b.stocks.map(stockKey)).size !== b.stocks.length ||
    !Array.isArray(b.trades) ||
    !b.trades.every(
      (t) =>
        t &&
        calendarDate(t.date) &&
        (t.positionOpened === undefined || (calendarDate(t.positionOpened) && t.positionOpened <= t.date)) &&
        [t.symbol, t.name, t.type, t.note].every(text) &&
        [t.qty, t.price].every(positive) &&
        validFx(t.fx) &&
        [t.cash, t.fee, t.realized].every(Number.isFinite),
    ) ||
    !Array.isArray(b.snapshots) ||
    !b.snapshots.every((p) => p && calendarDate(p.date) && Number.isFinite(p.value)) ||
    !record(b.theses) ||
    !Object.values(b.theses).every(thesis) ||
    (b.models !== undefined &&
      (!record(b.models) ||
        !Object.values(b.models).every(
          (m) =>
            record(m) &&
            [m.eps, m.years, m.multiple, m.growth, m.discount].every(Number.isFinite) &&
            text(m.source) &&
            text(m.date),
        ))) ||
    (b.revisions !== undefined &&
      (!record(b.revisions) ||
        !Object.values(b.revisions).every((list) => Array.isArray(list) && list.every(thesis)))) ||
    (b.archivedResearch !== undefined &&
      (!Array.isArray(b.archivedResearch) || !b.archivedResearch.every((entry) => entry && text(entry.id))))
  )
    throw Error(invalid)
  if (b.activity !== undefined) parseActivity(b.activity)
  return b
}

async function photoAsset(name: string, signal: AbortSignal) {
  const response = await fetch(`/__cursor/assets/${name}.json`, {
    cache: 'no-store',
    credentials: 'same-origin',
    mode: 'same-origin',
    redirect: 'error',
    signal,
  })
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw Error()
  return response.json()
}

async function photoHistory(book: Book, signal: AbortSignal) {
  const next = book.activity
    ? book
    : attachActivity(book, parseActivity(await photoAsset('activity', signal)))
  if (!needsPhotoUpdate(next)) return next
  const updated = applyPhotoUpdate(next, await photoAsset('photo-update-1', signal))
  return readArchive(JSON.stringify(updated))
}

// Called after the private production check. Commit history and any correction
// together, without restoring the initial stock snapshot over local edits.
export async function addPhotoHistory(
  book: Book,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  signal: AbortSignal,
) {
  if (book.fromPhoto !== true || book.demo || (book.activity && !needsPhotoUpdate(book))) return book
  const next = await photoHistory(book, signal)
  signal.throwIfAborted()
  return withArchiveLock(storageKey, () => {
    signal.throwIfAborted()
    const current = storage.getItem(storageKey)
    if (current !== JSON.stringify(book)) throw Error('Archivio modificato durante il download.')
    storage.setItem(storageKey, JSON.stringify(next))
    return next
  })
}

// Never replace a real archive. The private copy is only a starting point, not a sync source.
export async function startPortfolio(storage: Pick<Storage, 'getItem' | 'setItem'>, signal: AbortSignal) {
  function stored() {
    const raw = storage.getItem(storageKey)
    if (raw === null) return
    const book = readArchive(raw)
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
  const { csv, fx, fxDate } = await photoAsset('opening', signal).catch(() => {
    throw Error('Copia delle foto non disponibile. Controlla la pubblicazione privata o importa un CSV.')
  })
  if (typeof csv !== 'string' || typeof fx !== 'number' || !calendarDate(fxDate))
    throw Error('Copia iniziale non valida')
  // The FX observation has a known date. The screenshots don't establish a valuation date.
  const book = { ...makeBook(readCSV(csv), fx, fxDate), fromPhoto: true }
  return needsPhotoUpdate(book) ? photoHistory(book, signal) : book
}
