import { test } from 'node:test'
import assert from 'node:assert/strict'
import { searchDirectory } from '../server/directory.ts'
import { POST } from '../api/directory.ts'

test('catalogo internazionale indipendente da demo, account dei fornitori e portafoglio', () => {
  for (const [term, symbol, isin] of [
    ['Ferrari', 'RACE.MI', 'NL0011585146'],
    ['Hermès', 'RMS.PA', 'FR0000052292'],
    ['aApL', 'AAPL', 'US0378331005'],
    ['Toyota', '7203.T', 'JP3633400001'],
    ['Samsung Electronics', '005930.KS', 'KR7005930003'],
    ['ASML Amsterdam', 'ASML.AS', 'NL0010273215'],
    ['IT0003128367', 'ENEL.MI', 'IT0003128367'],
  ]) {
    const { items, size } = searchDirectory(term)
    assert.ok(size > 90000)
    assert.equal(items[0].symbol, symbol)
    assert.equal(items[0].isin, isin)
  }
  const venues = searchDirectory('ASML').items
  assert.ok(venues.some((r) => r.currency === 'EUR' && r.mic === 'XAMS'))
  assert.ok(venues.some((r) => r.currency === 'USD' && r.mic === 'XNAS'))
  assert.equal(searchDirectory('BRK.B').items[0].symbol, 'BRK-B')
  assert.equal(searchDirectory('QZQ nonexistent corporation').total, 0)
})

test('ricerca privata: blocca il payload superfluo e non trasmette nulla all’esterno', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('rete non prevista'))
  const request = (body: unknown, site = 'same-origin') =>
    POST(
      new Request('http://localhost/api/directory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'sec-fetch-site': site },
        body: JSON.stringify(body),
      }),
    )
  assert.equal((await request({ q: 'Ford' }, 'cross-site')).status, 403)
  for (const body of [
    null,
    { q: '' },
    { q: '   ' },
    { q: '...' },
    { q: 42 },
    { q: 'A'.repeat(81) },
    { q: 'Bank', position: 'test' },
    { q: 'Bank', offset: -1 },
  ])
    assert.equal((await request(body)).status, 400)
  const response = await request({ q: 'Bank' })
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  const first = await response.json()
  assert.equal(first.items.length, 24)
  const second = await (await request({ q: 'Bank', offset: 24 })).json()
  assert.equal(second.total, first.total)
  assert.notDeepEqual(first.items, second.items)
})
