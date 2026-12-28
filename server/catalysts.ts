type Loader = (
  path: string,
  params: Record<string, string>,
  ttl: number,
  parse: (data: unknown) => unknown,
) => Promise<unknown>

type Headline = {
  title: string
  link: string
  source: string
  date: string
  polarity: number | null
}
type Earnings = {
  reportDate: string
  periodEnd: string | null
  session: 'BeforeMarket' | 'AfterMarket' | null
  currency: string | null
  estimate: number | null
  actual: number | null
  surprisePct: number | null
  upcoming: boolean
}
// null means the feed failed, as distinct from a successful empty search.
type Feed<T> = { fetchedAt: number; expiresAt: number; items: T[] }
export type Catalysts = { code: string; news: Feed<Headline> | null; earnings: Feed<Earnings> | null }

const row = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const number = (value: unknown) => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
function validDay(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    isoDay(Date.parse(value)) === value
  )
}

function article(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\/[^\s\\]+$/i.test(value)) return null
  const url = URL.parse(value)
  if (
    !url ||
    url.username ||
    url.password ||
    url.port ||
    !/^[\w.-]+\.[a-z]{2,}$/.test(url.hostname) ||
    /\.(localhost|local|internal|lan)$/.test(url.hostname)
  )
    return null
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) {
    if (/token|api[_-]?key|password|signature/i.test(key)) return null
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key)
  }
  return { link: url.href, source: url.hostname.replace(/^www\./, '') }
}

// https://eodhd.com/financial-apis/stock-market-financial-news-api
function headlines(data: unknown, code: string, from: string, now: number) {
  if (!Array.isArray(data)) throw Error()
  const items: Headline[] = []
  const seen = new Set<string>()
  for (const raw of data) {
    const { date, title, link, symbols, sentiment } = row(raw)
    if (!Array.isArray(symbols) || !symbols.includes(code) || typeof title !== 'string' || !title.trim())
      continue
    if (
      typeof date !== 'string' ||
      !validDay(date.slice(0, 10)) ||
      !/T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(date.slice(10))
    )
      continue
    const published = Date.parse(date)
    if (!(published >= Date.parse(from) && published <= now)) continue
    const target = article(link)
    if (!target || seen.has(target.link)) continue
    seen.add(target.link)
    const polarity = number(row(sentiment).polarity)
    items.push({
      ...target,
      title: title.trim().slice(0, 280),
      date: new Date(published).toISOString(),
      polarity: polarity !== null && Math.abs(polarity) <= 1 ? polarity : null,
    })
  }
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
}

// https://eodhd.com/financial-apis/calendar-upcoming-earnings-ipos-and-splits
function calendar(data: unknown, code: string, from: string, to: string, today: string) {
  const { earnings } = row(data)
  if (!Array.isArray(earnings)) throw Error()
  const items: Earnings[] = []
  for (const raw of earnings) {
    const r = row(raw)
    const { report_date: reportDate, date, before_after_market: session, currency } = r
    if (r.code !== code || !validDay(reportDate) || reportDate < from || reportDate > to) continue
    const periodEnd = validDay(date) ? date : null
    if (items.some((e) => e.reportDate === reportDate && e.periodEnd === periodEnd)) continue
    const estimate = number(r.estimate)
    const actual = reportDate > today ? null : number(r.actual)
    items.push({
      reportDate,
      periodEnd,
      session: session === 'BeforeMarket' || session === 'AfterMarket' ? session : null,
      currency: typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) ? currency : null,
      estimate,
      actual,
      // percent is already in percent; difference can be a placeholder 0 without consensus.
      surprisePct: actual !== null && estimate !== null && estimate !== 0 ? number(r.percent) : null,
      upcoming: reportDate >= today && actual === null,
    })
  }
  items.sort((a, b) => a.reportDate.localeCompare(b.reportDate))
  return [
    ...items.filter((e) => e.upcoming).slice(0, 2),
    ...items
      .filter((e) => !e.upcoming)
      .reverse()
      .slice(0, 4),
  ]
}

export async function catalysts(
  code: string,
  load: Loader,
  onError?: (key: 'news' | 'earnings', e: unknown) => void,
): Promise<Catalysts> {
  const now = Date.now()
  const today = new Date(now).toLocaleDateString('sv-SE', {
    timeZone: code.endsWith('.US') ? 'America/New_York' : 'Europe/Rome',
  })
  const newsFrom = isoDay(now - 29 * 86400000)
  const from = isoDay(Date.parse(today) - 365 * 86400000)
  const to = isoDay(Date.parse(today) + 180 * 86400000)
  async function feed<T>(path: string, params: Record<string, string>, parse: (data: unknown) => T[]) {
    const ttl = 900000
    try {
      // Keep the original timestamp on cache hits, and only cache the projected fields.
      return (await load(path, params, ttl, (data) => ({
        fetchedAt: now,
        expiresAt: now + ttl,
        items: parse(data),
      }))) as Feed<T>
    } catch (e) {
      onError?.(path === 'news' ? 'news' : 'earnings', e)
      return null
    }
  }
  const [news, earnings] = await Promise.all([
    feed('news', { s: code, from: newsFrom, to: isoDay(now), limit: '12' }, (data) =>
      headlines(data, code, newsFrom, now),
    ),
    feed('calendar/earnings', { symbols: code, from, to }, (data) => calendar(data, code, from, to, today)),
  ])
  if (!news && !earnings) throw Error('Dati EODHD non disponibili.')
  return { code, news, earnings }
}
