import test from 'node:test'
import assert from 'node:assert/strict'
import { sectorProjection } from '../src/opportunitySector.ts'
const common = { price: '10', years: '5', discount: '10', payout: '100', book: '10', roe: '10', pb: '1' }
test('distribuzioni scontate una sola volta e controllo della solvibilità', () => {
  const bank = sectorProjection('bank', common, [])
  assert.ok(Math.abs(bank.paths![1].history.at(-1)!.value - 10) < 1e-8)
  const insurer = { ...common, premium: '100', other: '5', tax: '20', haircut: '10', scr: '20' }
  assert.ok(sectorProjection('insurance', insurer, []).error)
  const result = sectorProjection('insurance', insurer, ['200', '95'])
  assert.equal(result.capital, 150)
  assert.equal(result.paths![1].roe, 8)
  assert.equal(sectorProjection('life', insurer, ['200']).paths![1].roe, 10)
})
test('FFO e NAV indipendenti, nessuna imputazione di una voce assente', () => {
  const data = {
    ...common,
    ffo: '1',
    ffoGrowth: '0',
    nav: '20',
    navDiscount: '50',
    navGrowth: '0',
    multiple: '10',
  }
  const row = sectorProjection('property', data, []).paths![1].history.at(-1)!
  assert.equal(row.value, row.navValue)
  assert.ok(sectorProjection('property', { ...data, ffo: '' }, []).error)
})
