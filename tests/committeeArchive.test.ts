import assert from 'node:assert/strict'
import test from 'node:test'
import { archiveTarget, deleteResearch, loadResearch, saveResearch } from '../src/committeeArchive.ts'
import { order, type Packet } from '../src/committeeProtocol.ts'
import type { Result } from '../src/committeeRun.ts'

function memory() {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
}

const packet: Packet = { scope: 'analyst', question: 'Domanda privata', context: '[P] Dati privati' }
const rows: Result[] = order.map((role) => ({
  role,
  model: 'fixture',
  opinion: {
    position: 'Incerta',
    source: 'P',
    finding: 'Dati limitati.',
    objection: 'Margini ignoti.',
    test: 'Verificare i margini.',
  },
}))
const attempts = rows.map(() => ({ total_tokens: 120 }))

test('salvataggio esplicito, ripresa locale parziale o completa solo a parità di dati, senza invii', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail())
  const storage = memory()
  const target = (await archiveTarget(packet, ''))!
  assert.equal(saveResearch(storage, target, false, rows, attempts), false)
  assert.equal(storage.length, 0)
  const partial = rows.slice(0, 4)
  assert.ok(saveResearch(storage, target, true, partial, [undefined, ...attempts.slice(0, 4)]))
  assert.doesNotMatch(storage.getItem(target.key)!, /Domanda privata|Dati privati|consent/)
  const loaded = loadResearch(storage, (await archiveTarget({ ...packet }, ''))!)
  assert.deepEqual(loaded?.rows, partial)
  assert.equal(loaded?.attempts[0], undefined)
  for (const patch of [{ question: packet.question + ' ' }, { context: '[P] Dati diversi' }]) {
    const other: typeof target = (await archiveTarget({ ...packet, ...patch }, ''))!
    assert.equal(loadResearch(storage, other), undefined)
    storage.setItem(other.key, storage.getItem(target.key)!)
    assert.equal(loadResearch(storage, other), undefined)
  }
  assert.ok(saveResearch(storage, target, true, rows, attempts))
  assert.deepEqual(loadResearch(storage, target)?.rows, rows)
  deleteResearch(storage, target)
  assert.equal(loadResearch(storage, target), undefined)
  storage.setItem('meridian.book', 'archivio')
  deleteResearch(storage)
  assert.equal(storage.length, 1)
  assert.equal(storage.getItem('meridian.book'), 'archivio')
  assert.equal(fetch.mock.callCount(), 0)
})

test('nessun riuso su dossier omonimo, bozza diversa, fonte assente, sequenza interrotta o copia corrotta', async () => {
  const storage = memory()
  const make = (idea: string): Packet => ({
    scope: 'thesis',
    shareDraft: true,
    shareReports: false,
    input: JSON.stringify(
      { P: { strategy: 'Growth', currency: 'EUR', demo: false }, D: { idea, watch: '', invalid: '' } },
      null,
      2,
    ),
  })
  const target = (await archiveTarget(make('Riservata'), 'Identità privata'))!
  assert.ok(saveResearch(storage, target, true, rows, attempts))
  const raw = storage.getItem(target.key)!
  assert.doesNotMatch(raw, /Riservata|Identità privata/)
  assert.equal(loadResearch(storage, (await archiveTarget(make('Riservata'), 'Altra identità'))!), undefined)
  assert.equal(loadResearch(storage, (await archiveTarget(make('Nuova'), 'Identità privata'))!), undefined)
  const data = JSON.parse(raw)
  for (const damaged of [
    '{',
    JSON.stringify({ ...data, rows: rows.slice(1) }),
    raw.replace('"source":"P"', '"source":"V"'),
    raw.replace('"total_tokens":120', '"total_tokens":-1'),
  ]) {
    storage.setItem(target.key, damaged)
    assert.equal(loadResearch(storage, target), undefined)
  }
})
