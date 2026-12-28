import { calendarDate, stockKey, today, total, type Book, type Stock } from './book.ts'
import { validIsin } from './isin.ts'

// Non-overlapping buckets. No inference from listing, quote currency or headquarters.
export const regions = {
  italy: 'Italia',
  europe: 'Resto d’Europa',
  usa: 'Stati Uniti',
  canada: 'Canada',
  latam: 'America Latina e Caraibi',
  china: 'Cina',
  asia: 'Resto dell’Asia',
  africa: 'Africa',
  oceania: 'Oceania',
}
export const drivers = {
  ecb: 'Tassi BCE',
  fed: 'Tassi Fed',
  inflation: 'Inflazione area euro',
  growth: 'Crescita PIL area euro',
  usd: 'USD in EUR',
  oil: 'Petrolio Brent',
}
export const areas = Object.keys(regions) as (keyof typeof regions)[]
export const macro = Object.keys(drivers) as (keyof typeof drivers)[]
type Factors = Partial<Record<keyof typeof drivers, number>>
export type Profile = Pick<Stock, 'name' | 'currency' | 'isin'> & {
  source: string
  date: string
  shares: Partial<Record<keyof typeof regions, number>>
  betas: Factors
}
export type RiskHypotheses = { profiles: Record<string, Profile>; shocks: Factors }
export type RiskBook = Book & { riskHypotheses?: RiskHypotheses }

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype
const shape = (v: unknown, keys: string[]) => record(v) && Object.keys(v).every((k) => keys.includes(k))
const text = (v: unknown, max: number) => typeof v === 'string' && !!v.trim() && v.length <= max
const bounded = (v: unknown, keys: string[], min: number, max: number) =>
  record(v) && shape(v, keys) && Object.values(v).every((n) => typeof n === 'number' && n >= min && n <= max)

export function validProfile(id: string, profile: Profile, now: string) {
  return (
    /^[A-Z0-9.-]{1,16}:[A-Z0-9.-]{1,16}$/.test(id) &&
    shape(profile, ['name', 'currency', 'isin', 'source', 'date', 'shares', 'betas']) &&
    text(profile.name, 100) &&
    ['EUR', 'USD'].includes(profile.currency) &&
    (profile.isin === undefined || (typeof profile.isin === 'string' && validIsin(profile.isin))) &&
    text(profile.source, 240) &&
    calendarDate(profile.date) &&
    profile.date <= now &&
    bounded(profile.shares, areas, 0, 100) &&
    total(Object.values(profile.shares)) <= 100 &&
    bounded(profile.betas, macro, -20, 20) &&
    Object.keys(profile.shares).length + Object.keys(profile.betas).length > 0
  )
}

export function validRiskHypotheses(raw: unknown): raw is RiskHypotheses {
  const data = raw as RiskHypotheses
  if (
    !shape(data, ['profiles', 'shocks']) ||
    !record(data.profiles) ||
    !bounded(data.shocks, macro, -50, 50) ||
    macro.some((k) => k !== 'usd' && k !== 'oil' && Math.abs(data.shocks[k] ?? 0) > 5)
  )
    return false
  const entries = Object.entries(data.profiles)
  const now = today()
  return entries.length <= 500 && entries.every(([id, p]) => validProfile(id, p, now))
}

// A reused ticker must not silently inherit the old issuer's inputs.
export function matched(data: RiskHypotheses, stock: Stock) {
  const p = data.profiles[stockKey(stock)]
  return p && p.name === stock.name && p.currency === stock.currency && p.isin === stock.isin ? p : undefined
}

export function saveHypotheses(archive: RiskBook, riskHypotheses: RiskHypotheses): RiskBook {
  if (!validRiskHypotheses(riskHypotheses)) throw Error('Verifica fonti, date e valori delle ipotesi.')
  return { ...archive, riskHypotheses }
}

export function scenario(values: number[], inputs: (Profile | undefined)[], shocks: Factors) {
  const nav = total(values)
  const active = macro.filter((k) => shocks[k])
  function summarize(coefs: (number | undefined)[]) {
    const contributions = coefs.map((n, i) => (n === undefined ? null : values[i] * (n / 100)))
    const covered = total(values.map((v, i) => (contributions[i] === null ? 0 : v)))
    return {
      contributions,
      coverage: covered / nav,
      amount: covered ? total(contributions.map((n) => n ?? 0)) : null,
    }
  }
  const geography = areas.map((key) => ({ key, ...summarize(inputs.map((p) => p?.shares[key])) }))
  const mapped = total(geography.map((g) => g.amount ?? 0))
  const effects = macro.map((key) => ({
    key,
    ...summarize(
      inputs.map((p) => {
        const beta = p?.betas[key]
        return beta === undefined ? undefined : Math.max(-100, beta * (shocks[key] ?? 0))
      }),
    ),
  }))
  // Joint P&L includes only names with ALL active sensitivities. Individual
  // effects intentionally retain their own, potentially larger, universes.
  const joint = summarize(
    inputs.map((p) => {
      if (!p || !active.length || active.some((k) => p.betas[k] === undefined)) return undefined
      return Math.max(-100, total(active.map((k) => p.betas[k]! * shocks[k]!)))
    }),
  )
  return { nav, geography, mapped, effects, joint }
}
