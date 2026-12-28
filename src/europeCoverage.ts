import type { Exchange, EuropeanBoard, EuropeanRow } from './europe.ts'
import { onEuronext } from './official.ts'
import { validIsin } from './isin.ts'
import { validPrice } from './session.ts'

export function hasVenueFile(exchange: Exchange) {
  return onEuronext(exchange) || exchange === 'XETRA' || exchange === 'F'
}

export function pair(row: EuropeanRow) {
  return validPrice(row.close) && validPrice(row.previous) && !row.conflict
}

// Two closes or two observed trades, never one of each. A bid or ask
// (even a two-sided book) is not a transaction.
export function comparison(row: EuropeanRow) {
  const closing = validPrice(row.close)
  const last = closing ? row.close : (row.trade?.price ?? null)
  const previous = closing ? row.previous : (row.priorTrade?.price ?? null)
  const change =
    !row.conflict && validPrice(last) && validPrice(previous) ? (last / previous - 1) * 100 : null
  const source = closing ? (row.reference ?? 'EODHD') : row.trade ? 'Scambio' : row.book ? 'Book' : 'n.d.'
  return { last, previous, change, source }
}

export function coverage(board: EuropeanBoard) {
  let closes = 0,
    pairs = 0,
    auctions = 0,
    trades = 0,
    books = 0,
    identified = 0,
    ohlcv = 0
  const current = board.date === board.requested
  for (const row of board.rows) {
    if (row.conflict) continue
    if (validIsin(row.isin) && row.currency) identified++
    if (!current) continue
    if (row.trade) trades++
    if (row.book) books++
    if (row.reference === 'Asta Xetra') {
      if (pair(row)) auctions++
    } else if (validPrice(row.close)) {
      closes++
      if (pair(row)) pairs++
      if (validPrice(row.open) && validPrice(row.low) && validPrice(row.high) && row.volume != null) ohlcv++
    }
  }
  return { total: board.rows.length, closes, pairs, auctions, trades, books, identified, ohlcv }
}

// Show local listings omitted by the vendor, rather than shrinking the
// denominator. Only supplement prices on an exact identity and date match.
export function combineBoards(daily: EuropeanBoard, venue: EuropeanBoard): EuropeanBoard {
  if (
    daily.exchange !== venue.exchange ||
    daily.date !== venue.date ||
    daily.prior !== venue.prior ||
    daily.requested !== daily.date
  )
    return daily
  const files = new Map(venue.rows.map((r) => [r.code, r]))
  const rows = daily.rows.map((r) => {
    const local = files.get(r.code)
    if (!local) return r
    files.delete(r.code)
    if (!r.isin || !r.currency) return r
    if (local.isin !== r.isin || local.currency !== r.currency) return { ...r, conflict: true }
    const row = { ...r, trade: local.trade, priorTrade: local.priorTrade, book: local.book }
    if (!pair(r) && pair(local)) {
      // Don't attach the volume/range of one feed to another's auction.
      return { ...local, name: r.name }
    }
    return row
  })
  for (const row of files.values()) rows.push({ ...row, localOnly: true })
  return { ...daily, rows, issues: [...daily.issues, ...venue.issues] }
}
