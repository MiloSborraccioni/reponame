import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { signals } from '../src/macroSignals.ts'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context)
  },
})
const { curveNote, scenarioNote } = await import('../src/macroIntel.tsx')
const { eurostatNote } = await import('../src/eurostat.tsx')
const { calendarNote } = await import('../src/calendar.tsx')
css.deregister()

test('curva: distingue l’inversione da un semplice calo e rispetta la finestra selezionata', () => {
  const points = [3, 2.5, 4].map((value, i) => ({ date: `2026-01-0${i + 1}`, value }))
  const series = [{ key: 'YC/test', name: '10A', unit: '%', points }]
  const eur2 = points.slice(0, 2).map((p) => ({ ...p, value: 2.75 }))
  const extras = { eur2, us: [], tips: [], events: [] }
  const day = '2026-01-12'
  const note = curveNote(signals(series, extras, 1), 1, day)!
  assert.match(note.title, /biennale ha superato il decennale.*2 gen 2026.*-25 pb.*-50 pb/)
  assert.match(note.risks.join(), /sette giorni/)
  assert.match(curveNote(signals(series, extras, 5), 5, day)!.title, /invertita.*storico insufficiente/)
  assert.match(curveNote(signals(series, null, 1), 1, day)!.risks.join(), /solo decennale/)
  assert.equal(curveNote(signals([], null, 1), 1, day), null)
})

test('simulazione: nota le compensazioni e isola il cambio senza sommare due volte l’interazione', () => {
  const result = { euro: 10, usa: -5, exchange: -5, impact: 0, rows: [] }
  const note = scenarioNote(result, 5, 'Ipotesi')
  assert.match(note.title, /per intero/)
  assert.equal(note.positives.length, 1)
  assert.equal(note.risks.length, 2)
  assert.match(note.watch, /cambio invariato.*\+5,00 €/i)
})

test('Eurostat: scarti in punti, disoccupazione più bassa, periodi disallineati e flag', () => {
  const point = (value: number, period: string, flag = '') => ({ value, period, flag })
  const table = (IT: ReturnType<typeof point>, EA21: ReturnType<typeof point>) => ({
    retrieved: 0,
    updated: 0,
    latest: { IT, EA21 },
  })
  const data = {
    namq_10_gdp: table(point(0, '2026-Q3'), point(0.2, '2026-Q3')),
    une_rt_m: table(point(5.4, '2026-10'), point(6, '2026-10')),
    sts_inpr_m: table(point(4, '2026-10'), point(1, '2026-09')),
  }
  const note = eurostatNote(data)!
  assert.match(note.positives.join(), /Disoccupazione.*0,6 punti percentuali sotto/)
  assert.match(note.risks.join(), /PIL reale.*0,2 punti percentuali sotto/)
  assert.match(note.watch, /periodi diversi/)
  data.une_rt_m.latest.IT.flag = 'f'
  assert.deepEqual(eurostatNote(data)!.positives, [])
})

test('calendario: zero valido, scarti omogenei e prossimo evento importante all’ora di Roma', () => {
  const retrieved = Date.parse('2026-05-10T08:00Z')
  const release = {
    id: '1',
    name: 'Vendite',
    day: '2026-05-10',
    time: retrieved,
    importance: 1,
    estimated: false,
    reference: null,
    source: null,
    updated: null,
    actual: '0%',
    consensus: '0%',
    surprise: { value: 0, unit: 'pp' },
    projection: '9%',
    previous: null,
    original: null,
  }
  const pending = { ...release, actual: null, consensus: null, surprise: null, time: retrieved + 60000 }
  const next = { ...pending, name: 'PIL', importance: 3, estimated: true, time: retrieved + 120000 }
  const snapshot = {
    country: 'IT' as const,
    from: release.day,
    to: release.day,
    retrieved,
    discarded: 0,
    atLimit: false,
    events: [release, pending, next],
  }
  const note = calendarNote(snapshot)!
  assert.match(note.context, /Italia/)
  assert.match(note.title, /0%, in linea/)
  assert.match(note.watch, /PIL.*10:02 Roma.*indicativo.*Consenso non disponibile/)
  assert.doesNotMatch(JSON.stringify(note), /9%/)
  const unmatched = { ...release, actual: '1M', consensus: '5K', surprise: null }
  assert.match(calendarNote({ ...snapshot, events: [unmatched] })!.title, /Nessuno è confrontabile/)
  assert.equal(calendarNote({ ...snapshot, events: [] }), null)
})
