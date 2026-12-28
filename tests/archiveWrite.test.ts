import test from 'node:test'
import assert from 'node:assert/strict'
import { saveIfCurrent } from '../src/archiveWrite.ts'
import { sample } from '../src/sample.ts'

test('un secondo salvataggio dalla stessa versione non sovrascrive il primo, anche a parità di data', () => {
  const first = sample()
  let raw: string | null = null
  const storage = {
    getItem: () => raw,
    setItem: (_: string, value: string) => {
      raw = value
    },
  }
  const next = { ...first, fx: 1.18 }
  assert.ok(saveIfCurrent(storage, 'k', first, next, true))
  assert.equal(saveIfCurrent(storage, 'k', first, { ...first, fx: 1.21 }, true), false)
  assert.deepEqual(JSON.parse(String(raw)), JSON.parse(JSON.stringify(next)))
  raw = JSON.stringify(next, null, 2)
  assert.ok(saveIfCurrent(storage, 'k', next, first, false))
  raw = null
  assert.equal(saveIfCurrent(storage, 'k', first, next, false), false)
  raw = '{'
  assert.throws(() => saveIfCurrent(storage, 'k', first, next, false))
  assert.equal(raw, '{')
})
