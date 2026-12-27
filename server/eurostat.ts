const filters = {
  namq_10_gdp: { freq: 'Q', unit: 'CLV_PCH_PRE', s_adj: 'SCA', na_item: 'B1GQ' },
  une_rt_m: { freq: 'M', unit: 'PC_ACT', s_adj: 'SA', sex: 'T', age: 'TOTAL' },
  sts_inpr_m: { freq: 'M', unit: 'PCH_PRE', s_adj: 'SCA', indic_bt: 'PRD', nace_r2: 'B-D' },
}
const areas = ['EA21', 'IT', 'DE', 'FR'] as const
const periods = 6
type Dataset = keyof typeof filters
type Area = (typeof areas)[number]
type Observation = { period: string; value: number; flag: string }
type Table = { updated: number; retrieved: number; latest: Partial<Record<Area, Observation>> }
export type EurostatData = Record<Dataset, Table | null>

// Eurostat encodes both sparse and dense observations by their flat JSON-stat position.
type Cube = {
  class: string
  source: string
  extension: { id: string }
  updated: string
  id: string[]
  size: number[]
  dimension: Record<string, { category: { index: Record<string, number> } }>
  value: Record<number, unknown>
  status?: Record<number, unknown>
}

export function parseEurostat(dataset: Dataset, raw: unknown, retrieved: number): Table {
  const cube = raw as Cube
  const expected: Record<string, string> = filters[dataset]
  const updated = Date.parse(cube.updated)
  if (
    cube.class !== 'dataset' ||
    cube.source !== 'ESTAT' ||
    cube.extension?.id !== dataset.toUpperCase() ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:?\d\d)$/.test(cube.updated) ||
    !Number.isFinite(updated) ||
    updated > retrieved ||
    !Array.isArray(cube.id) ||
    !Array.isArray(cube.size) ||
    cube.id.length !== cube.size.length ||
    new Set(cube.id).size !== cube.id.length ||
    cube.id.length !== Object.keys(expected).length + 2
  )
    throw Error('Metadati Eurostat incoerenti')

  // Only geo and time may vary. Do not assume the order of dimensions or countries.
  let geoStride = 0,
    timeStride = 0,
    stride = 1
  for (let i = cube.id.length - 1; i >= 0; i--) {
    const name = cube.id[i]
    const size = cube.size[i]
    const index = cube.dimension[name].category.index
    const positions = Object.values(index)
    if (
      !positions.length ||
      positions.length !== size ||
      new Set(positions).size !== size ||
      positions.some((p) => !Number.isInteger(p) || p < 0 || p >= size)
    )
      throw Error('Indice Eurostat non valido')
    if (name === 'geo') {
      if (Object.keys(index).some((code) => !areas.some((area) => area === code)))
        throw Error('Area inattesa')
      geoStride = stride
    } else if (name === 'time') {
      if (size > periods) throw Error('Troppi periodi')
      timeStride = stride
    } else if (!Object.hasOwn(expected, name) || size !== 1 || index[expected[name]] !== 0) {
      throw Error('Serie Eurostat inattesa')
    }
    stride *= size
  }
  if (!geoStride || !timeStride) throw Error('Dimensioni Eurostat mancanti')

  const geo = cube.dimension.geo.category.index
  const time = cube.dimension.time.category.index
  const format = expected.freq === 'Q' ? /^\d{4}-Q[1-4]$/ : /^\d{4}-(0[1-9]|1[0-2])$/
  const dates = Object.keys(time).sort().reverse()
  const latest: Table['latest'] = {}
  for (const period of dates) {
    if (!format.test(period)) throw Error('Periodo non valido')
    const month = expected.freq === 'Q' ? Number(period.slice(-1)) * 3 : Number(period.slice(5))
    if (Date.UTC(Number(period.slice(0, 4)), month, 1) > updated) continue
    for (const area of areas) {
      if (geo[area] === undefined || latest[area]) continue
      const offset = geo[area] * geoStride + time[period] * timeStride
      const value = cube.value[offset]
      if (value == null) continue
      const flag = cube.status?.[offset] ?? ''
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        (dataset === 'une_rt_m' ? value < 0 || value > 100 : value < -100) ||
        typeof flag !== 'string' ||
        !/^[a-z ]{0,16}$/i.test(flag)
      )
        throw Error('Osservazione Eurostat non valida')
      latest[area] = { period, value, flag: flag.trim() }
    }
  }
  if (!Object.keys(latest).length) throw Error('Nessuna osservazione disponibile')
  return { updated, retrieved, latest }
}

async function download(dataset: Dataset) {
  const url = new URL(`https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${dataset}`)
  url.search = new URLSearchParams({
    lang: 'EN',
    ...filters[dataset],
    lastTimePeriod: String(periods),
  }).toString()
  for (const area of areas) url.searchParams.append('geo', area)
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) })
  if (response.status !== 200) throw Error('Eurostat non disponibile')
  return parseEurostat(dataset, await response.json(), Date.now())
}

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
