import type { Activity } from './activity.ts'
import type { Execution } from './book.ts'

type Event = {
  date: string
  type: Execution['type']
  symbol: string
  qty: number
  realized?: number
  cash?: number
}

export type Frame = {
  date: string
  events: Event[]
  realized: number
  balance: number
}

// A frame represents the end of one day with events. The broker gives
// realized cents, but no execution FX/fees. Never synthesize cash from lots.
export function replay(source: Activity | Execution[]): Frame[] {
  const manual = Array.isArray(source)
  const events: Event[] = []
  if (manual) {
    for (const trade of source) events.push(trade)
  } else {
    for (const lot of [...source.open, ...source.closed]) {
      const { symbol, qty } = lot
      events.push({ date: lot.opened, type: 'Acquisto', symbol, qty })
      if ('closed' in lot)
        events.push({ date: lot.closed, type: 'Vendita', symbol, qty, realized: lot.realized })
    }
  }
  const frames: Frame[] = []
  let balance = 0
  let realized = 0
  for (const event of events.sort((a, b) => a.date.localeCompare(b.date))) {
    if (event.type === 'Vendita' && event.realized != null)
      realized += manual ? event.realized : Math.round(event.realized * 100)
    balance += manual ? event.cash! : event.type === 'Acquisto' ? 1 : -1
    if (frames.at(-1)?.date !== event.date)
      frames.push({ date: event.date, events: [], realized: 0, balance: 0 })
    const frame = frames.at(-1)!
    frame.events.push(event)
    frame.realized = manual ? realized : realized / 100
    frame.balance = balance
  }
  return frames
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
