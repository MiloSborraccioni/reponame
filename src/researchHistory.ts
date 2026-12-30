import { calendarDate } from './book.ts'
import { validIsin } from './isin.ts'
import { validCode } from './market.ts'
import { marketData, MarketError } from './marketData.ts'
import type { Bar, ChartBar } from './priceHistory.ts'
import { lastSession, validPrice } from './session.ts'
import { canRecover, preferEuler } from './sourcePriority.ts'

export type HistorySeries = {
  code: string
  isin?: string
  history: ChartBar[]
  basis: 'close' | 'adjusted'
  source?: 'EODHD' | 'Eulerpool' | 'SIX'
  note?: string
  stopped?: boolean
}

// Distinguish missing bars from identity conflicts and denied requests.
export class HistoryUnavailable extends Error {}
export class HistoryConflict extends Error {}

// Keep a single adjustment methodology across the entire graph. A longer
// archive is useful even when it stops short of the last completed session.
export async function researchHistory(
  code: string,
  services: { market: boolean; eulerpool: boolean },
  signal: AbortSignal,
  isin?: string,
): Promise<HistorySeries> {
  if (!validCode(code)) throw Error('Verifica il codice del listino.')
  const last = lastSession(code, Date.now())
  const notes: string[] = []
  let best: HistorySeries | undefined
  for (const source of ['Eulerpool', 'EODHD'] as const) {
    const euler = source === 'Eulerpool'
    if (euler ? !services.eulerpool || !preferEuler(code) : !services.market) continue
    signal.throwIfAborted()
    try {
      let bars: ChartBar[]
      let verifiedIsin: string | undefined
      let basis: HistorySeries['basis'] = 'adjusted'
      if (euler) {
        const data = await marketData<HistorySeries & { isin: string; currency: string }>(
          { action: 'eulerHistory', code },
          signal,
        )
        if (
          data.code !== code ||
          !data.isin ||
          !validIsin(data.isin) ||
          data.currency !== 'EUR' ||
          (isin && data.isin !== isin)
        )
          throw new HistoryConflict('Verifica ISIN, valuta e listino prima di analizzare lo storico.')
        if (data.basis !== 'adjusted' && data.basis !== 'close')
          throw new MarketError('Rettifiche non verificate.', 422)
        verifiedIsin = data.isin
        basis = data.basis
        bars = data.history
      } else bars = await marketData<Bar[]>({ action: 'history', code }, signal)
      signal.throwIfAborted()
      if (!Array.isArray(bars)) throw new MarketError('Serie non valida.', 422)
      const history = bars.filter(
        (b) =>
          calendarDate(b.date) &&
          b.date <= last &&
          ![0, 6].includes(new Date(b.date).getUTCDay()) &&
          validPrice(b[basis]),
      )
      if (history.length < 2 || history.some((bar, i) => i > 0 && bar.date <= history[i - 1].date)) {
        notes.push(`${source}: serie assente, insufficiente o ambigua.`)
        continue
      }
      const end = history.at(-1)!.date
      const previous = best?.history
      if (
        !previous ||
        (end >= previous.at(-1)!.date &&
          // Allow small calendar differences, not the loss of years for a newer close.
          history.length >= previous.length * 0.95 &&
          (best?.basis === 'close' || end > previous.at(-1)!.date || history.length > previous.length))
      )
        best = { code, history, source, basis, ...(verifiedIsin && { isin: verifiedIsin }) }
      if (basis === 'adjusted' && end === last && history.length >= 1000) break
    } catch (error) {
      signal.throwIfAborted()
      if (!canRecover(error, signal) && !(euler && error instanceof MarketError && error.status === 400)) {
        if (!best) throw error
        if (error instanceof MarketError && [401, 402, 403, 429].includes(error.status)) best.stopped = true
        notes.push((error as Error).message)
        break
      }
      notes.push(
        error instanceof MarketError && [404, 422].includes(error.status)
          ? `${source}: storico non disponibile sul listino.`
          : `${source}: ${(error as Error).message}`,
      )
    }
  }
  if (!best) throw new HistoryUnavailable(notes.join(' ') || 'Nessuna fonte disponibile per questo listino.')
  if (best.history.at(-1)!.date !== last) notes.push(`Manca la chiusura del ${last}.`)
  return { ...best, note: notes.join(' ') }
}
