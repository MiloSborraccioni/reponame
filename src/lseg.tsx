import { useState } from 'react'
import { AnalystNote } from './analystNote'
import { dateLabel, fmt } from './book'
import { validIsin } from './isin'
import { queries, type Grid } from './lsegData'
import { lsegNote } from './professionalNotes'

function display(value: string | number | null, kind: string) {
  if (value === null) return '—'
  if (typeof value === 'string') return kind === 'date' ? dateLabel(value) : value
  if (kind === 'percent') return fmt(value, 3) + '%'
  return fmt(value, Number.isInteger(value) ? 0 : 4)
}

function GridResult({ data }: { data: Grid }) {
  const { columns, product } = queries[data.dataset]
  const note = lsegNote(data)
  return (
    <>
      <small>
        {product} · {data.isin} · richiesto il{' '}
        {new Date(data.retrieved).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} (Roma)
      </small>
      {data.partial && (
        <small className="amber">
          Risposta parziale o con avvisi. Al massimo 100 righe. Il trattino non indica zero. Importi senza
          valuta esclusi.
        </small>
      )}
      {data.rows.length ? (
        <div className="table-wrap lseg-table">
          <table aria-label={product}>
            <thead>
              <tr>
                {columns.map(([field, title]) => (
                  <th scope="col" key={field}>
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={columns[j][0]}>{display(v, columns[j][2])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          Nessun dato restituito. Verifica copertura e diritti: non equivale ad assenza di operazioni o
          partecipazioni.
        </p>
      )}
      {note && <AnalystNote {...note} />}
    </>
  )
}

function Query({ isin, dataset, enabled }: { isin: string; dataset: string; enabled: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [data, setData] = useState<Grid>()
  async function request() {
    setBusy(true)
    setData(undefined)
    setError('')
    try {
      const response = await fetch('/api/lseg', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isin, dataset }),
        signal: AbortSignal.timeout(20000),
      })
      const result = await response.json()
      if (!response.ok) setError(result.error || 'Dati non disponibili.')
      else if (result.isin === isin && result.dataset === dataset) setData(result)
      else setError('La risposta non corrisponde alla selezione.')
    } catch {
      setError('Servizio non raggiungibile. Verifica la connessione e riprova.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <small>{queries[dataset].description}</small>
      <small>Invia solo ISIN e modulo scelto. Una richiesta a consumo, nessuna trasmissione all’AI.</small>
      <div className="instrument-actions">
        <button className="primary" disabled={!enabled || !validIsin(isin) || busy} onClick={request}>
          {busy ? 'Ricezione…' : data ? 'Aggiorna LSEG' : 'Interroga LSEG'}
        </button>
      </div>
      {error && (
        <small role="alert" className="amber">
          {error}
        </small>
      )}
      {data && <GridResult data={data} />}
    </>
  )
}

export function Lseg({ isin, enabled }: { isin: string; enabled: boolean }) {
  const [dataset, select] = useState('fundamentals')
  return (
    <section className="panel pad instrument-panel">
      <div className="panel-title">
        <h2>LSEG Data Platform</h2>
        <small>
          {enabled ? 'Configurato · verifica i diritti per modulo' : 'Non configurato · vedi Mercati → Fonti'}
        </small>
      </div>
      <label>
        Modulo di ricerca
        <select value={dataset} onChange={(e) => select(e.target.value)}>
          {Object.entries(queries).map(([key, q]) => (
            <option key={key} value={key}>
              {q.name} · {q.product}
            </option>
          ))}
        </select>
      </label>
      <Query key={`${isin}:${dataset}`} {...{ isin, dataset, enabled }} />
    </section>
  )
}
