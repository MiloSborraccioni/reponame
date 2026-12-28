import { download, type Dataset, type EurostatData, type Table } from '../src/eurostatData.ts'
export { parseEurostat, type EurostatData } from '../src/eurostatData.ts'

// Share in-flight requests. A failed table can be retried without reloading the other two.
const cache = new Map<Dataset, { until: number; result: Promise<Table | null> }>()
function read(dataset: Dataset) {
  const cached = cache.get(dataset)
  if (cached && Date.now() < cached.until) return cached.result
  const entry = {
    until: Date.now() + 3_600_000,
    result: download(dataset).catch(() => {
      entry.until = Date.now() + 60_000
      return null
    }),
  }
  cache.set(dataset, entry)
  return entry.result
}

export async function readEurostat(): Promise<EurostatData> {
  const [namq_10_gdp, une_rt_m, sts_inpr_m] = await Promise.all([
    read('namq_10_gdp'),
    read('une_rt_m'),
    read('sts_inpr_m'),
  ])
  return { namq_10_gdp, une_rt_m, sts_inpr_m }
}
