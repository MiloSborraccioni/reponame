import { validCode } from './market.ts'

// The issuer is intentionally visible in this mode, unlike the anonymous
// portfolio briefing. There is no field for a holding, value or private note.
export type CompanyEvidence = { code: string; facts: string }
export type Research =
  | { kind: 'companies'; companies: CompanyEvidence[]; rotation?: string }
  | { kind: 'rotation'; evidence: string }
export const batchSize = 5
export const lenses = {
  case: 'Tesi e opportunità',
  advantage: 'Vantaggio competitivo',
  moat: 'Fossato economico',
  valuation: 'Prezzo e aspettative',
  risk: 'Rischio e controtesi',
  catalyst: 'Catalizzatore da verificare',
  invalidate: 'Cosa smentirebbe la tesi',
}
export type CompanyView = Record<keyof typeof lenses, string>
export type ResearchView = { summary: string; companies: Record<string, CompanyView> }

function exact(v: unknown, keys: string[]): v is Record<string, unknown> {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((k) => Object.hasOwn(v, k))
  )
}
const text = (v: unknown, n: number) => typeof v === 'string' && !!v.trim() && v.length <= n

export function validResearch(v: unknown): v is Research {
  if (exact(v, ['kind', 'evidence']) && v.kind === 'rotation') return text(v.evidence, 5200)
  return (
    (exact(v, ['kind', 'companies']) ||
      (exact(v, ['kind', 'companies', 'rotation']) && text(v.rotation, 5200))) &&
    v.kind === 'companies' &&
    Array.isArray(v.companies) &&
    v.companies.length > 0 &&
    v.companies.length <= batchSize &&
    v.companies.every((c) => exact(c, ['code', 'facts']) && validCode(c.code) && text(c.facts, 3000)) &&
    new Set(v.companies.map((c) => c.code)).size === v.companies.length
  )
}

// The response must include exactly one reading for each supplied code.
const keys = (r: Research) => (r.kind === 'companies' ? r.companies.map((c) => c.code) : [])
export function researchSchema(r: Research) {
  const object = (properties: Record<string, unknown>) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  })
  const string = { type: 'string' }
  const card = object(Object.fromEntries(Object.keys(lenses).map((k) => [k, string])))
  return object({
    summary: string,
    companies: object(Object.fromEntries(keys(r).map((code) => [code, card]))),
  })
}

export function parseResearch(answer: string, r: Research): ResearchView {
  const v: unknown = JSON.parse(answer)
  if (
    exact(v, ['summary', 'companies']) &&
    text(v.summary, 2400) &&
    exact(v.companies, keys(r)) &&
    Object.values(v.companies).every(
      (card) => exact(card, Object.keys(lenses)) && Object.values(card).every((value) => text(value, 850)),
    )
  )
    return v as ResearchView
  throw Error('Lettura incompleta. I dati verificati restano visibili.')
}

export function researchMode(question: string) {
  if (
    /\b(rotazion[ei]|settorial[ei]|settori|geografic(?:he|[iao])|europa\s+(?:vs|o|contro)\s+(?:usa|america))\b/i.test(
      question,
    )
  )
    return 'rotation'
  if (
    /\b(fossat[oi]|moats?|vantagg(?:io|i)|competitiv[oaie]|opportunit[aà]|catalizzator[ei]|controtesi|qualit[aà] dell.azienda|analizza (?:i titoli|le aziende|le societ[aà]))(?!\p{L})/iu.test(
      question,
    )
  )
    return 'companies'
}
