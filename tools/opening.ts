// Manual, owner-approved provisioning only. Never part of the build or fixtures.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { readCSV, csv } from '../src/book.ts'
import { exchange } from '../src/sample.ts'

const source = process.argv[2]
if (!source) throw Error('Specifica il CSV esterno al repository.')
const stocks = readCSV(await readFile(source, 'utf8'))
const dir = new URL('../public/__cursor/assets/', import.meta.url)
await mkdir(dir, { recursive: true, mode: 0o700 })
await writeFile(
  new URL('opening.json', dir),
  JSON.stringify({ csv: csv(stocks), fx: exchange.value, fxDate: exchange.date }),
  { flag: 'wx', mode: 0o600 },
)
console.log(`${stocks.length} posizioni · asset privato escluso da Git`)
