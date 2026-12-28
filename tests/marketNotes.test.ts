import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AnalystNote } from '../src/analystNote.tsx'
import { catalystNote, eventNote, priceNote } from '../src/marketNotes.ts'
import { trace } from '../src/priceHistory.ts'

test('Radar: la lettura riguarda solo le sedute fino alla selezione, non il futuro', () => {
  const bars = (values: number[]) =>
    values.map((adjusted, i) => ({
      date: `2026-03-0${i + 2}`,
      adjusted,
      close: null,
      volume: null,
    }))
  const points = trace(bars([100, 80, 120]), bars([100, 70, 150]), 6)
  const first = priceNote('ONE', points, 0, 'TWO')
  assert.match(first.title, /prima seduta/)
  const down = priceNote('ONE', points, 1, 'TWO')
  assert.match(down.title, /calo.*10,00 punti sopra TWO/)
  assert.match(down.risks.join(' '), /25,00%/)
  assert.match(down.positives.join(' '), /non evita una perdita/)
  const recovered = priceNote('ONE', points, 2, 'TWO')
  assert.match(recovered.title, /rialzo.*30,00 punti sotto TWO/)
  assert.match(recovered.risks.join(' '), /recuperato/)
})

test('una perdita per azione può superare le attese; la prossima stima non è un risultato', () => {
  const report = {
    reportDate: '2026-02-13',
    periodEnd: null,
    session: null,
    currency: 'EUR',
    estimate: -2,
    actual: -1,
    surprisePct: null,
    upcoming: false,
  }
  const next = { ...report, reportDate: '2026-05-15', estimate: 0.34, actual: null, upcoming: true }
  const note = catalystNote({
    code: 'AAA.MI',
    news: null,
    earnings: { fetchedAt: 0, expiresAt: 1, items: [next, report] },
  })
  assert.match(note.title, /sopra le attese/)
  assert.match(note.risks.join(' '), /perdita/)
  assert.match(note.watch, /atteso 0,34 EUR/)
  assert.doesNotMatch(note.title, /0,34/)
})

test('le sorprese macro distinguono zero e dato assente; nessuna conclusione positiva automatica', () => {
  const event = {
    country: 'IT',
    title: 'Disoccupazione',
    date: '2026-01-12',
    previous: 4,
    estimate: 0,
    actual: 1,
  }
  const note = eventNote([event], true)
  assert.match(note.title, /\+1,00 rispetto al consenso/)
  assert.match(eventNote([event], false).title, /-4,00 rispetto al dato precedente/)
  const markup = renderToStaticMarkup(createElement(AnalystNote, { ...note, summary: 'Sintesi' }))
  assert.match(markup, /Sintesi/)
  assert.doesNotMatch(markup, /Punti di forza/)
  assert.match(eventNote([{ ...event, estimate: null }], true).title, /Manca/)
})
