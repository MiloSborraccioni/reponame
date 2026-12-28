import { useState } from 'react'
import { dateLabel, fmt } from './book'
import { marketDate, type Report } from './market'
import { statementFacts } from './statementFacts'

export function StatementMap({ reports, isin }: { reports: Report[]; isin?: string }) {
  const [selection, select] = useState('')
  const [active, focus] = useState('revenue')
  const periods = (['yearly', 'quarterly'] as const).flatMap((frequency) =>
    [...new Set(reports.flatMap((r) => r[frequency].map((p) => p.date)))]
      .sort()
      .reverse()
      .map((date) => ({ frequency, date, id: frequency + date })),
  )
  const current = periods.find((p) => p.id === selection) ?? periods[0]
  if (!current) return null
  const result = statementFacts(
    reports,
    current.frequency,
    current.date,
    marketDate(reports[0].code, Date.now()),
    isin,
  )
  const detail = result.facts?.find((v) => v.key === active)
  const amount = (n: number | null | undefined) => (n == null ? '—' : fmt(n / 1e6, Math.abs(n) < 1e6 ? 4 : 2))
  return (
    <details className="fact-map">
      <summary>Origine dei valori · {reports.length === 2 ? 'due fonti' : 'una fonte'}</summary>
      <select aria-label="Periodo da verificare" value={current.id} onChange={(e) => select(e.target.value)}>
        {periods.map((p) => (
          <option key={p.id} value={p.id}>
            {p.frequency === 'yearly' ? 'Esercizio' : 'Infrannuale'} · {dateLabel(p.date)}
          </option>
        ))}
      </select>
      {result.error ? (
        <p className="amber">{result.error}</p>
      ) : (
        <>
          <small>
            {result.stale ? 'Storico · ' : ''}
            {reports[0].isin} · milioni di {result.currency}. Tocca una voce per controllarne la provenienza.
            {reports.map(
              (r) => r.statementCode && <span key={r.statementCode}> Conti EODHD: {r.statementCode}.</span>,
            )}
          </small>
          <div className="fact-tiles">
            {result.facts?.map((f) => (
              <button type="button" key={f.key} aria-pressed={active === f.key} onClick={() => focus(f.key)}>
                <span>{f.label}</span>
                <b>{amount(f.selected?.value)}</b>
                <small className={f.selected ? '' : 'amber'}>{f.selected?.source ?? f.status}</small>
              </button>
            ))}
          </div>
          {detail && (
            <div aria-live="polite">
              <b>
                {detail.label} · {detail.status}
              </b>
              {detail.readings.map((r) => (
                <small key={r.source}>
                  {r.source} ·{' '}
                  {r.issue ||
                    `${amount(r.value)} · ${r.filed ? 'deposito ' + dateLabel(r.filed) : 'deposito non indicato'}`}
                </small>
              ))}
              {detail.gap !== null && (
                <small>Scarto {fmt(detail.gap)}% · oltre il 2% nessun valore prevale.</small>
              )}
            </div>
          )}
          <small>
            La scelta per voce è informativa. Rapporti, tesi e filtri usano un prospetto alla volta, senza
            sommare dati di fonti diverse.
          </small>
        </>
      )}
    </details>
  )
}
