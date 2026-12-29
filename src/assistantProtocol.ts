import type { Thesis } from './book.ts'

export const tasks = {
  complete: 'Analisi completa',
  session: 'Seduta',
  accounts: 'Bilanci',
  theses: 'Tesi',
  risk: 'Rischio',
}
export type Task = keyof typeof tasks
export type Draft = Pick<Thesis, 'idea' | 'watch' | 'invalid'>
export type Reading = { summary: string; next: string; drafts: Record<string, Draft> }
export const groupSize = 15
export const needsDraft = (task: Evidence['task']) => task === 'complete' || task === 'theses'
export const needsFacts = (task: Task) => needsDraft(task) || task === 'accounts'
export const needsRisk = (task: Task) => task === 'complete' || task === 'risk'
export const needsSession = (task: Task) => task === 'complete' || task === 'session'

export type Evidence = {
  task: Task | 'followup'
  scope: string
  risk: string
  positions: { weight: number; accounts: string; session: string }[]
}

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  )
}
const text = (v: unknown, max: number) => typeof v === 'string' && v.length <= max && !!v.trim()

export function validEvidence(v: unknown): v is Evidence {
  return (
    fields(v, ['task', 'scope', 'risk', 'positions']) &&
    typeof v.task === 'string' &&
    (v.task === 'followup' || Object.hasOwn(tasks, v.task)) &&
    text(v.scope, 300) &&
    typeof v.risk === 'string' &&
    v.risk.length <= 1100 &&
    Array.isArray(v.positions) &&
    v.positions.length > 0 &&
    v.positions.length <= groupSize &&
    v.positions.every(
      (p) =>
        fields(p, ['weight', 'accounts', 'session']) &&
        typeof p.weight === 'number' &&
        Number.isFinite(p.weight) &&
        p.weight >= 0 &&
        p.weight <= 100 &&
        typeof p.accounts === 'string' &&
        p.accounts.length <= 500 &&
        typeof p.session === 'string' &&
        p.session.length <= 180,
    )
  )
}

// Use ordinal identifiers fixed by the client. Never ask the model to
// choose the position to edit or to return executable actions.
// Do not use P5: it is also a percentile in the simulation.
export const positionRef = (i: number) => `T${i + 1}`
export function labels(data: Evidence) {
  return data.positions.map((_, i) => positionRef(i))
}
export function readingSchema(data: Evidence) {
  const string = { type: 'string' }
  function record(properties: Record<string, unknown>) {
    return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties }
  }
  const draft = record({ idea: string, watch: string, invalid: string })
  const ids = needsDraft(data.task) ? labels(data) : []
  return record({
    summary: string,
    next: string,
    drafts: record(Object.fromEntries(ids.map((id) => [id, draft]))),
  })
}

export function parseReading(answer: string, data: Evidence): Reading {
  const v: unknown = JSON.parse(answer)
  const ids = needsDraft(data.task) ? labels(data) : []
  if (
    fields(v, ['summary', 'next', 'drafts']) &&
    text(v.summary, 2400) &&
    text(v.next, 1000) &&
    fields(v.drafts, ids) &&
    Object.values(v.drafts).every(
      (d) => fields(d, ['idea', 'watch', 'invalid']) && Object.values(d).every((s) => text(s, 1000)),
    )
  )
    return v as Reading
  throw Error('Sintesi incompleta. Restano disponibili i risultati locali.')
}
