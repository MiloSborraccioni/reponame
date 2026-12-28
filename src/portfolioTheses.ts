import { analyze, today, type Book, type Thesis } from './book.ts'
import { impact, percent } from './brief.ts'
import { archivedStatements } from './statementHistory.ts'
import { archivedPriceDate, thesisEvidence, type Statements } from './thesisEvidence.ts'
import { previewInput, validateRequest } from './thesisProtocol.ts'

// The online briefing may omit or aggregate holdings. Read the full, dated
// ledger instead, yielding one independent proposal per exchange and symbol.
export function* portfolioTheses(
  book: Book,
  defaults: Thesis,
  day = today(),
  fresh = new Map<string, Statements>(),
) {
  for (const s of analyze(book).rows) {
    const saved = book.theses[s.id]
    const current = fresh.get(s.id)
    const reports = current ?? archivedStatements(book, s, day)
    const { draft, reviewDraft, style, model, contrast, counter, next, gaps, checks } = thesisEvidence(
      book,
      s,
      { ...defaults, ...saved },
      reports,
      day,
    )
    const sources = [
      `Archivio prezzi: ${archivedPriceDate(book, s) || 'data non disponibile'}`,
      model && `Modello EPS del ${model.date}`,
      reports && `${reports.source} al ${reports.asOf}`,
    ]
      .filter(Boolean)
      .join(' · ')
    const risk = `Peso ${percent(s.weight)}. Con il titolo a −10% e cambi fermi, impatto sul portafoglio: ${impact(s.weight, -10)}.`
    const sections = [
      ['Tesi', draft.idea],
      ['Indicatori', draft.watch],
      ['Invalidazione', draft.invalid],
      ['Controtesi', counter],
      ['Rischio ipotetico', risk],
      ['Riscontri', contrast],
      ...(checks.length ? [['Verifiche sulla tesi salvata', checks.join(' ')]] : []),
      ['Prossimo controllo', next],
      ['Fonti', sources],
      ...(gaps.length ? [['Limiti', gaps.join(' ')]] : []),
    ]
    yield {
      s,
      reviewDraft,
      style,
      model,
      current,
      sections,
      existing: !!saved?.idea?.trim(),
      supported: !!(model || reports),
    }
  }
}

export type ThesisProposal = ReturnType<typeof portfolioTheses> extends Generator<infer Row> ? Row : never

// Only reviewed generated fields, never the saved thesis or raw positions.
// Identical anonymous questions get one answer and incur one charge.
export function reviewGroups(rows: ThesisProposal[], share: boolean) {
  const groups = new Map<
    string,
    {
      titles: string[]
      request: { input: string; shareDraft: boolean; shareReports: boolean; consent: true }
    }
  >()
  for (const { s, reviewDraft, style, model, current } of rows) {
    const shareReports = !!(share && current && !current.conflict && (current.annual || current.quarter))
    const choices = { shareDraft: true, shareReports }
    const input = previewInput(
      { strategy: style, currency: s.currency, demo: false },
      model,
      current,
      reviewDraft,
      choices,
    )
    const request = { ...choices, input, consent: true as const }
    if (!validateRequest(request)) continue
    const group = groups.get(input)
    if (group) group.titles.push(s.id)
    else groups.set(input, { titles: [s.id], request })
  }
  return [...groups.values()]
}

export function proposalsText(rows: ThesisProposal[], demo: boolean) {
  return [
    `Comitato · ${demo ? 'Simulazione' : 'Archivio locale'} · ${rows.length} bozze da verificare`,
    ...rows.map(({ s, sections }) =>
      [`${s.id} · ${s.name}`, ...sections.map(([label, value]) => `${label}: ${value}`)].join('\n'),
    ),
  ].join('\n\n')
}
