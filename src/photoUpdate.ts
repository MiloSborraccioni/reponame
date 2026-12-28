import { parseActivity, type OpenLot } from './activity.ts'
import { stockKey, today, type Book, type Stock } from './book.ts'
import { evidenceKey } from './filings.ts'
import { listing } from './market.ts'

const original = 'BIT:1ABB'
const target = 'ETR:ABJ'
const addition = 'BIT:1NESN'
const abb = 'CH0012221716'
const nestle = 'CH0038863350'

// The original open photo, not the live holdings, is the migration marker.
// It survives full sales, CSV replacements and vault round trips.
export function needsPhotoUpdate(book: Book) {
  return (
    book.fromPhoto === true &&
    !book.demo &&
    (book.activity
      ? book.activity.open.some((lot) => lot.symbol === original)
      : book.stocks.some((s) => stockKey(s) === original))
  )
}

export class PhotoConflict extends Error {
  constructor() {
    super(
      'Aggiornamento sospeso: verifica ABB e Nestlé nel Portafoglio. Le posizioni locali non coincidono con le foto.',
    )
  }
}

function move<T>(entries: Record<string, T>, from = original, to = target) {
  if (Object.hasOwn(entries, to)) throw new PhotoConflict()
  if (!Object.hasOwn(entries, from)) return entries
  const { [from]: value, ...others } = entries
  return { ...others, [to]: value }
}

type Update = {
  original: { opened: string; qty: number; cost: number }
  addition: { opened: string; qty: number; cost: number; price: number; gainEUR: number; returnPct: number }
}

export function applyPhotoUpdate(book: Book, raw: unknown): Book {
  if (!needsPhotoUpdate(book) || !book.activity) return book
  const { original: expected, addition: entry } = raw as Update
  const previous = book.activity.open.find((lot) => lot.symbol === original)!
  const old = book.stocks.find((s) => stockKey(s) === original)
  if (
    !old ||
    old.name !== 'ABB' ||
    old.currency !== 'EUR' ||
    (old.isin && old.isin !== abb) ||
    previous.name !== old.name ||
    previous.currency !== old.currency ||
    previous.opened !== expected.opened ||
    previous.qty !== expected.qty ||
    previous.cost !== expected.cost ||
    old.opened !== previous.opened ||
    old.quantity !== previous.qty ||
    old.cost !== previous.cost ||
    book.stocks.length >= 500 ||
    book.stocks.some(
      (s) =>
        s !== old &&
        (s.isin === abb || s.isin === nestle || ['1ABB.MI', 'ABJ.XETRA', '1NESN.MI'].includes(listing(s))),
    ) ||
    book.activity.open.some((lot) => [target, addition].includes(lot.symbol)) ||
    book.activity.closed.some((lot) => [original, target, addition].includes(lot.symbol)) ||
    book.trades.some(
      (t) =>
        [target, addition].includes(t.symbol) ||
        (t.symbol === original &&
          (t.type !== 'Dividendo' || t.currency !== old.currency || t.name !== old.name)),
    ) ||
    book.asOf > entry.opened ||
    (book.quantityChangeDate && book.quantityChangeDate >= entry.opened) ||
    book.snapshots.some((s) => s.date >= entry.opened)
  )
    throw new PhotoConflict()

  const { opened, qty, cost, price, gainEUR, returnPct } = entry
  const stock: Stock = {
    symbol: '1NESN',
    exchange: 'BIT',
    isin: nestle,
    currency: 'EUR',
    name: 'Nestlé',
    sector: 'Beni di prima necessità',
    opened,
    quantity: qty,
    cost,
    price,
  }
  const added: OpenLot = {
    symbol: addition,
    ticker: stock.symbol,
    name: stock.name,
    currency: stock.currency,
    opened,
    qty,
    cost,
    price,
    gainEUR,
    returnPct,
  }
  const activity = parseActivity({
    open: [
      ...book.activity.open.map((lot) =>
        lot === previous ? { ...lot, symbol: target, ticker: 'ABJ' } : lot,
      ),
      added,
    ],
    closed: book.activity.closed,
  })
  if (
    opened > today() ||
    opened < previous.opened ||
    Math.abs((price - cost) * qty - gainEUR) > 0.005 ||
    Math.abs((price / cost - 1) * 100 - returnPct) > 0.005
  )
    throw Error('Foto non coerente con il carico.')

  const corrected: Stock = { ...old, exchange: 'ETR', symbol: 'ABJ', isin: abb }
  delete corrected.change
  delete corrected.dayEUR
  const risk = book.riskHypotheses
  const profile = risk?.profiles[original]
  if (
    profile &&
    (profile.name !== old.name || profile.currency !== old.currency || profile.isin !== old.isin)
  )
    throw new PhotoConflict()
  const profiles = risk && move(risk.profiles)
  if (profiles && profile) profiles[target] = { ...profile, isin: abb }

  // Keep venue-specific statement observations and DCF inputs under their original source keys.
  return {
    ...book,
    activity,
    stocks: [...book.stocks.map((s) => (s === old ? corrected : s)), stock],
    trades: book.trades.map((t) => (t.symbol === original ? { ...t, symbol: target } : t)),
    theses: move(book.theses),
    ...(book.models && { models: move(book.models) }),
    ...(book.revisions && { revisions: move(book.revisions) }),
    ...(book.evidence && { evidence: move(book.evidence, evidenceKey(old), evidenceKey(corrected)) }),
    ...(risk && profiles && { riskHypotheses: { ...risk, profiles } }),
  }
}
