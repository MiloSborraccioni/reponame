import { writeFile } from 'node:fs/promises'
import { readSeries, readNews } from '../server/macro.mjs'
import { readEurostat } from '../server/eurostat.ts'

const [data, news, economy] = await Promise.all([readSeries(), readNews(), readEurostat()])
if (!Object.values(economy).every(Boolean)) throw Error('Eurostat incompleto: archivio invariato')
console.table(data.map((s) => ({ serie: s.name, ...s.points.at(-1) })))
await writeFile(new URL('../src/economy.json', import.meta.url), JSON.stringify(economy, null, 2) + '\n')
await writeFile(new URL('../src/ecb.json', import.meta.url), JSON.stringify(data, null, 2) + '\n')
await writeFile(new URL('../src/news.json', import.meta.url), JSON.stringify(news, null, 2) + '\n')
