import type { Identity } from '../cursor/identity.ts'
import {
  changes,
  developments,
  readingsFor,
  type Briefing,
  type Edition,
  type Monitor,
  type Slot,
} from '../src/intelligenceData.ts'
import { intradayQuote, marketDate, validCode, type Quote } from '../src/market.ts'
import type { Catalysts } from './catalysts.ts'
import { marketQuery } from './eod.ts'
import { minuteBatch, regularTime } from './minutes.ts'

export function personOwner(viewer: Identity) {
  if (!viewer.verified || viewer.kind !== 'person' || viewer.stage !== 'production') return null
  if (viewer.simulated) return viewer.sub
  if (viewer.appVisibility !== 'private' || !Number.isSafeInteger(viewer.userId) || viewer.userId < 1)
    return null
  return `user:${viewer.userId}`
}

export function runnerOwner(viewer: Identity) {
  if (
    !viewer.verified ||
    viewer.simulated ||
    viewer.appVisibility !== 'private' ||
    viewer.stage !== 'production' ||
    viewer.kind !== 'key' ||
    !viewer.ownerUserId ||
    !Number.isSafeInteger(viewer.ownerUserId) ||
    viewer.ownerUserId < 1
  )
    return null
  return `user:${viewer.ownerUserId}`
}

export const supported = (codes: unknown, max = 3): codes is string[] =>
  Array.isArray(codes) &&
  codes.length > 0 &&
  codes.length <= max &&
  codes.every(validCode) &&
  new Set(codes).size === codes.length

function validMinute(q: Quote, code: string, at: number) {
  return (
    q.code === code &&
    q.source === 'Cboe 1m' &&
    intradayQuote(q, at) &&
    q.timestamp + 60000 <= at &&
    regularTime(code, q.timestamp) &&
    regularTime(code, at)
  )
}

export async function check(codes: string[], token: string, signal: AbortSignal): Promise<Edition> {
  if (!supported(codes) || !token) throw Error()
  const [{ quotes }, feeds] = await Promise.all([
    minuteBatch(codes, token, signal),
    Promise.all(
      codes.map((code) =>
        (marketQuery({ action: 'catalysts', code }) as Promise<Catalysts>).catch(() => null),
      ),
    ),
  ])
  const at = Date.now()
  return {
    at,
    readings: codes.map((code, i) => ({
      code,
      news: feeds[i]?.news ?? null,
      earnings: feeds[i]?.earnings ?? null,
      quote: quotes.find((q) => validMinute(q, code, at)) ?? null,
    })),
  }
}

// Minute bars have no previous close. Compare only consecutive observations
// from this session, each fresh when captured. Never substitute delayed REST.
export function alerts(edition: Edition, prior?: Edition) {
  const keys: string[] = []
  for (const item of edition.readings) {
    const { code, quote, earnings } = item
    const day = marketDate(code, edition.at)
    const before = prior?.readings.find((p) => p.code === code)
    if (
      quote &&
      validMinute(quote, code, edition.at) &&
      prior &&
      before?.quote &&
      validMinute(before.quote, code, prior.at) &&
      marketDate(code, prior.at) === day
    ) {
      const { delta } = changes(item, before)
      if (delta !== null && Math.abs(delta) >= 3) keys.push(`${day}:${code}:${delta > 0 ? 'up' : 'down'}`)
    }
    for (const item of earnings?.items ?? []) {
      if (item.reportDate === day) keys.push(`${day}:${code}:${item.actual === null ? 'due' : 'out'}`)
    }
  }
  return [...new Set(keys)]
}

export type Checkpoints = Record<string, number>

const romeDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' })
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome',
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
})

export function briefingSlot(at: number): Slot | undefined {
  const parts = clock.formatToParts(at)
  if (parts.some((p) => p.type === 'weekday' && ['Sat', 'Sun'].includes(p.value))) return
  const hour = Number(parts.find((p) => p.type === 'hour')?.value)
  if (hour >= 7 && hour < 10) return 'morning'
  if (hour >= 17 && hour < 22) return 'evening'
}

function summarize(latest: Edition, prior?: Edition): Briefing | undefined {
  const signals = latest.readings.map((item) => {
    const previous = prior?.readings.find((p) => p.code === item.code)
    return {
      code: item.code,
      at: latest.at,
      priorAt: prior?.at,
      price: item.quote?.price ?? null,
      minute: item.quote?.timestamp,
      articles: item.news?.items.length ?? null,
      reports: item.earnings?.items.length ?? null,
      headline: item.news?.items[0]?.title,
      reportDate: item.earnings?.items[0]?.reportDate,
      change: changes(item, previous),
    }
  })
  if (!signals.some((s) => s.price !== null || s.articles || s.reports)) return
  return { at: latest.at, priorAt: prior?.at, signals }
}

export function advance(monitor: Monitor, previous: Checkpoints, latest: Edition, scheduled = false) {
  const notified = Object.fromEntries(
    Object.entries(previous).filter(([, at]) => latest.at - at < 7 * 86400000),
  )
  const group = latest.readings[0]?.code
  const prior = group ? readingsFor(monitor, group)?.latest : undefined
  const next: Monitor = { ...monitor, latest, prior }
  if (monitor.codes.length > 3 && monitor.latest?.readings.length) {
    next.archive = {
      ...monitor.archive,
      [monitor.latest.readings[0].code]: { latest: monitor.latest, prior: monitor.prior },
    }
    delete next.archive[group]
  }
  const keys = alerts(latest, prior)
  if (monitor.materialAlerts)
    for (const reading of latest.readings) {
      const code = reading.code
      const events = developments(
        reading,
        prior?.readings.find((p) => p.code === code),
        latest.at,
      )
      const prefix = `${marketDate(code, latest.at)}:${code}`
      if (events.headlines.length) keys.push(`${prefix}:news`)
      if (events.revisions.some((e) => e.delta !== null && Math.abs(e.delta) >= 5))
        keys.push(`${prefix}:estimate`)
    }
  const slot = scheduled && briefingSlot(latest.at)
  if (slot && (monitor.briefing === 'save' || monitor.briefing === 'notify')) {
    const day = romeDay.format(latest.at)
    const last = monitor.editions?.[slot]
    // The first nonempty check in each window becomes the immutable edition.
    if (!last || romeDay.format(last.at) !== day) {
      const edition = summarize(latest, prior)
      if (edition) {
        next.editions = { ...monitor.editions, [slot]: edition }
        if (monitor.briefing === 'notify') keys.push(`${day}:briefing:${slot}`)
      }
    } else if (monitor.codes.length > 3) {
      const additions =
        summarize(latest, prior)?.signals.filter((s) => !last.signals.some((old) => old.code === s.code)) ??
        []
      if (additions.length)
        next.editions = { ...monitor.editions, [slot]: { ...last, signals: [...last.signals, ...additions] } }
    }
  }
  let push = false
  for (const key of keys) {
    if (Object.hasOwn(notified, key)) continue
    push = true
    notified[key] = latest.at
  }
  return {
    push,
    notified,
    next,
  }
}
