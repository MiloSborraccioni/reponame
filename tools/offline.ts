import { readFile, writeFile, realpath } from 'node:fs/promises'
import { resolve, dirname, relative } from 'node:path'
import { readCSV } from '../src/book.ts'

const [input, output] = process.argv.slice(2)
if (!input || !output || !output.endsWith('.html'))
  throw Error('Uso: node tools/offline.ts sorgente.csv /percorso/privato/Meridian.html')
const dir = await realpath(dirname(resolve(output)))
if (!relative(await realpath('.'), dir).startsWith('../'))
  throw Error('La destinazione deve essere esterna al progetto.')
const csv = await readFile(input)
readCSV(csv.toString('utf8'))
const html = await readFile('dist/index.html', 'utf8')
const tag = `<meta name="local-import" content="${csv.toString('base64')}">`
// Personal information never enters the static asset directory or the installer.
await writeFile(output, html.replace('<head>', '<head>' + tag), { mode: 0o600, flag: 'wx' })
