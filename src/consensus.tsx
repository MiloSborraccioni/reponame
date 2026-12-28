import { ChartNoAxesCombined } from 'lucide-react'
import type { estimates } from '../server/estimates'
import { AnalystNote } from './analystNote'
import { dateLabel, fmt, pct, tone } from './book'
import { consensusNote, metricNames } from './professionalNotes'
import './consensus.css'

type Data = Awaited<ReturnType<typeof estimates>>
type Row = Data['rows'][number]
const value = (n: number | null) => (n === null ? '—' : fmt(n))

function Revision({ revision }: { revision: Row['revision30'] }) {
  if (!revision) return <>—</>
  return (
    <>
      <b className={tone(revision.changePct)}>{pct(revision.changePct)}</b>
      <small title={`Media di partenza: ${fmt(revision.mean)}`}>{dateLabel(revision.estimateDate)}</small>
    </>
  )
}

export function Consensus({ data }: { data: Data }) {
  const note = consensusNote(data)
  return (
    <section className="panel pad consensus">
      <div className="panel-title">
        <h2>
          <ChartNoAxesCombined size={18} /> Consenso degli analisti
        </h2>
        <small>
          FactSet Estimates · {data.id}
          {data.asOf && ` · ${dateLabel(data.asOf)}`}
        </small>
      </div>
      {!data.rows.length ? (
        <p>Nessuna stima recente per questo titolo.</p>
      ) : (
        <>
          <table aria-label="Stime annuali e revisioni del consenso">
            <thead>
              <tr>
                <th>Voce · fine esercizio</th>
                <th>Media</th>
                <th>Mediana</th>
                <th>N. stime</th>
                <th>Dev. standard</th>
                <th>Min / max</th>
                <th>Rev. 30 gg</th>
                <th>Rev. 90 gg</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={`${row.metric}-${row.relativePeriod}`}>
                  <th scope="row">
                    <span>FY{row.relativePeriod}</span> {metricNames[row.metric]}
                    <small>Al {dateLabel(row.fiscalEndDate)}</small>
                  </th>
                  <td data-label="Media">
                    <strong>{value(row.mean)}</strong>
                    <small>
                      {row.currency ? `${row.metric === 'EPS' ? '' : 'mln '}${row.currency}` : 'Valuta n.d.'}
                    </small>
                  </td>
                  <td data-label="Mediana">{value(row.median)}</td>
                  <td data-label="N. stime">{row.estimateCount ?? '—'}</td>
                  <td data-label="Dev. standard">{value(row.standardDeviation)}</td>
                  <td data-label="Min / max">
                    {value(row.low)}
                    <small>{value(row.high)}</small>
                  </td>
                  <td data-label="Rev. 30 gg">
                    <Revision revision={row.revision30} />
                  </td>
                  <td data-label="Rev. 90 gg">
                    <Revision revision={row.revision90} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <small>
            FY1: primo esercizio non ancora pubblicato. FY2: il successivo. EPS per azione. Revisioni della
            media a parità di esercizio e valuta, sulla base iniziale in valore assoluto. Data di confronto
            indicata sotto la percentuale (fino a 7 giorni prima). — Dato assente o non confrontabile.
          </small>
          {note && <AnalystNote {...note} />}
        </>
      )}
    </section>
  )
}
