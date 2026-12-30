import type { Activity } from './activity.ts'
import { runningTotal, type Execution } from './book.ts'
import { lotEvents, saleValue, type JournalEntry } from './journal.ts'

export type Frame = {
  date: string
  events: JournalEntry[]
  realized: number
  balance: number
  result: number
  recorded: number
}

export function journalFrames(events: JournalEntry[], manualOnly: boolean, lots = false): Frame[] {
  const frames: Frame[] = []
  const sales = runningTotal(),
    balance = runningTotal(),
    result = runningTotal()
  let recorded = 0
  for (const event of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    const realized = saleValue(event, manualOnly) ?? 0
    if (frames.at(-1)?.date !== event.date)
      frames.push({ date: event.date, events: [], realized: 0, balance: 0, result: 0, recorded: 0 })
    const frame = frames.at(-1)!
    frame.events.push(event)
    frame.realized = sales(realized)
    frame.result = result(event.type === 'Dividendo' ? (event.cash ?? 0) : realized)
    frame.balance = balance(lots ? (event.type === 'Acquisto' ? 1 : -1) : (event.cash ?? 0))
    if (event.cash != null) recorded++
    frame.recorded = recorded
  }
  return frames
}

export function replay(source: Activity | Execution[]) {
  return Array.isArray(source) ? journalFrames(source, true) : journalFrames(lotEvents(source), false, true)
}

export function tapeCurve(values: number[]) {
  const low = values.reduce((min, n) => Math.min(min, n), 0)
  const high = values.reduce((max, n) => Math.max(max, n), 0)
  const y = (n: number) => (high === low ? 50 : 83 - ((n - low) / (high - low)) * 66)
  const dots = values.map((n, i) => ({
    x: values.length === 1 ? 50 : 4 + (92 * i) / (values.length - 1),
    y: y(n),
  }))
  return {
    zero: y(0),
    dots,
    line: `M0 ${dots[0]?.y ?? 50}${dots.map((p) => `H${p.x}V${p.y}`).join('')}H100`,
  }
}
