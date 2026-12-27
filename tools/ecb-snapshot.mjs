import { writeFile } from 'node:fs/promises'
import { readSeries, readNews } from '../server/macro.mjs'

const [data, news] = await Promise.all([readSeries(), readNews()])
console.table(data.map((s) => ({ serie: s.name, ...s.points.at(-1) })))
await writeFile(new URL('../src/ecb.json', import.meta.url), JSON.stringify(data, null, 2) + '\n')
await writeFile(new URL('../src/news.json', import.meta.url), JSON.stringify(news, null, 2) + '\n')
