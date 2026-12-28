import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook } from '../src/book.ts'
import { readiness } from '../src/readiness.ts'
import { sample } from '../src/sample.ts'

test('copertura per peso: distingue identificativo, P/L di seduta, tesi, modello e data cambio', () => {
  const book = sample()
  book.fxDate = '2026-05-01'
  book.stocks[0].isin = 'NL0010273215'
  delete book.stocks[1].dayEUR
  book.stocks[2].dayEUR = 0
  const stats = analyze(book)
  const [a, b, c] = stats.rows
  const model = {
    eps: 3,
    years: 5,
    multiple: 16,
    growth: 10,
    discount: 8,
    date: '2026-05-02',
    source: 'Bilancio',
  }
  book.models = { [a.id]: model, [b.id]: { ...model, date: '2026-05-09' }, [c.id]: { ...model, source: ' ' } }
  const report = readiness(book, stats, '2026-05-07')
  assert.equal(report.fxAge, 6)
  assert.equal(report.identity.complete, 1)
  assert.deepEqual(report.daily.missing, [b])
  assert.equal(report.theses.complete, 1)
  assert.equal(report.models.complete, 1)
  assert.ok(Math.abs(report.models.weight - a.weight) < 1e-9)
  assert.equal(report.identity.weight, report.models.weight)
})

test('archivio vuoto: nessuna copertura presunta', () => {
  const book = makeBook([], 1, '')
  const report = readiness(book, analyze(book), '2026-05-07')
  assert.equal(report.fxAge, null)
  assert.equal(report.daily.weight, 0)
  assert.equal(report.identity.complete, 0)
})
