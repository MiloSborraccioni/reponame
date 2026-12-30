import { askOnline } from './askOnline.ts'
import { assistedFacts, type AssistedFact } from './assistedFacts.ts'
import { assistedRisk, type AssistedRisk } from './assistedRisk.ts'
import {
  groupSize,
  needsDraft,
  needsFacts,
  needsRisk,
  needsSession,
  parseReading,
  positionRef,
  validEvidence,
  type Task,
  type Evidence,
  type Reading,
  type Draft,
} from './assistantProtocol.ts'
import { today, type Book, type Position, type Thesis } from './book.ts'
import { paceAnalysis } from './marketData.ts'
import { localDestination, matchHoldings } from './navigationIntent.ts'
import type { Session } from './sessionDesk'

export const prompts: Record<Task, string> = {
  complete: 'Cosa conta di più nel portafoglio? Incrocia seduta, bilanci e rischio e prepara le tesi.',
  session: 'Quali movimenti di seduta meritano attenzione?',
  accounts: 'Che cosa emerge dagli ultimi bilanci? Confronta crescita, margini e cassa.',
  theses: 'Scrivi una tesi verificabile per ciascuna posizione.',
  risk: 'Quanto rischio corro? Spiegami stress, VaR e Monte Carlo.',
}
export function taskFor(input: string): Task {
  const dest = localDestination(input)
  const risk =
    /\b(rischi[oi]?|stress|simul\w*|var|monte\s*carlo|volatilita|shock)\b/i.test(input.replace(/à/g, 'a')) ||
    dest === 'rischio'
  const theses = /\b(tesi|ipotesi)\b/i.test(input)
  const accounts =
    dest === 'bilanci' || dest === 'fondamentali' || /\b(ebitda|debito|utili|bilanc(?:i|io))\b/i.test(input)
  const session =
    dest === 'seduta' || dest === 'quotazioni' || /\b(seduta|rialz[oi]|ribass[oi])\b/i.test(input)
  if (
    (risk && (accounts || theses || session)) ||
    (session && (accounts || theses)) ||
    /\b(complet[ao]|briefing)\b/i.test(input)
  )
    return 'complete'
  return risk ? 'risk' : theses ? 'theses' : accounts ? 'accounts' : session ? 'session' : 'complete'
}

export type AnalysisInput = {
  book: Book
  rows: Position[]
  feeds: { market: boolean; eulerpool: boolean }
  session: Pick<Session, 'canLoad' | 'busy' | 'load' | 'moves' | 'gaps' | 'change' | 'date'>
}
export type Brief = {
  book: Book
  task: Task
  rows: Position[]
  question: string
  at: number
  scope: string
  facts?: AssistedFact[]
  risk?: AssistedRisk
  moves?: string[]
  total?: string
  issues: string[]
  reading?: Reading
}
const time = (ms: number) =>
  new Date(ms).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }) +
  ' Roma'
export function evidenceFor(b: Brief): Evidence {
  return {
    task: b.task,
    scope: [b.scope, b.total, ...b.issues].filter(Boolean).join(' ').slice(0, 300),
    risk: b.risk
      ? [
          b.risk.sources.join(' + '),
          b.risk.summary,
          b.risk.simulation && `Simulazione limitata a ${b.risk.covered.map(positionRef).join(', ')}.`,
        ]
          .filter(Boolean)
          .join(' ')
      : '',
    positions: b.rows.map((s, i) => ({
      weight: +s.weight.toFixed(3),
      accounts: b.facts?.find((f) => f.id === s.id)?.summary ?? '',
      session: b.moves?.[i] ?? '',
    })),
  }
}

export function personalize(text: string, rows: Position[]) {
  return text.replace(/\bT(\d+)\b/g, (id, n) => rows[Number(n) - 1]?.id ?? id)
}
export async function interpretBrief(b: Brief, question: string, signal: AbortSignal, followup = false) {
  signal.throwIfAborted()
  const evidence = evidenceFor(b)
  if (followup) {
    evidence.task = 'followup'
    evidence.scope =
      `Analisi del ${new Date(b.at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} Roma, non aggiornata. ${evidence.scope}`.slice(
        0,
        300,
      )
  }
  if (b.book.demo || !validEvidence(evidence)) throw Error('Dati non inviabili.')
  const focus = matchHoldings(b.rows, question).map((s) => positionRef(b.rows.indexOf(s)))
  const answer = await askOnline(
    focus.length ? `Posizioni citate: ${focus.join(', ')}. ${question}` : question,
    evidence,
    signal,
    'assisted',
  )
  signal.throwIfAborted()
  return parseReading(answer, evidence)
}

export async function runAnalysis(
  { book, rows, feeds, session }: AnalysisInput,
  task: Task,
  question: string,
  ai: boolean,
  signal: AbortSignal,
  progress: (message: string) => void,
  update: (brief: Brief) => void,
) {
  signal.throwIfAborted()
  if (!rows.length || rows.length > groupSize) throw Error('Verifica le posizioni selezionate.')
  const offline = { market: false, eulerpool: false }
  const access = book.demo ? offline : feeds
  const archived = rows.filter((s) => s.archived).length
  const closed = rows.filter((s) => s.marketMark?.closeDate).length
  const estimated = rows.filter((s) => s.marketMark?.lastTradeDate).length
  const scope = `${rows.length}/${book.stocks.length} posizioni. Pesi % sul portafoglio all’avvio${book.demo ? ' · simulazione' : archived ? ` · ${archived} prezzi di archivio su ${rows.length} (non attuali)` : ''}${closed ? ` · ${closed} prezzi di chiusura` : ''}${estimated ? ` · ${estimated} stime da ultimo scambio Euronext` : ''}.`
  const b: Brief = { book, rows, task, question, at: Date.now(), scope, issues: [] }
  function emit() {
    signal.throwIfAborted()
    update({ ...b, issues: [...b.issues] })
  }
  paceAnalysis(signal, progress)
  emit()
  if (needsFacts(task)) {
    progress('Controllo i bilanci e i periodi confrontabili…')
    try {
      b.facts = await assistedFacts(book, rows, access, signal, progress)
    } catch {
      b.issues.push('Bilanci non recuperati.')
    }
    emit()
  }
  if (needsRisk(task)) {
    progress('Calcolo concentrazione e scenari…')
    try {
      b.risk = await assistedRisk(rows, b.facts?.some((f) => f.stopped) ? offline : access, signal, progress)
    } catch {
      b.issues.push('Simulazione non disponibile.')
    }
    emit()
  }
  if (needsSession(task)) {
    progress('Verifico scambi e riferimenti di seduta…')
    let observed: Pick<Session, 'moves' | 'gaps' | 'change' | 'date'> | undefined
    if (
      !book.demo &&
      !b.risk?.stopped &&
      !b.facts?.some((f) => f.stopped) &&
      session.canLoad &&
      !session.busy
    ) {
      await session.load('all', {
        ids: rows.map((s) => s.id),
        signal,
        progress,
        receive: (value) => {
          observed = value
        },
      })
    }
    // Never present observations captured before the financial/history
    // requests as new intraday prices if refresh failed.
    if (book.demo) observed = session
    if (!observed) b.issues.push('Seduta non aggiornata.')
    b.moves = rows.map((s) => {
      const m = observed?.moves.get(s.id)
      return m
        ? `${m.change.toFixed(2)}% · ${m.date}${m.at ? ' ' + time(m.at) : ''} · ${m.source}`
        : (observed?.gaps.get(s.id) ?? 'Variazione assente')
    })
    if (observed?.change != null && rows.length === book.stocks.length)
      b.total = `Portafoglio ${observed.date}: ${observed.change.toFixed(2)}%.`
    else b.total = 'Totale di seduta non calcolato.'
    emit()
  }
  if (ai && !book.demo) {
    progress('OpenAI sta interpretando i risultati…')
    try {
      b.reading = await interpretBrief(b, question, signal)
    } catch {
      b.issues.push('Sintesi OpenAI non disponibile. Restano i calcoli locali.')
    }
    emit()
  }
  return b
}

export function draftsFor(b: Brief) {
  if (!needsDraft(b.task)) return []
  return b.rows.flatMap((s, i) => {
    const ai = b.reading?.drafts[positionRef(i)]
    const draft: Draft | undefined = ai ?? b.facts?.find((f) => f.id === s.id)?.draft
    if (!draft) return []
    const name = (text: string) => (ai ? personalize(text, b.rows) : text)
    return [{ s, idea: name(draft.idea), watch: name(draft.watch), invalid: name(draft.invalid) }]
  })
}
export function withNewDrafts(b: Brief) {
  const { book } = b
  const theses = { ...book.theses }
  const revisions = { ...book.revisions }
  for (const { s, idea, watch, invalid } of draftsFor(b)) {
    if (theses[s.id]) continue
    const th: Thesis = {
      idea,
      watch,
      invalid,
      strategy: 'Da definire',
      state: 'In revisione',
      review: '',
      target: '',
      floor: '',
    }
    theses[s.id] = th
    revisions[s.id] = [{ ...th, date: today() }, ...(revisions[s.id] ?? [])]
  }
  return { ...book, theses, revisions }
}
