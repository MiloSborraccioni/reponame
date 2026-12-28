import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, type Thesis } from '../src/book.ts'
import { sample } from '../src/sample.ts'
import { agenda, pulse } from '../src/priorities.ts'

test('agenda: raggruppa segnali simultanei, somma il peso una volta e ordina per urgenza e data', () => {
  const book = sample()
  const rows = analyze(book).rows.slice(0, 7)
  const thesis = (patch: Partial<Thesis>) => ({
    ...book.theses['AMS:ASML'],
    review: '2027-01-05',
    floor: '',
    target: '',
    ...patch,
  })
  const plan = agenda(
    rows,
    {
      [rows[0].id]: thesis({ review: '2026-12-28' }),
      [rows[1].id]: thesis({ review: '2026-12-27', state: 'Invalidata', floor: '9999,5' }),
      [rows[2].id]: thesis({ review: '2027-01-04' }),
      [rows[3].id]: thesis({ review: '2026-12-29' }),
      [rows[4].id]: thesis({}),
      [rows[5].id]: thesis({ invalid: '  ' }),
    },
    '2026-12-28',
  )
  assert.deepEqual(
    plan.items.map((i) => i.s),
    [rows[1], rows[0], rows[3], rows[2], rows[5], rows[6]],
  )
  assert.match(plan.items[0].label, /Invalidata.*inferiore.*scaduta/)
  assert.match(plan.items[1].label, /oggi/)
  assert.equal(plan.active, 2)
  assert.equal(plan.weight, rows[0].weight + rows[1].weight)
  assert.equal(plan.upcoming, 2)
  assert.equal(plan.missing, 2)
})

test('contributi: una seduta incompleta non è sommata, zero invece è una rilevazione valida', () => {
  const book = sample()
  const full = analyze(book)
  assert.equal(pulse(full).net, full.day)
  assert.ok(Math.abs(pulse(full).sectors.reduce((sum, [, w]) => sum + w, 0) - 100) < 1e-8)
  delete book.stocks[0].dayEUR
  const missing = pulse(analyze(book))
  assert.equal(missing.day, false)
  assert.equal(missing.net, null)
  assert.equal(missing.moves.length, full.rows.length - 1)
  assert.ok(missing.moves.every((m) => m.amount === m.s.dayEUR))
  for (const s of book.stocks) s.dayEUR = 0
  assert.equal(pulse(analyze(book)).net, 0)
  assert.deepEqual(agenda([], {}, '2026-12-28').items, [])
})
