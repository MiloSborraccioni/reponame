import { analyze, today, type Book, type Thesis } from './book.ts'
import { impact, percent } from './brief.ts'
import { archivedStatements } from './statementHistory.ts'
import { archivedPriceDate, thesisEvidence } from './thesisEvidence.ts'

// The online briefing may omit or aggregate holdings. Read the full, dated
// ledger instead, yielding one independent proposal per exchange and symbol.
export function* portfolioTheses(book: Book, defaults: Thesis, day = today()) {
  for (const s of analyze(book).rows) {
    const saved = book.theses[s.id]
    const reports = archivedStatements(book, s, day)
    const { draft, model, contrast, counter, next, gaps, checks } = thesisEvidence(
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
      sections,
      existing: !!saved?.idea?.trim(),
      supported: !!(model || reports),
    }
  }
}

export type ThesisProposal = ReturnType<typeof portfolioTheses> extends Generator<infer Row> ? Row : never

export function proposalsText(rows: ThesisProposal[], demo: boolean) {
  return [
    `Comitato · ${demo ? 'Simulazione' : 'Archivio locale'} · ${rows.length} bozze da verificare`,
    ...rows.map(({ s, sections }) =>
      [`${s.id} · ${s.name}`, ...sections.map(([label, value]) => `${label}: ${value}`)].join('\n'),
    ),
  ].join('\n\n')
}
