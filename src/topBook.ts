import type { listings, quote } from '../server/instruments'

export type Listing = Awaited<ReturnType<typeof listings>>[number]
export type Snapshot = Awaited<ReturnType<typeof quote>>

export function checkBook(q: Snapshot, listing: Listing, now: number) {
  if (listing.id !== q.id || listing.unitId !== q.unitId || listing.marketId !== q.marketId)
    return { mismatch: true, reason: 'Listino, mercato o unità di prezzo non corrispondenti.' }
  const { bid, ask } = q
  if (q.suspended) return { reason: 'Negoziazione sospesa.' }
  if (!bid || !ask) return { reason: 'Denaro o lettera non disponibili.' }
  if (ask.price < bid.price) return { reason: 'Denaro superiore alla lettera: book incrociato.' }
  if (q.bookQuality !== 'RLT') return { reason: 'Il book non è confermato in tempo reale.' }
  if (q.open !== true || q.suspended !== false) return { reason: 'Mercato chiuso o stato non confermato.' }
  const age = now - Math.min(bid.timestamp, ask.timestamp)
  if (age > 60000 || Math.max(bid.timestamp, ask.timestamp) > now + 30000)
    return { reason: 'Book più vecchio di 60 secondi o orario incoerente.' }
  const mid = (bid.price + ask.price) / 2
  return { mid, basisPoints: (10000 * (ask.price - bid.price)) / mid }
}
