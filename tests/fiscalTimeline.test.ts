import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { annualGrowth, financialSeries, latestIntervalDays } from '../src/financialMetrics.ts'

const css = registerHooks({
  load(url, context, next) {
    return url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context)
  },
})
const { fiscalWindow, FiscalTimeline, GrowthStrip } = await import('../src/fiscalTimeline.tsx')
const { FinancialLens } = await import('../src/financialLens.tsx')
css.deregister()

const archive = Array.from({ length: 41 }, (_, i) => ({
  date: `${2025 - i}-12-31`,
  currency: 'GBP',
  filed: null,
  revenue: 100 * 1.05 ** (40 - i),
  operating: 12,
  income: 10,
  equity: 40,
  assets: 100,
  netDebt: -10,
  operatingCash: 11,
  fcf: 8,
}))
const pick = () => assert.fail('Nessuna selezione automatica al montaggio')

test('41 esercizi: selezione raggiungibile in ogni finestra, con omologo anche oltre il bordo', () => {
  for (const selected of archive) {
    const periods = fiscalWindow(archive, selected)
    assert.equal(periods.length, 8)
    assert.ok(periods.includes(selected))
    const ui = renderToStaticMarkup(
      createElement(FinancialLens, { periods, archive, annual: true, selected, pick }),
    )
    assert.match(
      ui,
      new RegExp(`aria-label="31 dic ${selected.date.slice(0, 4)}: [^"]*" aria-pressed="true"`),
    )
  }
  const first = fiscalWindow(archive, archive[0])
  const start = financialSeries(first, 'revenue', archive).points[0]
  assert.equal(start.previous?.date, '2017-12-31')
  assert.ok(Math.abs(start.change! - 5) < 1e-8)
  const html = renderToStaticMarkup(
    createElement(FiscalTimeline, { archive, selected: archive[40], annual: true, pick }),
  )
  assert.match(html, /41\/41/)
  assert.match(html, /31 dic 1985/)
  assert.equal(html.match(/<option/g)?.length, 41)
})

test('infrannuali: distingue una voce interamente assente da una copertura parziale', () => {
  const periods = archive.map((p, i) => ({ ...p, fcf: null, income: i < 21 ? 0 : null }))
  const html = renderToStaticMarkup(
    createElement(FiscalTimeline, { archive: periods, selected: periods[0], annual: false, pick }),
  )
  assert.match(html, /Ricavi 41\/41 · Utile netto 21\/41 · Cassa libera 0\/41/)
  assert.equal(latestIntervalDays([archive[0]]), null)
  assert.equal(latestIntervalDays([archive[0], { ...archive[1], date: '2025-06-30' }]), 184)
})

test('crescita storica fino alla data scelta: niente esercizi futuri, buchi o cambi di valuta', () => {
  assert.ok(Math.abs(annualGrowth(archive, 'revenue', 40)! - 5) < 1e-8)
  const history = archive.map((p, i) => (i === 12 ? { ...p, currency: 'USD' } : p))
  assert.equal(annualGrowth(history, 'income', 20), null)
  assert.equal(
    annualGrowth(
      archive.filter((_, i) => i !== 19),
      'income',
      20,
    ),
    null,
  )
  const html = renderToStaticMarkup(createElement(GrowthStrip, { archive: history, selected: history[20] }))
  assert.match(html, /31 dic 2005/)
  assert.match(html, /20 anni/)
  assert.doesNotMatch(html, /2025|30 anni/)
  assert.match(html, /5,00%/)
})

test('la valuta selezionata guida la scala; debito negativo, denominatore nullo e FCF mancante restano distinti', () => {
  const older = { ...archive[1], currency: 'USD', fcf: null }
  const page = [archive[0], older]
  assert.deepEqual(
    financialSeries(page, 'leverage', page, older).points.map((p) => p.value),
    [-25, null],
  )
  assert.equal(financialSeries([{ ...older, equity: 0 }], 'leverage').points[0].value, null)
  assert.equal(financialSeries([older], 'equityRatio').points[0].value, 40)
  assert.equal(financialSeries([older], 'fcf').points[0].value, null)
  assert.equal(financialSeries([{ ...older, revenue: 100 }], 'operatingCashMargin').points[0].value, 11)
})
