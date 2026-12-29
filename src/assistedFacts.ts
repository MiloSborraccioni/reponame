import type { Equity } from '../server/directory.ts'
import { groupSize } from './assistantProtocol.ts'
import type { Book, Position, Thesis } from './book.ts'
import { validIsin } from './isin.ts'
import { directoryCode } from './listingSearch.ts'
import { marketDate, statementIssuer } from './market.ts'
import { MarketError } from './marketData.ts'
import { prioritizedReport } from './sourcePriority.ts'
import { archivedStatements } from './statementHistory.ts'
import {
  checkStatements,
  reportCode,
  thesisEvidence,
  type Draft,
  type Reading,
  type Statements,
} from './thesisEvidence.ts'

export type AssistedFact = {
  id: string
  summary: string
  verified: boolean
  stopped: boolean
  s: Position
  draft: Draft
  statements?: Statements
  issuerCode?: string
  issue?: string
  sections: string[][]
}

// Same defaults as the dossier, without importing the native UI into the data layer.
const blank: Thesis = {
  strategy: 'Growth',
  state: 'Da definire',
  idea: '',
  watch: '',
  invalid: '',
  review: '',
  target: '',
  floor: '',
}

// Only derived readings go into the assistant context. Never interpolate a vendor
// warning, error, identifier, saved text or a model input into this string.
function period(label: string, r?: Reading) {
  if (!r) return `${label} n.d.`
  const value = (n: number | null, unit = '%') =>
    n !== null && Number.isFinite(n) && Math.abs(n) <= 1e7 ? `${n.toFixed(2)}${unit}` : 'n.d.'
  return [
    `${label} ${r.date}${r.previous ? ` vs ${r.previous}` : ' senza omologo'}`,
    `ricavi a/a ${value(r.salesYoY)}`,
    `utile a/a ${value(r.incomeYoY)}`,
    `margine op. ${value(r.operatingMargin)}`,
    `Δ a/a ${value(r.marginChangePP, ' pp')}`,
    `FCF/ricavi ${value(r.fcfMargin)}`,
    `FCF/utile ${value(r.fcfToIncome)}`,
  ].join('; ')
}

function summary(data: Statements, issuer: boolean) {
  const source = `${data.source} ${data.asOf}${issuer ? ' emittente' : ''}${data.gaps.length ? ' parziale' : ''}`
  const year = period('Anno', data.annual)
  const quarter = period('Trimestre', data.quarter)
  const full = [source, year, quarter].join(' | ')
  // Never truncate a number, unit or date.
  return full.length <= 440 ? full : `${source} | ${quarter} | Anno omesso per spazio`
}

// Only if the ledger has no supported European code, look up the exact ISIN
// in the local catalog. This alternate listing is for statements alone.
async function issuerListing(s: Position, signal: AbortSignal) {
  const response = await fetch('/api/directory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: s.isin }),
    signal,
  })
  if (!response.ok) throw new MarketError('Catalogo non disponibile.', response.status)
  const { items }: { items: Equity[] } = await response.json()
  for (const item of items) {
    if (item.isin !== s.isin || item.currency !== 'EUR') continue
    const code = directoryCode(item)
    if (!code) continue
    const [symbol, exchange] = code.split('.')
    return { ...s, symbol, exchange }
  }
}

type Lookup = { stop?: boolean } & (
  | { data: Statements; issuerCode?: string; issue?: never }
  | { data?: never; issuerCode?: never; issue: string }
)

async function lookup(
  s: Position,
  feeds: { market: boolean; eulerpool: boolean },
  signal: AbortSignal,
): Promise<Lookup> {
  if (!s.isin || !validIsin(s.isin)) return { issue: 'ISIN assente o non valido.' }
  const listing = reportCode(s) ? s : s.currency === 'EUR' ? await issuerListing(s, signal) : undefined
  if (!listing) return { issue: 'Nessun codice di bilancio confermato per questo ISIN.' }
  const code = reportCode(listing)
  const issuer = statementIssuer(code)
  if (issuer && issuer.isin !== s.isin) return { issue: 'ISIN non coerente con l’emittente.' }
  const result = await prioritizedReport(code, feeds, signal)
  const { report, stop } = result
  if (
    report.isin !== s.isin ||
    (report.source !== undefined && report.source !== 'Eulerpool') ||
    (report.statementCode !== undefined && report.statementCode !== issuer?.code)
  )
    return { issue: 'ISIN o fonte non confermati.', stop }
  try {
    const data = checkStatements(listing, result, marketDate(code, Date.now()))
    if (data.conflict) return { issue: 'Fonti discordanti o non confrontabili.', stop }
    if (!data.annual && !data.quarter) return { issue: 'Nessun periodo utilizzabile.', stop }
    const issuerCode = report.statementCode ? issuer?.code : listing !== s ? code : undefined
    return { data, issuerCode, stop }
  } catch {
    return {
      issue: 'Identità, sede o date del bilancio non verificabili.',
      stop,
    }
  }
}

export async function assistedFacts(
  book: Book,
  rows: Position[],
  feeds: { market: boolean; eulerpool: boolean },
  signal: AbortSignal,
  progress: (text: string) => void,
): Promise<AssistedFact[]> {
  const facts: AssistedFact[] = []
  let stopped = book.demo
    ? 'Simulazione: bilanci non richiesti.'
    : !feeds.market && !feeds.eulerpool
      ? 'Fonti di bilancio non disponibili.'
      : ''
  for (const [index, s] of rows.entries()) {
    if (signal.aborted) stopped = 'Verifica interrotta.'
    if (!stopped && index >= groupSize) stopped = `Limite di ${groupSize} titoli per verifica.`
    let result: Lookup = { issue: stopped }
    if (!stopped) {
      progress(`Verifica bilanci ${index + 1}/${rows.length} · ${s.symbol}`)
      try {
        signal.throwIfAborted()
        result = await lookup(s, feeds, signal)
        if (result.stop) stopped = 'Verifica interrotta dalla fonte.'
      } catch (error) {
        if (signal.aborted || (error instanceof Error && error.name === 'AbortError'))
          stopped = 'Verifica interrotta.'
        else if (error instanceof MarketError && [401, 402, 403, 429].includes(error.status))
          stopped = 'Verifica interrotta per limiti o permessi della fonte.'
        result = {
          issue: stopped || 'Bilancio non disponibile o identità non confermata.',
          stop: !!stopped,
        }
      }
    }

    // Always prepare all selected drafts, even after a refusal. An archived
    // observation may inform a local draft but is not a new verification.
    const { data, issuerCode, issue } = result
    const statements = data ?? archivedStatements(book, s)
    const saved = book.theses[s.id]
    const evidence = thesisEvidence(book, s, { ...blank, ...saved }, statements)
    const { draft, counter, next, checks, gaps, contrast } = evidence
    facts.push({
      id: s.id,
      s,
      verified: !!data,
      stopped: !!result.stop,
      summary: data ? summary(data, !!issuerCode) : issue,
      statements,
      issuerCode,
      issue: issue || (result.stop ? stopped : undefined),
      draft,
      sections: [
        ['Tesi', draft.idea],
        ['Indicatori', draft.watch],
        ['Invalidazione', draft.invalid],
        ['Controtesi', counter],
        ['Riscontri', contrast],
        ...(checks.length ? [['Verifica della tesi salvata', checks.join(' ')]] : []),
        ['Prossimo controllo', next],
        ...(gaps.length ? [['Limiti', gaps.join(' ')]] : []),
      ],
    })
  }
  return facts
}
