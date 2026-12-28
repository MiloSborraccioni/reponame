import { test } from 'node:test'
import assert from 'node:assert/strict'
import { milanDirectory, searchDirectory } from '../server/directory.ts'
import { directoryCode, listingFilter, localMatches, milanFilter } from '../src/listingSearch.ts'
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

test('nomi legali, gruppi e punteggiatura: stessi risultati a Milano, nel globo e nei seguiti', () => {
  const milan = milanDirectory()
  for (const item of milan) assert.ok(milanFilter(`${item.name} Group`)(item), item.symbol)
  for (const [q, symbol] of [
    ['Eni S.p.A. Group', 'ENI.MI'],
    ['Enel S.p.A. Euronext Milan', 'ENEL.MI'],
    ['Gruppo Intesa San Paolo S.p.A.', 'ISP.MI'],
    ['Banca Monte dei Paschi di Siena SpA', 'BMPS.MI'],
    ['DeLonghi Group', 'DLG.MI'],
    ['Pirelli & C. S.p.A.', 'PIRC.MI'],
    ['Uni Credit Milano', 'UCG.MI'],
    ['Poste Italiane Borsa Italiana', 'PST.MI'],
    ['G IM Equity', 'G.MI'],
    ['XMIL:BAMI', 'BAMI.MI'],
    ['ABB Ltd Milano', '1ABB.MI'],
    ['Nestlé Milano', '1NESN.MI'],
    ['Nestle SA Milano EUR', '1NESN.MI'],
  ]) {
    assert.equal(searchDirectory(q).items[0]?.symbol, symbol, q)
    assert.equal(searchDirectory(q, 0, '380', 'XMIL').items[0]?.symbol, symbol, q)
    assert.equal(localMatches(milan, q)[0]?.symbol, symbol, q)
  }
  assert.deepEqual(
    milan.filter(milanFilter('Webuild Group')).map((r) => r.symbol),
    ['WBD.MI', 'WBDR.MI'],
  )
  assert.ok(milan.filter(milanFilter('servizi pubblici')).some((r) => r.symbol === 'ENEL.MI'))
})

test('sedi e classi internazionali: corrispondenze esatte prima degli alias', () => {
  for (const [q, symbol] of [
    ['Ferrari Group', 'FERGR.AS'],
    ['Nasdaq, Inc.', 'NDAQ'],
    ['ASML Holding N.V.', 'ASML.AS'],
    ['LVMH Moët Hennessy Louis Vuitton SE', 'MC.PA'],
    ['Hermès International SCA Paris', 'RMS.PA'],
    ['Loreal SA Euronext Paris', 'OR.PA'],
    ['SIX:NESN', 'NESN.SW'],
    ['Nestlé S.A. Zurigo', 'NESN.SW'],
    ['ABBN SW Equity', 'ABBN.SW'],
    ['ETR:SAP', 'SAP.DE'],
    ['SAP.XETRA', 'SAP.DE'],
    ['FRA:SAP', 'SAP.F'],
    ['BME:SAN', 'SAN.MC'],
    ['LSE:AZN', 'AZN.L'],
    ['AAPL US Equity', 'AAPL'],
    ['NASDAQ:AAPL', 'AAPL'],
    ['F.US', 'F'],
    ['NYSE:BRK.B', 'BRK-B'],
    ['BRK-B.US', 'BRK-B'],
  ])
    assert.equal(searchDirectory(q).items[0]?.symbol, symbol, q)
  assert.deepEqual(
    searchDirectory('Berkshire Hathaway NYSE').items.map((r) => r.symbol),
    ['BRK-A', 'BRK-B'],
  )
  assert.equal(directoryCode(searchDirectory('ABBN.SW').items[0]), '')
  assert.equal(searchDirectory('SIX:NESN', 0, '380').total, 0)
  assert.equal(searchDirectory('NYSE:RACE', 0, '840', 'XNAS').total, 0)
  for (const q of ['AAPL.MI', 'ABB.MI', 'NYSE:AAPL', 'NASDAQ:RACE', 'SIX:ABB', 'XETR:ENEL']) {
    assert.equal(searchDirectory(q).total, 0, q)
    assert.equal(milanDirectory().filter(milanFilter(q)).length, 0, q)
  }
})

test('opportunità: nome, settore e codice EODHD senza dedurre MIC o ISIN', () => {
  const item = {
    code: 'ISP.MI',
    name: 'Intesa Sanpaolo SpA',
    sector: 'Financial Services',
  }
  for (const q of ['Gruppo Intesa San Paolo', 'BIT:ISP', 'ISP IM', 'Financial Services'])
    assert.ok(listingFilter(q)(item), q)
  for (const q of ['NYSE:ISP', 'ISP.US', 'IT0000072618']) assert.ok(!listingFilter(q)(item), q)
  const us = { code: 'AAPL.US', name: 'Apple Inc.', sector: 'Technology' }
  assert.ok(listingFilter('Apple US')(us))
  assert.ok(!listingFilter('NASDAQ:AAPL')(us))
  assert.ok(!listingFilter('AAPL.MI')(us))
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
    { q: 'A'.repeat(201) },
    { q: 'Bank', position: 'test' },
    { q: 'Bank', offset: -1 },
    { q: '', scope: '380', mic: 'XNYS' },
    { q: '', scope: 'unknown' },
    { q: 'Ferrari', mic: 'XMIL' },
    { q: '', scope: ['380'] },
  ])
    assert.equal((await request(body)).status, 400)
  assert.equal((await request({ q: '東'.repeat(200) })).status, 200)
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
