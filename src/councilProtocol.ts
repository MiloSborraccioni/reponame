import { validCode } from './market.ts'
import { operational } from './thesisProtocol.ts'

export const agents = {
  franchise: 'Qualità e fossato',
  capital: 'Capitale e valutazione',
  challenge: 'Rischio e controtesi',
} as const
export type Agent = keyof typeof agents
export const specialists = Object.keys(agents) as Agent[]
export const panelSize = 5
export const councilLimit = 15
export const priorities = ['Urgente', 'Da approfondire', 'Monitoraggio'] as const
export const horizons = ['7', '30', '90'] as const
export const evidenceLabels = {
  facts: 'Impresa e mercato',
  exposure: 'Esposizione e stress',
  models: 'Modelli e controlli salvati',
  events: 'Calendario e notizie',
  thesis: 'Tesi precedente',
  macro: 'Contesto macro',
  rotation: 'Rotazioni',
}
type Source = keyof typeof evidenceLabels
export type Company = Record<Exclude<Source, 'macro' | 'rotation'> | 'code', string>
export type Mandate = {
  question: string
  macro: string
  rotation: string
  shareTheses: boolean
  companies: Company[]
}
export type Opinion = { source: Source; reading: string; risk: string; test: string }
export type Panel = Record<Agent, Record<string, Opinion>>
export type Decision = {
  source: Source
  priority: (typeof priorities)[number]
  advice: string
  dissent: string
  idea: string
  watch: string
  invalid: string
  horizon: (typeof horizons)[number]
}
export type Verdict = { summary: string; decisions: Record<string, Decision> }
export type Hearing = { mandate: Mandate; consent: true } & (
  { role: Agent } | { role: 'chair'; panel: Panel }
)

const exact = (v: unknown, keys: string[]): v is Record<string, unknown> =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k))
const text = (v: unknown, max: number, optional = false): v is string =>
  typeof v === 'string' && v.length <= max && (optional || !!v.trim())
const companyBounds = { facts: 3000, exposure: 900, models: 1800, events: 1400, thesis: 3000 }
function validMandate(m: unknown): m is Mandate {
  return (
    exact(m, ['question', 'shareTheses', 'macro', 'rotation', 'companies']) &&
    typeof m.shareTheses === 'boolean' &&
    text(m.question, 400) &&
    text(m.macro, 1400, true) &&
    text(m.rotation, 5200, true) &&
    Array.isArray(m.companies) &&
    m.companies.length >= 1 &&
    m.companies.length <= panelSize &&
    m.companies.every(
      (c) =>
        exact(c, ['code', ...Object.keys(companyBounds)]) &&
        validCode(c.code) &&
        Object.entries(companyBounds).every(([k, limit]) =>
          text(c[k], limit, k !== 'facts' && k !== 'exposure'),
        ) &&
        (m.shareTheses || c.thesis === ''),
    ) &&
    new Set(m.companies.map((c) => c.code)).size === m.companies.length
  )
}

export function availableSources(m: Mandate, c: Company) {
  return (Object.keys(evidenceLabels) as Source[]).filter((k) =>
    (k === 'macro' || k === 'rotation' ? m[k] : c[k]).trim(),
  )
}
const opinionFields = ['reading', 'risk', 'test']
const decisionFields = ['advice', 'dissent', 'idea', 'watch', 'invalid']
// Generated text must never introduce an executable threshold in the saved thesis.
const prose = (v: unknown) => text(v, 650) && !operational.test(v) && !/https?:|www\.|[<>]|\[Test\]/i.test(v)
function validCards(data: unknown, m: Mandate, final: boolean) {
  if (
    !exact(
      data,
      m.companies.map((c) => c.code),
    )
  )
    return false
  return m.companies.every((c) => {
    const card = data[c.code]
    const fields = final ? decisionFields : opinionFields
    return (
      exact(card, ['source', ...fields, ...(final ? ['priority', 'horizon'] : [])]) &&
      availableSources(m, c).some((k) => k === card.source) &&
      fields.every((k) => prose(card[k])) &&
      (!final || (priorities.some((p) => p === card.priority) && horizons.some((h) => h === card.horizon)))
    )
  })
}
export function validHearing(data: unknown): data is Hearing {
  if (!data || typeof data !== 'object') return false
  const { role, mandate, consent } = data as Hearing
  if (!validMandate(mandate) || consent !== true) return false
  if (role !== 'chair') return specialists.includes(role) && exact(data, ['mandate', 'role', 'consent'])
  if (!exact(data, ['mandate', 'role', 'consent', 'panel'])) return false
  const panel = data.panel
  return exact(panel, specialists) && specialists.every((k) => validCards(panel[k], mandate, false))
}
export function validAnswer(v: unknown, h: Hearing) {
  return h.role === 'chair'
    ? exact(v, ['summary', 'decisions']) && prose(v.summary) && validCards(v.decisions, h.mandate, true)
    : validCards(v, h.mandate, false)
}

export function councilSchema({ role, mandate }: Hearing) {
  const object = (properties: Record<string, unknown>) => ({
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  })
  const string = { type: 'string' }
  const final = role === 'chair'
  const fields = Object.fromEntries((final ? decisionFields : opinionFields).map((k) => [k, string]))
  const cards = object(
    Object.fromEntries(
      mandate.companies.map((c) => [
        c.code,
        object({
          source: { ...string, enum: availableSources(mandate, c) },
          ...fields,
          ...(final && { priority: { ...string, enum: priorities }, horizon: { ...string, enum: horizons } }),
        }),
      ]),
    ),
  )
  return final ? object({ summary: string, decisions: cards }) : cards
}
