import { downloadSeries, series, validPoint } from './ecbSeries.ts'
import { datasets, download, type Dataset, type EurostatData, type Table } from './eurostatData.ts'
import type ecb from './ecb.json'
import type releases from './news.json'

export type Check = {
  label: string
  date: string
  via: 'Meridian' | 'Diretta' | 'Archivio' | 'BCE XML'
  reason?: string
}
type Result<T> = { data: T; checks: Check[] }
type MacroResponse = { series?: typeof ecb; news?: typeof releases }

// Only public observations are cached. Restore each source separately, never
// carrying its "verified" status across reloads or rolling back a newer build.
function cached<T>(
  key: string,
  base: T,
  valid: (value: T) => boolean,
  stamp: (value: T) => string,
  save = false,
) {
  const id = `meridian.public.v1.${key}`
  try {
    const raw = localStorage.getItem(id)
    if (raw) {
      const candidate: T = JSON.parse(raw)
      if (valid(candidate) && (stamp(candidate) > stamp(base) || (!save && stamp(candidate) === stamp(base))))
        return candidate
    }
  } catch {
    /* Unavailable or corrupt storage must not prevent a refresh. */
  }
  if (save) {
    try {
      localStorage.setItem(id, JSON.stringify(base))
    } catch {
      /* Storage is optional. */
    }
  }
  return base
}

function reason(error: unknown) {
  if (error instanceof Error && /^HTTP \d{3}$/.test(error.message)) return error.message
  if (error instanceof Error && error.name === 'TimeoutError') return 'tempo scaduto'
  return error instanceof TypeError ? 'rete non disponibile' : 'risposta non valida'
}

async function publicData<T>(path: string, scope?: 'rates' | 'indicators' | 'news') {
  const response = await fetch(path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(scope === 'indicators' ? 29000 : 10000),
    headers: scope ? { 'X-Meridian-Macro': scope } : undefined,
  })
  if (response.redirected) throw Error('HTTP 401')
  if (!response.ok) throw Error(`HTTP ${response.status}`)
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error()
  return (await response.json()) as T
}

// Only public, fixed series are eligible for a second path. Never forward a user's
// URL, headers, watchlist or positions to the statistics authorities.
async function recover<T>(
  key: string,
  label: string,
  existing: T,
  incoming: T | undefined,
  valid: (v: T) => boolean,
  stamp: (v: T) => string,
  issue: string,
  direct?: () => Promise<T>,
): Promise<{ value: T; check: Check }> {
  const current = stamp(existing)
  const usable = (v: T) => valid(v) && stamp(v) >= current
  if (incoming && usable(incoming)) {
    cached(key, incoming, valid, stamp, true)
    return {
      value: incoming,
      check: { label, date: stamp(incoming), via: 'Meridian' },
    }
  }
  let failure = issue || (incoming ? 'risposta precedente o non valida' : 'fonte incompleta')
  if (direct && !['HTTP 401', 'HTTP 403', 'HTTP 429'].includes(issue)) {
    try {
      const value = await direct()
      if (usable(value)) {
        cached(key, value, valid, stamp, true)
        return {
          value,
          check: { label, date: stamp(value), via: 'Diretta', reason: failure },
        }
      }
      failure += ' · dati precedenti o non validi'
    } catch (error) {
      failure += ` · recupero: ${reason(error)}`
    }
  }
  return {
    value: existing,
    check: { label, date: current, via: 'Archivio', reason: failure },
  }
}

type Series = (typeof ecb)[number]
function validSeries(item: Series, s: Series) {
  return (
    s?.unit === item.unit &&
    s.key === item.key &&
    s.name === item.name &&
    Array.isArray(s.points) &&
    s.points.length >= 2 &&
    s.points.length <= 60 &&
    s.points.every((p, j) => validPoint(p, s.unit) && (!j || p.date > s.points[j - 1].date))
  )
}

const seriesDate = (s: Series) => s.points.at(-1)!.date
export function savedSeries(base: typeof ecb) {
  return base.map((item) => cached(item.key, item, (s) => validSeries(item, s), seriesDate))
}

export async function loadSeries(
  previous: typeof ecb,
  progress?: (batch: Result<typeof ecb>) => void,
): Promise<Result<typeof ecb>> {
  const request = async (scope: 'rates' | 'indicators') => {
    try {
      return { received: await publicData<MacroResponse>('/api/macro', scope), issue: '' }
    } catch (error) {
      return { received: null, issue: reason(error) }
    }
  }
  const rates = request('rates')
  const indicators = request('indicators')
  const data = [...previous]
  const checks: Check[] = previous.map((item) => ({
    label: item.name,
    date: item.points.at(-1)!.date,
    via: 'Archivio',
    reason: 'verifica in corso…',
  }))
  await Promise.all(
    previous.map(async (item, i) => {
      const { received, issue } = await (item.key.startsWith('EXR/') ? rates : indicators)
      const incoming = Array.isArray(received?.series)
        ? received.series.find((s) => s?.key === item.key)
        : undefined
      const result = await recover<Series>(
        item.key,
        item.name,
        item,
        incoming,
        (s) => validSeries(item, s),
        seriesDate,
        issue,
        () => downloadSeries(series.find((meta) => meta[1] === item.key)!),
      )
      data[i] = result.value
      checks[i] = result.check
      if (
        result.check.via === 'Meridian' &&
        'channel' in result.value &&
        result.value.channel === 'eurofxref'
      )
        result.check.via = 'BCE XML'
      progress?.({ data: [...data], checks: [...checks] })
    }),
  )
  return { data, checks }
}

const press = {
  BCE: 'https://www.ecb.europa.eu/',
  Fed: 'https://www.federalreserve.gov/',
}
const byDate = (a: (typeof releases)[number], b: (typeof releases)[number]) => b.date.localeCompare(a.date)
const pressDate = (rows: typeof releases) => rows[0]?.date ?? ''
function validNews(name: string, origin: string, rows: typeof releases) {
  return (
    Array.isArray(rows) &&
    rows.length > 0 &&
    rows.length <= 12 &&
    rows.every(
      (n, i) =>
        n?.source === name &&
        typeof n.link === 'string' &&
        n.link.startsWith(origin) &&
        typeof n.title === 'string' &&
        !!n.title.trim() &&
        typeof n.date === 'string' &&
        Date.parse(n.date) <= Date.now() &&
        new Date(n.date).toISOString() === n.date &&
        (!i || n.date <= rows[i - 1].date),
    )
  )
}
export function savedNews(base: typeof releases) {
  return Object.entries(press)
    .flatMap(([name, origin]) =>
      cached(
        name,
        base.filter((n) => n.source === name),
        (rows) => validNews(name, origin, rows),
        pressDate,
      ),
    )
    .sort(byDate)
}
export async function loadNews(previous: typeof releases): Promise<Result<typeof releases>> {
  let issue = ''
  const received = await publicData<MacroResponse>('/api/macro', 'news').catch((error) => {
    issue = reason(error)
    return null
  })
  const results = await Promise.all(
    Object.entries(press).map(([name, origin]) => {
      const batch = Array.isArray(received?.news)
        ? received.news.filter((n) => n?.source === name && typeof n.date === 'string').sort(byDate)
        : []
      return recover(
        name,
        `Comunicati ${name}`,
        previous.filter((n) => n.source === name),
        batch.length ? batch : undefined,
        (rows) => validNews(name, origin, rows),
        pressDate,
        issue,
      )
    }),
  )
  return {
    data: results.flatMap((r) => r.value).sort(byDate),
    checks: results.map((r) => r.check),
  }
}

const labels: Record<Dataset, string> = {
  namq_10_gdp: 'PIL reale',
  une_rt_m: 'Disoccupazione',
  sts_inpr_m: 'Produzione industriale',
}
const tableDate = (t: Table | null) => (t ? new Date(t.updated).toISOString() : '')
function validTable(code: Dataset, t: Table | null) {
  return (
    !!t?.latest &&
    Number.isFinite(t.updated) &&
    t.updated > 0 &&
    Number.isFinite(t.retrieved) &&
    t.updated <= t.retrieved &&
    t.retrieved <= Date.now() + 60000 &&
    Object.values(t.latest).length > 0 &&
    Object.entries(t.latest).every(
      ([geo, p]) =>
        ['EA21', 'IT', 'DE', 'FR'].includes(geo) &&
        Number.isFinite(p?.value) &&
        (code === 'une_rt_m' ? p.value >= 0 && p.value <= 100 : p.value >= -100) &&
        typeof p.flag === 'string' &&
        /^[a-z ]{0,16}$/i.test(p.flag) &&
        typeof p.period === 'string' &&
        (code === 'namq_10_gdp' ? /^\d{4}-Q[1-4]$/ : /^\d{4}-(0[1-9]|1[0-2])$/).test(p.period),
    )
  )
}
export function savedEconomy(base: EurostatData) {
  const data = { ...base }
  for (const code of datasets) data[code] = cached(code, base[code], (t) => validTable(code, t), tableDate)
  return data
}
export async function loadEconomy(previous: EurostatData): Promise<Result<EurostatData>> {
  let issue = ''
  const incoming = await publicData<EurostatData>('/api/eurostat').catch((error) => {
    issue = reason(error)
    return null
  })
  const results = await Promise.all(
    datasets.map((code) =>
      recover<Table | null>(
        code,
        labels[code],
        previous[code],
        incoming?.[code],
        (t) => validTable(code, t),
        tableDate,
        issue,
        () => download(code),
      ),
    ),
  )
  const [gdp, jobs, output] = results
  return {
    data: {
      namq_10_gdp: gdp.value,
      une_rt_m: jobs.value,
      sts_inpr_m: output.value,
    },
    checks: results.map((r) => r.check),
  }
}
