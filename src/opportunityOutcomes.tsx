import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { rules, type opportunities } from './opportunities'

export const reasons = {
  invalid: 'Titolo, prezzo, capitalizzazione o data non validi',
  duplicate: 'Righe con ticker duplicato',
  stale: `Chiusura di oltre ${rules.days} giorni fa`,
  missing: 'Metriche mancanti o non valide',
  valuation: 'Utile non positivo o P/E fuori soglia',
  extremes: 'Variazione o dividendo fuori soglia',
  weak: 'Rialzo o dividendo insufficienti per la fascia di P/E',
  peers: `Meno di ${rules.minPeers} confronti di settore validi`,
  expensive: 'P/E sopra la mediana del settore',
}

type Screen = ReturnType<typeof opportunities>

export function ScreenReasons({ excluded, rejected }: Pick<Screen, 'excluded' | 'rejected'>) {
  // Counts are per row; a ticker can occur more than once or be missing altogether.
  const causes = (Object.keys(excluded) as (keyof typeof excluded)[])
    .filter((key) => excluded[key])
    .sort((a, b) => excluded[b] - excluded[a])
  const tickers = Array.from(rejected)
  return (
    <div>
      <small>Prima causa di esclusione per riga · ticker disponibili</small>
      <ul className="outcome-list">
        {causes.map((key) => {
          const codes = tickers.filter(([, cause]) => cause === key).map(([code]) => code)
          return (
            <li key={key}>
              <div>
                {reasons[key]}
                {codes.length > 4 ? (
                  <details>
                    <summary>Vedi i ticker</summary>
                    {codes.join(' · ')}
                  </details>
                ) : (
                  <small>{codes.join(' · ')}</small>
                )}
              </div>
              <b>{excluded[key]}</b>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const labels = {
  screened: 'Scartati in preselezione',
  pending: 'Da verificare',
  rejected: 'Non confermate',
  quality: 'Analisi da completare',
  selected: 'Confermate',
}
type Outcome = keyof typeof labels
const outcomes = Object.keys(labels) as Outcome[]

type Props = {
  total: number
  invalid: boolean
  counts: Record<Outcome, number>
  children: (active: Outcome) => ReactNode
}

export function OpportunityOutcomes({ total, counts, invalid, children }: Props) {
  const [choice, choose] = useState<Outcome>()
  const active = choice && counts[choice] ? choice : outcomes.findLast((key) => counts[key] > 0)
  const hidden = total - outcomes.reduce((sum, key) => sum + counts[key], 0)
  return (
    <>
      <div className="outcomes" role="group" aria-label="Esiti della selezione">
        <div className="outcome-heading">
          <strong>
            Esiti · {total} {total === 1 ? 'riga' : 'righe'}
          </strong>
          {hidden > 0 && (
            <small>
              {invalid ? 'In attesa di filtri validi' : 'Nascosti dai filtri'}: {hidden}
            </small>
          )}
        </div>
        <div className="outcome-bar" aria-hidden="true">
          {outcomes.map((key) => (
            <span key={key} data-outcome={key} style={{ width: `${(counts[key] / total) * 100}%` }} />
          ))}
        </div>
        <div className="outcome-buttons">
          {outcomes.map((key) => (
            <button
              type="button"
              key={key}
              data-outcome={key}
              aria-pressed={key === active}
              disabled={!counts[key]}
              onClick={() => choose(key)}
            >
              <b>{counts[key]}</b>
              {labels[key]}
              {key === active && <ChevronDown size={15} aria-hidden />}
            </button>
          ))}
        </div>
      </div>
      {active && children(active)}
    </>
  )
}
