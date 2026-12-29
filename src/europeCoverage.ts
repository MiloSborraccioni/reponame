import { marketMic, type Exchange, type EuropeanBoard, type EuropeanRow } from './europe.ts'
import { onEuronext } from './official.ts'
import { validIsin } from './isin.ts'
import { referenceAt, sessionDates, validPrice, type Reference } from './session.ts'

export function hasVenueFile(exchange: Exchange) {
  return onEuronext(exchange) || exchange === 'XETRA' || exchange === 'F'
}

export function pair(row: EuropeanRow) {
  return validPrice(row.close) && validPrice(row.previous) && !row.conflict
}

// Two closes or two observed trades, never one of each. A bid or ask
// (even a two-sided book) is not a transaction.
export function comparison(row: EuropeanRow) {
  if (row.conflict) return { last: null, previous: null, change: null, source: 'Conflitto' }
  const closing = validPrice(row.close)
  const last = closing ? row.close : (row.trade?.price ?? null)
  const previous = closing ? row.previous : (row.priorTrade?.price ?? null)
  const change = validPrice(last) && validPrice(previous) ? (last / previous - 1) * 100 : null
  const source = closing ? (row.reference ?? 'EODHD') : row.trade ? 'Scambio' : row.book ? 'Book' : 'n.d.'
  return { last, previous, change, source }
}

export function hasCloses(r: EuropeanRow) {
  return pair(r) && r.reference !== 'Asta Xetra'
}

export function recoveredRow(
  board: EuropeanBoard,
  row: EuropeanRow,
  provider: 'SIX' | 'Eulerpool',
  result: { code: string; isin?: string; bars?: Reference[] },
  now: number,
) {
  const { date, prior, live } = sessionDates(row.code, now)
  if (
    live ||
    date !== board.requested ||
    date !== board.date ||
    prior !== board.prior ||
    row.currency !== 'EUR' ||
    !row.code.endsWith('.' + board.exchange) ||
    row.conflict ||
    !validIsin(row.isin) ||
    row.code !== result.code ||
    row.isin !== result.isin ||
    !Array.isArray(result.bars) ||
    result.bars.some((b) => b.source !== provider || b.isin !== row.isin)
  )
    return
  const close = referenceAt(result.bars, date, row.isin)?.close
  const previous = referenceAt(result.bars, prior, row.isin)?.close
  if (!validPrice(close) || !validPrice(previous)) return
  return { ...row, close, previous, reference: provider, open: null, high: null, low: null, volume: null }
}

// Count distinct ISINs separately from tickers. Multiple lines in different
// currencies may share one ISIN; this comparison never authorises a join.
export function catalogGaps(board: EuropeanBoard) {
  const ids = new Set(board.rows.filter((r) => !r.conflict && !r.localOnly).map((r) => r.isin))
  return (board.catalog ?? []).filter((id) => !ids.has(id))
}

export function missingCsv(board: EuropeanBoard) {
  const mic = marketMic[board.exchange]
  const rows = [
    ['MIC sede', 'MIC segmento noto', 'Codice', 'ISIN', 'Unità', 'Seduta', 'Precedente', 'Verifica'],
  ]
  const included = new Set<string>()
  for (const row of board.rows) {
    const reasons = []
    if (row.conflict) reasons.push('Conflitto')
    if (!validIsin(row.isin) || !row.currency) reasons.push('Identità o unità assente')
    if (board.requested !== board.date || !hasCloses(row)) reasons.push('Due chiusure mancanti o incomplete')
    if (!reasons.length) continue
    included.add(row.isin)
    rows.push([
      mic,
      row.segment ?? '',
      row.code,
      row.isin,
      row.currency,
      board.requested,
      board.prior,
      reasons.join(' / '),
    ])
  }
  for (const id of catalogGaps(board))
    if (!included.has(id))
      rows.push([mic, '', '', id, '', board.requested, board.prior, 'ISIN locale non riscontrato'])
  function cell(value: string) {
    const text = value.replace(/[\r\n\t]/g, ' ')
    return `"${/^\s*[=+\-@]/.test(text) ? "'" : ''}${text.replaceAll('"', '""')}"`
  }
  return rows.map((line) => line.map(cell).join(';')).join('\r\n')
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
