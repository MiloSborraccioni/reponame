import type { Identity } from '../cursor/identity.ts'
import { alerts, type Edition, type Monitor, type Reading } from '../src/intelligenceData.ts'
import { quoteDate, validCode, type Quote } from '../src/market.ts'
import type { Catalysts } from './catalysts.ts'
import { marketQuery } from './eod.ts'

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

export async function check(codes: string[]): Promise<Edition> {
  if (!supported(codes)) throw Error()
  const readings = await Promise.all(
    codes.map(async (code): Promise<Reading> => {
      // No other providers or synthetic/closing prices; both feeds fail independently.
      const [quote, events] = await Promise.all([
        (marketQuery({ action: 'probeEod', code }) as Promise<Quote | null>).catch(() => null),
        (marketQuery({ action: 'catalysts', code }) as Promise<Catalysts>).catch(() => null),
      ])
      return {
        code,
        news: events?.news ?? null,
        earnings: events?.earnings ?? null,
        quote: quote && quoteDate(quote, Date.now()) ? quote : null,
      }
    }),
  )
  return { at: Date.now(), readings }
}

export type Checkpoints = Record<string, number>

export function advance(monitor: Monitor, previous: Checkpoints, latest: Edition) {
  const notified = Object.fromEntries(
    Object.entries(previous).filter(([, at]) => latest.at - at < 7 * 86400000),
  )
  let push = false
  for (const key of alerts(latest)) {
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
