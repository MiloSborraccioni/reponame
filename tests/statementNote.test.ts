import assert from 'node:assert/strict'
import test from 'node:test'
import type { Period, Report } from '../src/market.ts'
import { statementNote } from '../src/statementNote.ts'

function period(date: string, fields: Partial<Period> = {}): Period {
  return {
    date,
    currency: 'EUR',
    filed: null,
    revenue: 100,
    operating: 15,
    income: 10,
    operatingCash: 12,
    fcf: 8,
    assets: 300,
    equity: 100,
    netDebt: 40,
    ...fields,
  }
}

function report(yearly: Period[], quarterly: Period[] = []): Report {
  return {
    code: 'ABC.MI',
    name: 'ABC',
    asOf: '2026-01-01',
    pe: null,
    roe: null,
    growth: -98,
    margin: 99,
    yearly,
    quarterly,
  }
}

const annual = (fields: Partial<Period>, prior: Partial<Period> = {}) =>
  statementNote(report([period('2025-12-31', fields), period('2024-12-31', prior)]), true)

test('ultima chiusura valida, non i dati sintetici del titolo; nessuna mutazione', () => {
  const data = report([
    period('2024-12-31'),
    period('2026-02-30'),
    period('2025-12-31', { revenue: 120, operating: 21, income: 12, fcf: 9, netDebt: -5 }),
  ])
  const copy = structuredClone(data)
  const note = statementNote(data, true)
  assert.deepEqual(data, copy)
  assert.match(note.context, /ABC\.MI.*Esercizio.*31 dic 2025.*EUR/)
  assert.match(note.title, /Ricavi in crescita.*utile.*cassa/)
  assert.match(note.summary!, /risultato operativo.*3 EUR superiore.*15%/)
  assert.match(note.checks!.growth, /un punto di margine operativo vale 1,2 EUR/)
  assert.match(note.limit!, /non separa prezzi, costi/)
  const evidence = note.positives.join(' ')
  assert.match(evidence, /Ricavi 120 EUR \(\+20% a\/a\)/)
  assert.match(evidence, /Margine operativo: 17,5% \(\+2,5 pp a\/a\)/)
  assert.match(evidence, /FCF\/utile: 75%/)
  assert.match(evidence, /cassa netta di 5 EUR.*debito netto di 40 EUR/)
  assert.match(note.watch, /75%/)
  assert.deepEqual(note.risks, [])
})

test('selezione storica: solo il trimestre omologo, anche con cambio di valuta successivo', () => {
  const selected = period('2025-02-01', { currency: 'USD', revenue: 125, operating: 15 })
  const prior = period('2024-01-27', { currency: 'USD' })
  const data = report(
    [period(selected.date)],
    [
      period('2025-05-01', { income: -900 }),
      selected,
      period('2024-11-01', { currency: 'USD', revenue: 800 }),
      prior,
    ],
  )
  const note = statementNote(data, false, selected.date)
  assert.deepEqual(note, statementNote(report([], [selected, prior]), false))
  assert.match(note.context, /Trimestre.*1 feb 2025.*USD/)
  assert.match(note.title, /Ricavi in crescita, margine operativo in calo/)
  assert.match(note.summary!, /3,75 USD inferiore/)
  assert.match(note.positives.join(' '), /\+25% a\/a/)
  assert.match(note.risks.join(' '), /12% \(-3 pp a\/a\)/)
  assert.match(note.watch, /15%/)
})

test('in assenza di una chiusura univoca non ripiega su un altro bilancio', () => {
  const p = period('2025-12-31')
  for (const note of [
    statementNote(report([p]), false),
    statementNote(report([p]), true, '2026-12-31'),
    statementNote(report([p, p]), true),
    statementNote(report([period('2025-02-31')]), true),
  ]) {
    assert.match(note.title, /Chiusura/)
    assert.deepEqual([...note.positives, ...note.risks], [])
  }
})

test('omologo assente, ambiguo o in altra valuta: livelli sì, tendenze no', () => {
  const p = period('2025-12-31', { income: 15, fcf: 12, netDebt: -1 })
  const prior = period('2024-12-31', { revenue: 70, income: -10 })
  for (const [others, reason] of [
    [[period('2024-09-30')], /omologo assente/],
    [[prior, period('2024-12-29')], /più periodi/],
    [[{ ...prior, currency: 'USD' }], /valuta/],
    [[{ ...prior, currency: 'n.d.' }], /valuta/],
  ] as const) {
    const note = statementNote(report([], [p, ...others]), false)
    assert.match(note.watch, reason)
    assert.match(note.positives.join(' '), /FCF\/utile: 80%/)
    assert.doesNotMatch(JSON.stringify(note), /crescita|anno prima|dalla perdita|% a\/a|pp a\/a/i)
  }
})

test('valuta del periodo mancante: non eredita quella precedente', () => {
  for (const currency of ['', 'XXX', 'n.d.']) {
    const note = annual({ currency })
    assert.match(note.title, /Valuta/)
    assert.deepEqual([...note.positives, ...note.risks], [])
    assert.doesNotMatch(note.context, /EUR/)
  }
})

test('basi non positive o mancanti non generano crescita né margini fittizi', () => {
  for (const revenue of [null, 0, -4, NaN, Infinity]) {
    const current = annual({ revenue })
    const previous = annual({ revenue: 120 }, { revenue })
    assert.match(previous.watch, /Ricavi non confrontabili/)
    if (revenue === 0) assert.match(current.risks.join(' '), /-100% a\/a.*margini non significativi/)
    else assert.match(current.watch, /Ricavi non confrontabili/)
    for (const note of [current, previous]) {
      assert.doesNotMatch(JSON.stringify(note), /NaN|Infinity|undefined|crescita|pp a\/a|Ricavi [^()]*\(\+/)
    }
    assert.doesNotMatch(current.positives.join(' '), /Margine/)
    assert.match(previous.positives.join(' '), /Margine operativo: 12,5%/)
  }
})

test('se i ricavi scendono ma il margine netto migliora, distingue i due segnali', () => {
  const note = annual({ revenue: 80, operating: null })
  assert.match(note.title, /Ricavi in calo, margine netto in recupero/)
  assert.match(note.positives.join(' '), /12,5% \(\+2,5 pp a\/a\)/)
  assert.match(note.risks.join(' '), /-20% a\/a/)
})

test('distingue flusso operativo e cassa libera quando l’utile non si traduce in liquidità', () => {
  const negative = annual({ fcf: -4 })
  assert.match(negative.title, /cassa libera negativa/)
  assert.match(negative.positives.join(' '), /Flusso di cassa operativo/)
  assert.match(negative.risks.join(' '), /-4 EUR; FCF\/utile: -40%/)
  assert.match(negative.watch, /investimenti/)
  assert.match(negative.summary!, /10 EUR.*-4 EUR.*16 EUR/)
  assert.match(negative.checks!.growth, /14 EUR/)
  assert.match(negative.limit!, /non isolano.*circolante, investimenti/)
  const zero = annual({ fcf: 0, operatingCash: 0 })
  assert.match(zero.title, /senza cassa operativa positiva/)
  assert.match(zero.watch, /crediti/)
  assert.match(zero.risks.join(' '), /FCF\/utile: 0%/)
  const missing = annual({ fcf: null })
  assert.match(missing.watch, /Manca il free cash flow/)
  assert.doesNotMatch(JSON.stringify(missing), /FCF\/utile|cassa libera nulla/)
})

test('distingue il calo del FCF a fronte di utili crescenti dalla conversione parziale', () => {
  const divergent = annual({ income: 12, fcf: 7 })
  assert.match(divergent.title, /utile cresce.*cassa libera diminuisce/)
  assert.match(divergent.summary!, /da 80 a 58,3 EUR/)
  assert.match(divergent.risks.join(' '), /-12,5% a\/a/)
  const weak = annual({ fcf: 3 })
  assert.match(weak.title, /metà dell’utile/)
  assert.match(weak.risks.join(' '), /FCF\/utile: 30%/)
})

test('passaggi tra utile e perdita senza tassi su basi negative o nulle', () => {
  const loss = annual({ income: -5 })
  assert.match(loss.title, /Cassa libera positiva nonostante la perdita/)
  assert.match(loss.summary!, /15 EUR.*-5 EUR.*-20 EUR/)
  assert.match(loss.checks!.growth, /pareggio.*5 EUR/)
  assert.match(loss.watch, /risultato operativo positivo/)
  assert.match(loss.risks.join(' '), /-5 EUR contro 10 EUR/)
  assert.doesNotMatch(JSON.stringify(loss), /FCF\/utile|-150%/)
  const recovery = annual({}, { income: -5 })
  assert.match(recovery.title, /Dalla perdita all’utile/)
  assert.match(recovery.positives.join(' '), /10 EUR contro -5 EUR/)
  assert.doesNotMatch(JSON.stringify(annual({ income: 0 })), /FCF\/utile/)
})

test('pressione sul patrimonio e passaggio da cassa a debito senza percentuali sul cambio di segno', () => {
  const debt = annual({ netDebt: 110, equity: 90 }, { netDebt: -10 })
  assert.match(debt.title, /Più debito netto, meno capitale proprio/)
  assert.match(debt.summary!, /aumenta di 120 EUR.*riduce di 10 EUR/)
  assert.match(debt.limit!, /quando scadono/)
  assert.match(debt.risks.join(' '), /debito netto di 110 EUR.*cassa netta di 10 EUR.*oltre il patrimonio/)
  assert.match(debt.watch, /scadenze/)
  for (const equity of [0, -1]) {
    const note = annual({ equity, revenue: 125, income: 40 })
    assert.match(note.title, /Patrimonio netto non positivo/)
    assert.doesNotMatch(JSON.stringify(note), /Infinity|oltre il patrimonio/)
  }
})

test('arrotonda gli importi alle frazioni di unità senza azzerare i valori minimi', () => {
  const note = annual({ revenue: 8_547_000_000, income: 0.3298, fcf: 0.02636 })
  const evidence = [...note.positives, ...note.risks].join(' ')
  assert.match(evidence, /Risultato netto: 0,33 EUR/)
  assert.match(evidence, /Free cash flow: 0,03 EUR/)
  assert.match(annual({ income: -0.0004 }).risks.join(' '), /-4E-4 EUR/)
})

test('verifica tattica: distingue chiusura, deposito e pubblicazione, scarta date impossibili', () => {
  const filed = annual({ filed: '2026-02-12' })
  assert.match(filed.checks!.tactical, /Deposito del 12 feb 2026.*già comunicato/)
  for (const date of ['2025-12-30', '2026-02-30', null]) {
    const note = annual({ filed: date })
    assert.match(note.checks!.tactical, /chiusura del 31 dic 2025.*non indica/)
  }
})
