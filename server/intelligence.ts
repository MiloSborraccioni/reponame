import type { Identity } from '../cursor/identity.ts'
import { changes, type Edition, type Monitor } from '../src/intelligenceData.ts'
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

export const supported = (codes: unknown): codes is string[] =>
  Array.isArray(codes) &&
  codes.length > 0 &&
  codes.length <= 3 &&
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

export function advance(monitor: Monitor, previous: Checkpoints, latest: Edition) {
  const notified = Object.fromEntries(
    Object.entries(previous).filter(([, at]) => latest.at - at < 7 * 86400000),
  )
  let push = false
  for (const key of alerts(latest, monitor.latest)) {
    if (Object.hasOwn(notified, key)) continue
    push = true
    notified[key] = latest.at
  }
  return {
    push,
    notified,
    next: { codes: monitor.codes, latest, prior: monitor.latest },
  }
}
