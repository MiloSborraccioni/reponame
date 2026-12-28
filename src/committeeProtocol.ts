import { operational, validateRequest, type Choices } from './thesisProtocol.ts'

export const mandates = {
  research: ['Ricerca', 'Ricostruisci la tesi verificabile, la gerarchia delle fonti e la lacuna decisiva.'],
  growth: ['Growth', 'Confronta crescita organica, margini e diluizione con la crescita EPS richiesta.'],
  forensic: [
    'Forense',
    'Cerca anomalie tra utile, cassa e ricavi. Distingui rettifiche dello stesso periodo, variazioni fra periodi e soglie violate. Non trattare dati parziali come prova di deterioramento.',
  ],
  valuation: [
    'Valutazione',
    'Isola aspettative implicite e fragilità al multiplo nello scenario prudente. Confronta EPS e DCF FCFE se forniti, evidenzia dipendenza dal terminale e dissensi fra modelli. Non inventare flussi o tassi.',
  ],
  macro: ['Macro', 'Distingui rischio operativo, conversione valutaria e impatto dello sconto.'],
  risk: ['Rischio', 'Valuta concentrazione, sovrapposizioni, stress e condizioni di perdita permanente.'],
  tactical: [
    'Tattica',
    'Verifica catalizzatore, finestra e rischio di ritardo; non presumere eventi o eseguiti.',
  ],
  contrarian: ['Contrarian', 'Costruisci la più forte controtesi e il test che potrebbe smentirla.'],
  cio: [
    'CIO',
    'Pondera le otto analisi per solidità e data delle fonti, non a maggioranza. Ordina le verifiche per impatto. Separa volatilità, possibili rotture della tesi e dati insufficienti. Indica quale evidenza cambierebbe il giudizio.',
  ],
  synthesis: [
    'Comitato',
    'Riesamina criticamente il CIO alla luce degli otto pareri. Sintetizza convergenze, dissensi e condizioni di indebolimento o invalidazione.',
  ],
} as const
export type Role = keyof typeof mandates
export const order = Object.keys(mandates) as Role[]
export const tokenCap = 4096

// Forward counts only, never the provider's full usage metadata. Reasoning is already in output.
export function tokenUsage(raw: unknown) {
  if (!raw || typeof raw !== 'object') return
  const { total_tokens, input_tokens, output_tokens } = raw as Record<string, unknown>
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
  if (count(input_tokens) && count(output_tokens)) {
    const sum = input_tokens + output_tokens
    if (count(sum) && (total_tokens === undefined || total_tokens === sum))
      return { total_tokens: sum, input_tokens, output_tokens }
  } else if (count(total_tokens)) return { total_tokens }
}

export type Packet =
  { scope: 'analyst'; question: string; context: string } | ({ scope: 'thesis'; input: string } & Choices)

// Display the original evidence beside the interpretation, never values copied by the model.
export function sources(packet: Packet): Record<string, string> {
  if (packet.scope === 'thesis') {
    if (Object.keys(packet).length !== 4) return {}
    const { scope, ...options } = packet
    const ctx = validateRequest({ ...options, consent: true })
    if (!ctx || (ctx.P.demo && ctx.source)) return {}
    return Object.fromEntries(
      Object.entries(ctx)
        .filter(([id]) => id !== 'source')
        .map(([id, row]) => [id, JSON.stringify(id === 'A' || id === 'T' ? { ...ctx.source, ...row } : row)]),
    )
  }
  if (
    packet.scope !== 'analyst' ||
    Object.keys(packet).length !== 3 ||
    typeof packet.question !== 'string' ||
    !packet.question.trim() ||
    packet.question.length > 1000 ||
    typeof packet.context !== 'string' ||
    packet.context.length > 12000
  )
    return {}
  const rows: Record<string, string> = {}
  let key = ''
  for (const line of packet.context.split('\n')) {
    const id = /^\[(P|C|G|V|R|FX|D|T|[MN]\d{1,2})\] /.exec(line)?.[1]
    if (id) {
      if (Object.hasOwn(rows, id)) return {}
      key = id
      rows[key] = line.slice(id.length + 3)
    } else if (key) rows[key] += '\n' + line
  }
  return rows.P?.trim() ? rows : {}
}

export const positions = ['Favorevole', 'Critica', 'Incerta'] as const
export type Opinion = {
  position: (typeof positions)[number]
  source: string
  finding: string
  objection: string
  test: string
}
export type Opinions = Partial<Record<Role, Opinion>>
export function opinionSchema(ids: string[]) {
  const properties = {
    position: { type: 'string', enum: positions },
    source: { type: 'string', enum: ids },
    finding: { type: 'string' },
    objection: { type: 'string' },
    test: { type: 'string' },
  }
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  }
}

export function validOpinion(value: unknown, ids: string[]): value is Opinion {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 5) return false
  const o = value as Opinion
  return (
    positions.includes(o.position) &&
    ids.includes(o.source) &&
    [o.finding, o.objection, o.test].every(
      (v) =>
        typeof v === 'string' &&
        !!v.trim() &&
        v.length <= 320 &&
        !operational.test(v) &&
        !/[\d<>[\]]|https?:|www\./i.test(v),
    )
  )
}

// Specialists never see one another's reasoning. The last two passes require a complete panel.
export function dependencies(role: Role) {
  return order.slice(0, role === 'cio' ? 8 : role === 'synthesis' ? 9 : 0)
}
export type Round = {
  consent: true
  packet: Packet
  role: Role
  opinions: Opinions
}
export function checkRound(data: unknown, endpoint: Packet['scope']) {
  if (!data || typeof data !== 'object' || Object.keys(data).length !== 4) return
  const { consent, packet, role, opinions } = data as Round
  if (
    consent !== true ||
    packet?.scope !== endpoint ||
    !order.includes(role) ||
    !opinions ||
    typeof opinions !== 'object' ||
    Array.isArray(opinions)
  )
    return
  const ids = Object.keys(sources(packet))
  const required = dependencies(role)
  if (
    !ids.length ||
    required.length !== Object.keys(opinions).length ||
    !required.every((r) => validOpinion(opinions[r], ids))
  )
    return
  return { role, packet, opinions, ids }
}
