import type { AssistedFact } from './assistedFacts'
import { dateLabel, fmt, signed, type Position } from './book'
import type { Reading, Statements } from './thesisEvidence'
import { metrics } from './thesisMonitor'
import './assistedFacts.css'

const fields = { ...metrics, marginChangePP: 'Δ margine op. a/a' }
type Field = keyof typeof fields

function reading(row: Reading, field: Field) {
  const n = row[field]
  if (n === null) return '—'
  if (field === 'marginChangePP') return `${signed(n)} pp`
  return `${field.endsWith('YoY') ? signed(n) : fmt(n)}%`
}

function Indicators({ data }: { data: Statements }) {
  const periods = [
    { label: 'Anno', row: data.annual },
    { label: 'Trimestre', row: data.quarter },
  ].flatMap(({ label, row }) => (row ? [{ label, row }] : []))
  return (
    <table>
      <caption>
        {data.source} al {dateLabel(data.asOf)}
        {data.gaps.length > 0 && ' · dati parziali'}
      </caption>
      <thead>
        <tr>
          <th scope="col">Indicatore</th>
          {periods.map(({ label, row }) => (
            <th scope="col" key={label}>
              {label}
              <small>{dateLabel(row.date)}</small>
              <small>{row.previous ? `vs ${dateLabel(row.previous)}` : 'Senza omologo'}</small>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(Object.keys(fields) as Field[]).map((key) => (
          <tr key={key}>
            <th scope="row">{fields[key]}</th>
            {periods.map(({ label, row }) => (
              <td key={label}>{reading(row, key)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function AssistedFactsView({
  facts,
  theses,
  open,
}: {
  facts: AssistedFact[]
  theses: boolean
  open: (s: Position) => void
}) {
  if (!facts.length) return null
  return (
    <section className="assisted-facts" aria-label="Riscontri per posizione">
      {facts.some((f) => f.statements) && (
        <small>
          a/a: rispetto a un anno prima · pp: punti percentuali · —: non disponibile o non significativo.
        </small>
      )}
      {facts.map(({ id, s, statements, verified, issuerCode, sections, issue }) => (
        <article key={id}>
          <strong>{s.name}</strong>
          <small>{id}</small>
          {issue && <small className="af-issue">{issue}</small>}
          {statements && (
            <>
              {!verified && <small>Archivio locale · non aggiornato in questa sessione</small>}
              {issuerCode && <small>Solo bilanci da {issuerCode} · stesso ISIN</small>}
              <Indicators data={statements} />
            </>
          )}
          {theses && (
            <details>
              <summary>Bozza locale da rivedere</summary>
              {sections.map(([label, text]) => (
                <p key={label}>
                  <b>{label} · </b>
                  {text}
                </p>
              ))}
            </details>
          )}
          <button type="button" className="secondary" onClick={() => open(s)}>
            Apri dossier · {s.symbol}
          </button>
        </article>
      ))}
    </section>
  )
}
