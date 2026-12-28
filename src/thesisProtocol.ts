import { calendarDate, today } from './book.ts'
import type { Draft, Expectations, Profile, Reading, Statements } from './thesisEvidence.ts'

type Context = {
  P: { strategy: Profile; currency: 'EUR' | 'USD'; demo: boolean }
  V?: Expectations
  A?: Reading
  T?: Reading
  source?: { provider: Statements['source']; asOf: string; partial: boolean }
  D?: Draft
}

export const draftLimit = 1600
export const reviewTokenCap = 8192
export type Choices = { shareDraft: boolean; shareReports: boolean }

// The preview string is also the exact `input` to Responses. Never spread the position,
// a report, a model or the thesis into the request, even when the user opts in.
export function previewInput(
  profile: Context['P'],
  model: Expectations | null,
  reports: Statements | undefined,
  thesis: Draft,
  { shareDraft, shareReports }: Choices,
) {
  const ctx: Context = {
    P: { strategy: profile.strategy, currency: profile.currency, demo: profile.demo },
  }
  if (model) {
    const { date, priceDate, years, assumed, required, compressed, baseGap, prudentGap } = model
    ctx.V = { date, priceDate, years, assumed, required, compressed, baseGap, prudentGap }
  }
  if (shareReports && reports && !reports.conflict) {
    ctx.source = { provider: reports.source, asOf: reports.asOf, partial: !!reports.gaps.length }
    for (const key of ['A', 'T'] as const) {
      const row = key === 'A' ? reports.annual : reports.quarter
      if (!row) continue
      const { date, previous, salesYoY, operatingMargin, marginChangePP, incomeYoY, fcfToIncome, fcfMargin } =
        row
      ctx[key] = {
        date,
        previous,
        salesYoY,
        operatingMargin,
        marginChangePP,
        incomeYoY,
        fcfToIncome,
        fcfMargin,
      }
    }
  }
  if (shareDraft) ctx.D = { idea: thesis.idea, watch: thesis.watch, invalid: thesis.invalid }
  return JSON.stringify(ctx, null, 2)
}

function object(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x)
}
function exact(x: unknown, keys: string[]): x is Record<string, unknown> {
  return object(x) && Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k))
}
const bounded = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e7
const dated = (v: unknown, day: string) => calendarDate(v) && v <= day

function validReading(row: unknown, asOf: string, day: string, annual: boolean) {
  const ratios = ['salesYoY', 'operatingMargin', 'marginChangePP', 'incomeYoY', 'fcfToIncome', 'fcfMargin']
  if (
    !exact(row, ['date', 'previous', ...ratios]) ||
    !calendarDate(row.date) ||
    row.date > asOf ||
    Date.parse(day) - Date.parse(row.date) > (annual ? 550 : 210) * 86_400_000 ||
    !ratios.some((key) => bounded(row[key])) ||
    !ratios.every((key) => row[key] === null || bounded(row[key]))
  )
    return false
  if (row.previous === null)
    return row.salesYoY === null && row.marginChangePP === null && row.incomeYoY === null
  const end = new Date(row.date)
  end.setUTCFullYear(end.getUTCFullYear() - 1)
  return calendarDate(row.previous) && Math.abs(Date.parse(row.previous) - +end) <= 7 * 86_400_000
}

export function validateRequest(body: unknown, day = today()): Context | undefined {
  if (
    !exact(body, ['consent', 'shareDraft', 'shareReports', 'input']) ||
    body.consent !== true ||
    typeof body.shareDraft !== 'boolean' ||
    typeof body.shareReports !== 'boolean' ||
    typeof body.input !== 'string' ||
    body.input.length > 9000
  )
    return
  let ctx: unknown
  try {
    ctx = JSON.parse(body.input)
    // Duplicate keys and non-canonical escapes must not bypass the allowlist.
    if (JSON.stringify(ctx, null, 2) !== body.input) return
  } catch {
    return
  }
  if (!object(ctx) || Object.keys(ctx).some((k) => !['P', 'D', 'V', 'A', 'T', 'source'].includes(k))) return
  const { P, D, V, A, T, source } = ctx
  // The profile alone isn't specific enough to justify a paid review.
  if (D === undefined && V === undefined && A === undefined && T === undefined) return
  if (
    !exact(P, ['strategy', 'currency', 'demo']) ||
    typeof P.demo !== 'boolean' ||
    !['Growth', 'Tattica', 'Altro'].some((s) => s === P.strategy) ||
    (P.currency !== 'EUR' && P.currency !== 'USD')
  )
    return
  if (
    body.shareDraft !== (D !== undefined) ||
    body.shareReports !== (source !== undefined) ||
    body.shareReports !== (A !== undefined || T !== undefined)
  )
    return
  if (
    D !== undefined &&
    (!exact(D, ['idea', 'watch', 'invalid']) ||
      !Object.values(D).every((v) => typeof v === 'string' && v.length <= draftLimit) ||
      !Object.values(D).some((v) => typeof v === 'string' && v.trim()))
  )
    return
  if (V !== undefined) {
    const ratios = ['assumed', 'required', 'compressed', 'baseGap', 'prudentGap']
    if (
      !exact(V, ['date', 'priceDate', 'years', ...ratios]) ||
      !dated(V.date, day) ||
      !dated(V.priceDate, day) ||
      typeof V.years !== 'number' ||
      !Number.isInteger(V.years) ||
      V.years < 1 ||
      V.years > 20 ||
      !ratios.every((key) => bounded(V[key]))
    )
      return
  }
  if (
    source !== undefined &&
    (!exact(source, ['provider', 'asOf', 'partial']) ||
      (source.provider !== 'EODHD' && source.provider !== 'Eulerpool') ||
      typeof source.partial !== 'boolean' ||
      !calendarDate(source.asOf) ||
      source.asOf > day ||
      (A !== undefined && !validReading(A, source.asOf, day, true)) ||
      (T !== undefined && !validReading(T, source.asOf, day, false)))
  )
    return
  return ctx as Context
}

export const perspectives = {
  comparison: 'Revisione della tesi',
  growth: 'Crescita e qualità degli utili',
  valuation: 'Aspettative e valutazione',
  tactical: 'Catalizzatori e tempi',
  counter: 'Controtesi e rischi',
  next: 'Prossime verifiche',
} as const
export type Review = Record<keyof typeof perspectives, string> & Draft
const keys = [...Object.keys(perspectives), 'idea', 'watch', 'invalid']
export const reviewSchema = {
  type: 'object',
  properties: Object.fromEntries(keys.map((key) => [key, { type: 'string' }])),
  required: keys,
  additionalProperties: false,
}

export const operational =
  /\b(compra(?:re|te)?|acquista\w*|acquisto|vend(?:i|ere|ete|ita)|sovrappes\w*|sottopes\w*|investi|liquida\w*|ordine di borsa|stop.loss|take.profit|buy|sell|hold|short|long|target price|prezzo obiettivo|(?:riduci|aumenta|chiudi|apri|mantieni|ridurre|aumentare|chiudere|aprire|mantenere)\s+(?:la |il |una |un |l[’'])?(?:posizione|quota|peso|titolo|esposizione))\b/i

export function validReview(value: unknown, ctx: Context): value is Review {
  if (!exact(value, keys)) return false
  const referenced = new Set<string>()
  for (const [key, text] of Object.entries(value)) {
    if (
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 600 ||
      operational.test(text) ||
      /[\d<>]|https?:|www\./i.test(text)
    )
      return false
    const tags = text.match(/\[[PDVAT]\]/g) ?? []
    if (Object.hasOwn(perspectives, key) ? !tags.length : tags.length) return false
    if (/[[\]]/.test(text.replace(/\[[PDVAT]\]/g, ''))) return false
    for (const tag of tags) {
      if (!Object.hasOwn(ctx, tag[1])) return false
      referenced.add(tag[1])
    }
  }
  return Object.keys(ctx).every((key) => key === 'source' || referenced.has(key))
}
