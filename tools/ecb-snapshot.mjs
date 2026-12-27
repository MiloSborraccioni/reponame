import {writeFile} from 'node:fs/promises'
import {readSeries} from '../server.mjs'

const data=await readSeries()
console.table(data.map(s=>({serie:s.name,...s.points.at(-1)})))
await writeFile(new URL('../src/ecb.json',import.meta.url),JSON.stringify(data,null,2)+'\n')
