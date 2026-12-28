import test from 'node:test'
import assert from 'node:assert/strict'
import { replay, tapeCurve } from '../src/replay.ts'
import type { Execution } from '../src/book.ts'

test('il replay delle foto conta lotti, non quantità, e realizza solo alla chiusura', () => {
  const first = {
    symbol: 'X:A',
    ticker: 'A',
    name: 'Alpha',
    currency: 'EUR' as const,
    qty: 4,
    cost: 8,
    price: 21,
    opened: '2025-01-01',
  }
  const sold = { ...first, closed: '2025-01-18', exit: 9, realized: 4.02, returnPct: 12.56 }
  const activity = {
    open: [{ ...first, qty: 3, dayEUR: 67, change: 4 }],
    closed: [
      { ...sold, opened: sold.closed, closed: '2025-02-05', realized: -1.01, exit: 7.75, returnPct: -3.16 },
      sold,
    ],
  }
  const frames = replay(activity)
  assert.deepEqual(
    frames.map(({ date, events, realized, balance }) => [date, events.length, realized, balance]),
    [
      ['2025-01-01', 2, 0, 2],
      ['2025-01-18', 2, 4.02, 2],
      ['2025-02-05', 1, 3.01, 1],
    ],
  )
  assert.ok(frames.every((f) => f.events.every((e) => e.cash === undefined)))
  assert.equal(activity.closed[0].closed, '2025-02-05')
})

test('registro manuale: i dividendi entrano nei flussi ma non nel risultato delle vendite', () => {
  const trade: Execution = {
    symbol: 'X:ABC',
    date: '2025-03-15',
    name: 'ABC',
    qty: 5,
    price: 10,
    fee: 0,
    fx: 1,
    currency: 'EUR',
    type: 'Acquisto',
    cash: -50,
    realized: 0,
    tactical: false,
    note: '',
  }
  const trades: Execution[] = [
    { ...trade, type: 'Vendita', date: '2025-04-01', price: 12, cash: 60, realized: 10 },
    { ...trade, type: 'Dividendo', date: '2025-03-30', price: 1, cash: 5, realized: 5 },
    trade,
  ]
  assert.deepEqual(
    replay(trades).map((f) => [f.realized, f.balance]),
    [
      [0, -50],
      [0, -45],
      [10, 15],
    ],
  )
  assert.equal(trades[0].type, 'Vendita')
  assert.deepEqual(replay([]), [])
})

test('la scala del replay include lo zero e mantiene leggibili punto singolo, perdite e plateau', () => {
  assert.deepEqual(tapeCurve([0]).dots, [{ x: 50, y: 50 }])
  const { line, dots, zero } = tapeCurve([-5, 0, 5, 5])
  assert.ok(dots[0].y > zero && dots[1].y === zero && dots[2].y < zero)
  assert.equal(dots[2].y, dots[3].y)
  assert.ok(dots.every((d) => d.x >= 4 && d.x <= 96 && d.y >= 17 && d.y <= 83))
  assert.ok(!line.includes('NaN'))
})
