const countries = {
  EA: 'Euro Area',
  IT: 'Italy',
  EU: 'European Union',
  US: 'United States',
  DE: 'Germany',
  FR: 'France',
  ES: 'Spain',
  GB: 'United Kingdom',
  CH: 'Switzerland',
  JP: 'Japan',
  CN: 'China',
}
export type CalendarCountry = keyof typeof countries
export const calendarConfigured = () => !!process.env.TRADING_ECONOMICS_API_KEY?.trim()
export const isCalendarCountry = (value: unknown): value is CalendarCountry =>
  typeof value === 'string' && Object.hasOwn(countries, value)

export class CalendarError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

const rome = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' })
const text = (value: unknown, limit = 180) =>
  typeof value === 'string' && value.length <= limit ? value.trim() || null : null

// TE returns UTC, usually without a trailing Z. Reject overflows such as 30 February.
function utc(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z?$/.test(value))
    return null
  const timestamp = Date.parse(value.endsWith('Z') ? value : value + 'Z')
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().startsWith(value.slice(0, 19))
    ? timestamp
    : null
}

// Preserve TE's scale. Never subtract a range, an ambiguous separator or unlike units.
function difference(actual: string | null, consensus: string | null) {
  const number = /^([+-]?\d{1,12}(?:\.\d{1,8})?)(%|K|M|B|T)?$/
  const a = actual?.match(number)
  const b = consensus?.match(number)
  if (!a || !b || a[2] !== b[2]) return null
  const value = Number((Number(a[1]) - Number(b[1])).toFixed(8))
  return { value, unit: a[2] === '%' ? 'pp' : (a[2] ?? '') }
}

function event(row: Record<string, unknown>, country: CalendarCountry) {
  const id = text(row.CalendarId ?? row.CalendarID, 24)
  const time = utc(row.Date)
  const name = text(row.Event) ?? text(row.OEvent)
  if (!id || !/^\d+$/.test(id) || time === null || !name) return null
  if (text(row.OCountry ?? row.Country)?.toLowerCase() !== countries[country].toLowerCase()) return null
  const actual = text(row.Actual, 48)
  const consensus = text(row.Forecast, 48)
  return {
    id,
    name,
    time,
    day: rome.format(time),
    estimated:
      row.DateSpan === '0' || row.DateSpan === 0
        ? false
        : row.DateSpan === '1' || row.DateSpan === 1
          ? true
          : null,
    importance: row.Importance === 1 || row.Importance === 2 || row.Importance === 3 ? row.Importance : null,
    reference: text(row.Reference, 48),
    source: text(row.Source),
    updated: utc(row.LastUpdate),
    actual,
    consensus,
    surprise: difference(actual, consensus),
    projection: text(row.TEForecast, 48),
    previous: text(row.Previous, 48),
    // https://docs.tradingeconomics.com/economic_calendar/schema/
    // Revised is the ORIGINAL previous value, Previous the corrected one.
    original: text(row.Revised, 48),
  }
}

const rowLimit = 1000
export async function calendar(country: CalendarCountry) {
  const key = process.env.TRADING_ECONOMICS_API_KEY?.trim()
  if (!key) throw new CalendarError('Trading Economics non configurato nella versione privata.', 503)
  // Date-only arithmetic: cover midnight in Rome even across DST, then filter the UTC padding.
  const today = Date.parse(rome.format(Date.now()) + 'T00:00:00Z')
  const day = (n: number) => new Date(today + n * 86400000).toISOString().slice(0, 10)
  const from = day(-1)
  const to = day(6)
  const area = encodeURIComponent(countries[country].toLowerCase())
  const url = new URL(`https://api.tradingeconomics.com/calendar/country/${area}/${day(-2)}/${to}`)
  url.search = 'f=json&lang=it'
  const response = await fetch(url, {
    method: 'GET',
    headers: { Authorization: key, Accept: 'application/json' },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  if (response.status === 401)
    throw new CalendarError(
      'Accesso negato. Verifica la chiave e la licenza del calendario Trading Economics.',
      503,
    )
  if (response.status === 403)
    throw new CalendarError('Accesso Trading Economics bloccato o quota del piano esaurita.', 503)
  if (response.status === 409 || response.status === 429)
    throw new CalendarError('Limite di richieste Trading Economics raggiunto. Riprova più tardi.', 429)
  if (!response.ok) throw new Error()
  const rows: unknown = await response.json()
  if (!Array.isArray(rows) || rows.length > rowLimit) throw new Error()
  const events = new Map<string, NonNullable<ReturnType<typeof event>>>()
  let discarded = 0
  for (const row of rows) {
    const item = row && typeof row === 'object' ? event(row, country) : null
    if (!item) {
      discarded++
      continue
    }
    if (item.day < from || item.day > to) continue
    const existing = events.get(item.id)
    if (existing) {
      discarded++
      if ((existing.updated ?? 0) >= (item.updated ?? 0)) continue
    }
    events.set(item.id, item)
  }
  if (rows.length && discarded === rows.length) throw new Error()
  return {
    country,
    from,
    to,
    retrieved: Date.now(),
    discarded,
    atLimit: rows.length === rowLimit,
    events: [...events.values()].sort((a, b) => a.time - b.time),
  }
}
