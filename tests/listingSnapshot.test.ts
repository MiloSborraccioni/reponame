import assert from 'node:assert/strict'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { milanDirectory } from '../server/directory.ts'
import snapshot from '../server/equities.json' with { type: 'json' }
import { validIsin } from '../src/isin.ts'
import { listingRank, searchKey } from '../src/listingSearch.ts'

test('nessun alias di borsa o suffisso societario oscura il simbolo, nome o ISIN originale del catalogo', () => {
  // Exercise each row directly: querying the entire directory per name would be quadratic.
  const lines = gunzipSync(Buffer.from(snapshot.data, 'base64')).toString().split('\n')
  const failures: string[] = []
  for (const line of lines) {
    const [symbol, name, mic, , currency, id] = line.split('\t')
    const isin = validIsin(id) ? id : ''
    const key = searchKey({ symbol, name, mic, currency, isin })
    for (const q of [symbol, name, isin]) {
      if (q && (q.length > 200 || listingRank(q)(key) < 0)) failures.push(`${mic}:${symbol} · ${q}`)
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 10).join('\n'))
})

test('le varianti italiane funzionano per ogni voce del listino, comprese le integrazioni locali', () => {
  for (const item of milanDirectory()) {
    const key = searchKey(item)
    const ticker = item.symbol.slice(0, -3)
    for (const query of [
      `BIT:${ticker}`,
      `${ticker} IM`,
      `${item.name} Euronext Milan`,
      `${item.name} Group`,
      ...(item.isin ? [`${item.isin} Milano`] : []),
    ])
      assert.ok(listingRank(query)(key) >= 0, `${item.symbol} · ${query}`)
  }
})
