import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '../api/filings.ts'
import { resolveClass, documents } from '../server/filings.ts'
import { documentUrl, evidenceKey, readFred, withEvidence, type EvidenceBook } from '../src/filings.ts'
import { readArchive } from '../src/opening.ts'
import { makeBook } from '../src/book.ts'

test('archived evidence survives a round trip and is isolated by listing and ISIN', () => {
  const stock = {
    symbol: 'GOOG',
    name: 'Alphabet',
    exchange: 'NASDAQ',
    sector: 'IT',
    currency: 'USD' as const,
    quantity: 1,
    cost: 100,
    price: 120,
    isin: 'US02079K1079',
  }
  const original: EvidenceBook = makeBook([stock], 1.1, '2026-01-02', '2026-01-02', false)
  const key = evidenceKey(stock)
  const saved = withEvidence(original, stock, 'Prima nota')
  assert.equal(original.evidence, undefined)
  assert.equal(saved.theses, original.theses)
  const loaded: EvidenceBook = readArchive(JSON.stringify(saved))
  assert.equal(loaded.evidence?.[key], 'Prima nota')
  for (const alternate of [
    { ...stock, isin: 'US02079K3059' },
    { ...stock, isin: undefined },
    { ...stock, exchange: 'NYSE' },
  ]) {
    assert.equal(loaded.evidence?.[evidenceKey(alternate)], undefined)
  }
  const second = { ...stock, symbol: 'GOOGL', isin: 'US02079K3059' }
  const both = withEvidence(loaded, second, 'Altra classe')
  const cleared = withEvidence(both, stock, null)
  assert.deepEqual(cleared.evidence, { [evidenceKey(second)]: 'Altra classe' })
  assert.equal(both.evidence?.[key], 'Prima nota')
})

test('SEC checks class, corresponding venue, issuer and direct document path', () => {
  const index = {
    fields: ['cik', 'name', 'ticker', 'exchange'],
    data: [[1067983, 'Berkshire', 'BRK-B', 'NYSE']],
  }
  const id = resolveClass(index, 'BRK-B')
  assert.equal(id.isin, 'US0846707026')
  assert.throws(() => resolveClass(index, 'BRK-A'))
  assert.throws(() => resolveClass({ ...index, data: index.data.concat(index.data) }, 'BRK-B'))
  const recent = {
    form: ['10-K'],
    filingDate: ['2025-02-20'],
    accessionNumber: ['0001067983-25-000001'],
    primaryDocument: ['annual.htm'],
  }
  const source = {
    ...id,
    tickers: ['BRK-A', 'BRK-B'],
    exchanges: ['NYSE', 'NYSE'],
    name: 'Berkshire',
    filings: { recent },
  }
  assert.equal(
    documents(id, source).items[0].url,
    'https://www.sec.gov/Archives/edgar/data/1067983/000106798325000001/annual.htm',
  )
  assert.throws(() => documents(id, { ...source, cik: '0000000001' }))
  assert.throws(() => documents(id, { ...source, exchanges: ['NYSE', 'Nasdaq'] }))
  recent.primaryDocument = ['../annual.htm']
  assert.deepEqual(documents(id, source).items, [])
})

test('FRED leaves blanks out and checks observation order, series and date', () => {
  const csv = 'observation_date,DGS10\r\n2025-01-02,4.30\r\n2025-01-03,\r\n2025-01-06,4.21'
  assert.deepEqual(
    readFred(csv, 'DGS10').map((x) => x.value),
    [4.3, 4.21],
  )
  assert.throws(() => readFred(csv, 'UNRATE'))
  assert.throws(() => readFred(csv, 'DGS10', '2025-01-03'))
  assert.throws(() => readFred(csv + '\n2025-01-06,0', 'DGS10'))
  assert.equal(documentUrl('javascript:alert(1)'), '')
  assert.equal(documentUrl('https://user:pass@example.com/'), '')
})

test('filings rejects cross-site requests and surplus fields before upstream access', async () => {
  for (const site of ['same-origin', 'cross-site']) {
    const response = await POST(
      new Request('https://example.com/api/filings', {
        method: 'POST',
        headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
        body: JSON.stringify({ ticker: 'AAPL', note: 'private' }),
      }),
    )
    assert.equal(response.status, site === 'same-origin' ? 400 : 403)
  }
})
