import { test } from 'node:test'
import assert from 'node:assert/strict'
import { milanDirectory, searchDirectory } from '../server/directory.ts'
import { directoryCode, milanFilter } from '../src/listingSearch.ts'
import { POST } from '../api/directory.ts'
import { areas, byMic, listingPlace, places } from '../src/geography.ts'

test('globo: sedi locali e MIC danno lo stesso Paese; nessuna attribuzione per sedi sconosciute', () => {
  assert.equal(listingPlace('BIT'), listingPlace('XMIL'))
  assert.equal(listingPlace('NYSE'), listingPlace('NASDAQ'))
  assert.equal(listingPlace('ETR')?.name, 'Germania')
  assert.equal(listingPlace('unknown'), undefined)
})

test('globo: listino e non domicilio, piazze distinte e copertura per area', () => {
  const italy = searchDirectory('Ferrari', 0, '380')
  assert.ok(italy.items.some((r) => r.symbol === 'RACE.MI' && r.mic === 'XMIL'))
  assert.ok(italy.items.every((r) => ['XMIL', 'ETLX'].includes(r.mic)))
  assert.ok(searchDirectory('Ferrari', 0, 'Nord America', 'XNYS').items.some((r) => r.symbol === 'RACE'))
  assert.equal(searchDirectory('Ferrari', 0, '380', 'XNYS').total, 0)
  assert.ok(searchDirectory('Toyota', 0, 'Asia orientale', 'XJPX').items.some((r) => r.symbol === '7203.T'))
  const scopes = areas.map((name) => searchDirectory('', 0, name))
  assert.equal(
    scopes.reduce((n, r) => n + r.total, 0),
    italy.size - 1,
  ) // one listing has no MIC
  assert.deepEqual(new Set(scopes.flatMap((r) => r.exchanges.map((e) => e.code))), new Set(byMic.keys()))
  assert.equal(places.flatMap((p) => p.mics).length, byMic.size)
})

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

test('Prysmian: stesso ISIN e prima sede Milano in ricerca, globo e catalogo anche senza prezzi', () => {
  for (const q of [
    'Prysmian',
    'prysmian spa',
    'Prysmian S.p.A.',
    'Prysmian Group',
    'Prysmian Euronext',
    'Euronext Milan Prysmian',
    'Prysmian Borsa Italiana',
    'BIT:PRY',
    'PRY IM',
    'PRY',
    'PRY.MI',
    'IT0004176001',
  ]) {
    const [item] = searchDirectory(q).items
    assert.equal(item?.isin, 'IT0004176001', q)
    assert.equal(directoryCode(item), 'PRY.MI', q)
    assert.deepEqual(searchDirectory(q, 0, '380', 'XMIL').items[0], item)
    assert.deepEqual(milanDirectory().filter(milanFilter(q)), [item], q)
  }
  assert.ok(!searchDirectory('Prysmian', 0, '276').items.some((r) => r.mic === 'XMIL'))
  assert.ok(searchDirectory('Prysmian').items.some((r) => directoryCode(r) === 'AEU.XETRA'))
})

test('codici suggeriti solo per corrispondenze di sede, suffisso e valuta', () => {
  const [item] = searchDirectory('PRY.MI').items
  assert.equal(directoryCode({ ...item, mic: 'XPAR' }), '')
  assert.equal(directoryCode({ ...item, currency: 'USD' }), '')
  assert.equal(directoryCode({ ...item, mic: 'OTCM' }), '')
  assert.equal(directoryCode(searchDirectory('AAPL').items[0]), 'AAPL.US')
  assert.equal(directoryCode(searchDirectory('ASML Amsterdam').items[0]), 'ASML.AS')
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
    { q: '', scope: '380', mic: 'XNYS' },
    { q: '', scope: 'unknown' },
    { q: 'Ferrari', mic: 'XMIL' },
    { q: '', scope: ['380'] },
  ])
    assert.equal((await request(body)).status, 400)
  const response = await request({ q: 'Bank' })
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  const first = await response.json()
  assert.equal(first.items.length, 24)
  const second = await (await request({ q: 'Bank', offset: 24 })).json()
  assert.equal(second.total, first.total)
  assert.notDeepEqual(first.items, second.items)
  const milan = await (await request({ q: '', scope: '380', mic: 'XMIL' })).json()
  assert.equal(milan.items.length, 24)
  assert.ok(milan.items.every((item: { mic: string }) => item.mic === 'XMIL'))
})
