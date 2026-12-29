import type { EuropeanBoard } from './europe.ts'
import { validIsin } from './isin.ts'
import { marketDate, validCode } from './market.ts'
import { sessionDates, validPrice } from './session.ts'

// NextHistory Cash v2.2.5, §3.7.5, table 10b (BRED_LST_), not CashEOD.
const fields = [
  'TradeDate',
  'ISINcode',
  'OpeningUncrossingPrice',
  'FirstContinuousPrice',
  'OfficialPrice',
  'LastContinuousPrice',
  'LastTradedPrice',
  'ClosingUncrossingPrice',
  'ClosingPrice',
  'DailyHighPrice',
  'DailyLowPrice',
  'OpeningUncrossingQuantity',
  'ClosingUncrossingQuantity',
  'DailyTradedQuantity',
  'OpeningUncrossingTradeNumber',
  'ClosingUncrossingTradeNumber',
  'TotalTrades',
  'TotalTurnover',
  'OpeningUncrossingTime',
  'ClosingUncrossingTime',
  'MaxTradePriceTime',
  'MinTradePriceTime',
  'LastUncrossingPrice',
  'Currency',
  'MIC',
  'TradeQuantityAtMaxPrice',
  'TradeQuantityAtMinPrice',
  'InstrumentID',
] as const
const header = fields.join(';')
const closingPrice = fields.indexOf('ClosingPrice')
const currency = fields.indexOf('Currency')
const mic = fields.indexOf('MIC')
const instrumentId = fields.indexOf('InstrumentID')
const segments = new Set(['MTAA', 'EXGM', 'BGEM'])
export const maxMilanMiB = 8
export const maxMilanRows = 30_000
type Entry = { id: string; close: number }

export function milanFileName(date: string) {
  return `BRED_LST_MTA_${date.replaceAll('-', '')}.csv`
}

function identity(isin: string, mic: string | undefined, currency: string) {
  if (currency === 'EUR' && mic && segments.has(mic) && validIsin(isin)) return `${isin}:${mic}:EUR`
}

function parseDay(text: string, date: string) {
  const prices = new Map<string, Entry | null>()
  const ids = new Map<string, string>()
  const expected = date.replaceAll('-', '')
  // Bound the number and width of records before splitting into columns.
  let count = 0
  for (let start = 0; start < text.length;) {
    const nl = text.indexOf('\n', start)
    const line = text.slice(start, nl < 0 ? text.length : nl).replace(/\r$/, '')
    start = nl < 0 ? text.length : nl + 1
    if (++count === 1) {
      if (line !== header) throw Error('Intestazione diversa dalla tabella 10b di NextHistory Cash v2.2.5.')
      continue
    }
    if (count > maxMilanRows + 1 || line.length > 2048)
      throw Error('Troppi record o riga oltre 2.048 caratteri.')
    const values = line.split(';')
    if (values.length !== fields.length || /[^A-Za-z0-9.;-]/.test(line))
      throw Error(
        `CSV non valido alla riga ${count}: servono 28 campi senza virgolette e decimali con punto.`,
      )
    if (values[0] !== expected) throw Error(`Seduta errata alla riga ${count}: attesa ${date}.`)

    const key = identity(values[1], values[mic], values[currency])
    if (!key) continue
    const id = values[instrumentId]
    const raw = values[closingPrice]
    const close = Number(raw)
    // An unusable correction still invalidates the first observation. Never
    // recover from an empty ClosingPrice using the official/last/auction price.
    const other = ids.get(id)
    if (other) prices.set(other, null)
    const usable =
      !other &&
      !prices.has(key) &&
      /^[A-Za-z0-9]+$/.test(id) &&
      /^\d+(?:\.\d+)?$/.test(raw) &&
      validPrice(close)
    prices.set(key, usable ? { id, close } : null)
    if (id) ids.set(id, key)
  }
  if (count < 2) throw Error(`Nessun record per il ${date}.`)
  return prices
}

function checkDates(board: EuropeanBoard, now: number) {
  const { live, date, prior } = sessionDates('.MI', now)
  // Continuous trading ends before the closing auction and reference publication.
  const clock = new Date(now).toLocaleTimeString('sv-SE', { timeZone: 'Europe/Rome', hourCycle: 'h23' })
  if (live || (date === marketDate('.MI', now) && clock < '17:45'))
    throw Error('Seduta non conclusa. Attendi il riferimento di chiusura di Milano e aggiorna il listino.')
  if (
    board.exchange !== 'MI' ||
    !date ||
    !prior ||
    board.requested !== date ||
    board.date !== date ||
    board.prior !== prior
  )
    throw Error('Aggiorna il listino di Milano per le ultime due sedute concluse.')
}

export async function importMilanReferences(board: EuropeanBoard, files: File[], now?: number) {
  checkDates(board, now ?? Date.now())
  const dates = [board.date, board.prior]
  if (files.length !== 2 || dates.some((date) => !files.some((f) => f.name === milanFileName(date))))
    throw Error('Seleziona insieme i due CSV estratti, con i nomi indicati. Non selezionare gli ZIP.')
  if (files.some((f) => !f.size || f.size > maxMilanMiB * 1024 ** 2))
    throw Error(`File vuoto o oltre ${maxMilanMiB} MiB.`)

  const days = []
  for (const date of dates) {
    const file = files.find((f) => f.name === milanFileName(date))!
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    } catch {
      throw Error('Impossibile leggere il CSV. Verifica il file e la codifica UTF-8.')
    }
    days.push(parseDay(text, date))
  }
  checkDates(board, now ?? Date.now())
  const [current, prior] = days
  const seen = new Set<string>()
  for (const row of board.rows) {
    const key = identity(row.isin, row.segment, row.currency)
    if (!key) continue
    if (seen.has(key)) current.delete(key)
    seen.add(key)
  }
  let added = 0
  const rows = board.rows.map((row) => {
    if (
      row.conflict ||
      row.reference ||
      row.close !== null ||
      row.previous !== null ||
      !validCode(row.code) ||
      !row.code.endsWith('.MI')
    )
      return row
    const key = identity(row.isin, row.segment, row.currency)
    if (!key) return row
    const today = current.get(key)
    const yesterday = prior.get(key)
    if (!today || !yesterday || today.id !== yesterday.id) return row
    added++
    return { ...row, close: today.close, previous: yesterday.close, reference: 'NextHistory' as const }
  })
  return { board: added ? { ...board, rows } : board, added }
}
