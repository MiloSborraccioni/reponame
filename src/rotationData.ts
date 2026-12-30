import { MarketError, marketData, paceAnalysis } from './marketData.ts'
import type { Bar } from './priceHistory.ts'
import { lastSession } from './session.ts'
import {
  rotationCalendar,
  rotationReport,
  rotationReturns,
  rotationSectors,
  rotationSymbols,
  type Observation,
} from './rotation.ts'

export type RotationProgress = { done: number; total: number; message: string }

// Only per-symbol returns survive navigation, in tab memory until the next US close.
// No account data, prices, preferences or model output in storage.
export class RotationSession {
  private dates: string[] = []
  private observations = new Map<string, Observation>()
  private active?: AbortSignal

  current(now = Date.now()) {
    if (this.dates[0] === lastSession('.US', now) && this.observations.size)
      return rotationReport(this.dates, this.observations)
  }

  async load(signal: AbortSignal, progress: (p: RotationProgress) => void) {
    signal.throwIfAborted()
    if (this.active && !this.active.aborted)
      return { report: this.current(), stopped: 'Caricamento già in corso in un’altra vista.' }
    this.active = signal
    try {
      return await this.read(signal, progress)
    } finally {
      if (this.active === signal) this.active = undefined
    }
  }

  private async read(signal: AbortSignal, progress: (p: RotationProgress) => void) {
    const dates = rotationCalendar(Date.now())
    if (dates[0] !== this.dates[0]) {
      this.dates = dates
      this.observations = new Map()
    }
    const observations = this.observations
    const pending = rotationSymbols.filter((ticker) => typeof observations.get(ticker) !== 'object')
    let done = 0
    const notify = (message: string) => progress({ done, total: pending.length, message })
    paceAnalysis(signal, notify)
    let stopped = ''
    let failures = 0
    for (const ticker of pending) {
      signal.throwIfAborted()
      if (dates[0] !== lastSession('.US', Date.now())) break
      const code = `${ticker}.US`
      notify(`Storico rettificato · ${code}`)
      try {
        const bars = await marketData<Bar[]>({ action: 'history', code }, signal)
        signal.throwIfAborted()
        observations.set(ticker, rotationReturns(bars, dates))
        failures = 0
      } catch (error) {
        signal.throwIfAborted()
        observations.set(ticker, 'non disponibile')
        if (error instanceof MarketError && [401, 402, 403, 429].includes(error.status)) {
          stopped = `Richieste interrotte (${error.status}): verifica accesso, piano e limiti in Fonti.`
          break
        }
        if (!(error instanceof MarketError) || error.status === 503 || ++failures >= 3) {
          stopped = 'Richieste interrotte: verifica la connessione e la disponibilità di EODHD.'
          break
        }
      }
      done++
    }
    signal.throwIfAborted()
    const report = this.current()
    return { report, stopped: report ? stopped : 'Nuova chiusura USA: ricarica i dati.' }
  }
}

export const rotationSession = new RotationSession()

// A deliberately separate, deterministic illustration. Never populates the real session.
export function rotationExample() {
  const observations = new Map<string, Observation>()
  const sets = {
    eu: [
      [7.9, -2.4],
      [1.2, 0.5],
      [-3.3, 4.6],
      [4.9, 3.7],
      [0.4, -0.9],
      [2.7, 0.1],
    ],
    us: [
      [2.8, 5.1],
      [-0.6, 1.4],
      [3.1, 2.5],
      [1.7, 3.4],
      [1.4, 0.3],
      [-1.2, 2.8],
    ],
  }
  rotationSectors.forEach((sector, i) => {
    for (const side of ['eu', 'us'] as const) {
      const [recent, prior] = sets[side][i]
      for (const ticker of Object.keys(sector[side])) {
        observations.set(ticker, { 5: recent / 4 - 0.4, 21: recent, 63: recent * 1.3 + prior, prior })
      }
    }
  })
  return rotationReport(rotationCalendar(Date.parse('2025-12-31T22:00:00Z')), observations, true)
}
