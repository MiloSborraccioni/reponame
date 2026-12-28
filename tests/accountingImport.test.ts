import test from 'node:test'
import assert from 'node:assert/strict'
import { bankSheet, mappedStatement, closingHeader, importClosings } from '../src/accountingCsv.ts'
import { nav } from '../src/accounting.ts'
test('colonne bancarie riordinate e migliaia solo con scelta esplicita', () => {
  const sheet = bankSheet('Divisa;Qta;ISIN;Giorno;Extra\neur;1.200,50;FR0000121014;31/12/2025;—')
  const map = [3, 2, 0, 1]
  assert.equal(mappedStatement(sheet, 'posizioni', map, true).rows[0].quantity, 1200.5)
  assert.throws(() => mappedStatement(sheet, 'posizioni', map, false))
  assert.throws(() => mappedStatement(sheet, 'posizioni', [3, 2, 1, 1], true))
})
test('importazione atomica saldi con indici e valuta, senza duplicati', () => {
  const text = closingHeader + '\n2025-12-31;100;10;11;1,1;0;125;160;;'
  const rows = importClosings(text, [])
  assert.equal(nav(rows[0]), 120)
  assert.throws(() => importClosings(text, rows))
  assert.throws(() => importClosings(text.replace('1,1', ''), []))
  assert.throws(() => importClosings(text + '\n2026-01-01;1;0;0;;2;;;;', []))
})
