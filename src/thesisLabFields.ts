import type { Thesis } from './book.ts'

export const outline = [
  ['idea', 'Vantaggio competitivo', 'Cosa protegge i margini? Quale prova lo conferma?'],
  ['watch', 'KPI', 'Indicatore, base, soglia, frequenza e fonte'],
  ['watch', 'Catalizzatori', 'Evento, periodo atteso e rischio di ritardo'],
  ['idea', 'Perché aumentare', 'Quale prova e quale margine di sicurezza richiedo?'],
  ['idea', 'Perché mantenere', 'Quali condizioni devono restare valide?'],
  ['idea', 'Perché ridurre', 'Quali rischi o fatti cambierebbero la mia valutazione?'],
  ['watch', 'Variazioni trimestrali', 'Trimestre, dato precedente, nuovo dato e impatto sulla tesi'],
] as const

type Section = (typeof outline)[number]
const marker = (section: Section) => `[${section[1]}] `

// A line per section keeps the existing plain-text fields, revision history and exports readable.
export function sectionText(t: Thesis, section: Section) {
  const prefix = marker(section)
  return (
    t[section[0]]
      .split('\n')
      .find((line) => line.startsWith(prefix))
      ?.slice(prefix.length) ?? ''
  )
}

export function editSection(t: Thesis, section: Section, text: string): Thesis {
  const field = section[0]
  const prefix = marker(section)
  const lines = t[field] ? t[field].split('\n') : []
  const index = lines.findIndex((line) => line.startsWith(prefix))
  const value = text.replace(/[\r\n]+/g, ' ')
  if (index === -1 && value) lines.push(prefix + value)
  else if (index !== -1) lines.splice(index, 1, ...(value ? [prefix + value] : []))
  return { ...t, [field]: lines.join('\n') }
}
