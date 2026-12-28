import test from 'node:test'
import assert from 'node:assert/strict'
import { capitalSlices, segment } from '../src/capitalMap.ts'
import { analyze, makeBook, readCSV } from '../src/book.ts'

test('la mappa copre anche le posizioni minori, senza sommare due volte settori o simboli', () => {
  const csv = [
    'symbol;name;exchange;sector;currency;quantity;cost;price',
    ...Array.from({ length: 14 }, (_, i) => `AA${i};Nome ${i};MIL;Industria ${i % 2};EUR;1;10;${i + 1}`),
  ].join('\n')
  const { rows } = analyze(makeBook(readCSV(csv), 1.1, '2026-12-23'))
  for (const sectors of [false, true]) {
    const slices = capitalSlices(rows, sectors)
    assert.equal(slices.length, sectors ? 2 : 10)
    assert.deepEqual(slices.flatMap((s) => s.positions.map((p) => p.id)).sort(), rows.map((s) => s.id).sort())
    const last = slices.at(-1)!
    assert.ok(Math.abs(last.start + last.weight - 100) < 1e-8)
  }
  assert.deepEqual(capitalSlices([], true), [])
  assert.doesNotMatch(segment(0, 100), /NaN|Infinity/)
})
