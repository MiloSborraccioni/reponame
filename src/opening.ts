import { makeBook, readCSV } from './book.ts'

export async function loadOpening(signal: AbortSignal) {
  const response = await fetch('/__cursor/assets/opening.json', {
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    signal,
  })
  if (!response.ok) throw Error('Copia iniziale non disponibile')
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
