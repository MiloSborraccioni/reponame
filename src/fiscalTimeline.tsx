import { useState } from 'react'
import { ArrowRightToLine, ChevronLeft, ChevronRight } from 'lucide-react'
import { dateLabel, fmt } from './book'
import { annualGrowth } from './financialMetrics'
import type { Period } from './market'
import './fiscalTimeline.css'

const size = 8

export function fiscalWindow(archive: Period[], selected: Period) {
  const index = Math.max(archive.indexOf(selected), 0)
  const start = Math.min(Math.floor(index / size) * size, Math.max(0, archive.length - size))
  return archive.slice(start, start + size)
}

function coverage(p: Period) {
  return [p.revenue, p.income, p.fcf].filter(Number.isFinite).length
}

const measures = [
  ['revenue', 'Ricavi'],
  ['income', 'Utile netto'],
  ['fcf', 'Cassa libera'],
] as const

export function GrowthStrip({ archive, selected }: { archive: Period[]; selected: Period }) {
  const [choice, horizon] = useState(5)
  const periods = archive.slice(archive.indexOf(selected))
  const ranges = [3, 5, 10, 20, 30, 40, 50].filter((n) => n < periods.length)
  if (!ranges.length)
    return (
      <small>Servono almeno quattro esercizi fino alla data scelta per calcolare la crescita composta.</small>
    )
  const years = Math.min(choice, ranges.at(-1)!)
  return (
    <div className="growth-strip">
      <div className="radar-row">
        <b>Crescita annua composta · fino al {dateLabel(selected.date)}</b>
        <div className="tabs" role="group" aria-label="Orizzonte di crescita">
          {ranges.map((n) => (
            <button
              key={n}
              aria-pressed={years === n}
              className={years === n ? 'selected' : ''}
              onClick={() => horizon(n)}
            >
              {n} anni
            </button>
          ))}
        </div>
      </div>
      <div className="radar-legend" aria-live="polite">
        {measures.map(([key, label]) => {
          const growth = annualGrowth(periods, key, years)
          return (
            <div key={key}>
              {label}
              <strong>{growth === null ? '—' : `${fmt(growth, 2)}%`}</strong>
            </div>
          )
        })}
      </div>
      <small>Il trattino indica esercizi non confrontabili o un valore iniziale o finale non positivo.</small>
    </div>
  )
}

export function FiscalTimeline({
  archive,
  selected,
  annual,
  pick,
}: {
  archive: Period[]
  selected: Period
  annual: boolean
  pick: (period: Period) => void
}) {
  const index = archive.indexOf(selected)
  const last = archive.length - 1
  const first = archive[last]
  const latest = archive[0]
  const complete = archive.filter((p) => coverage(p) === 3).length
  const position = last - index
  return (
    <div className="fiscal-time" role="group" aria-label="Archivio dei bilanci">
      <div className="fiscal-head">
        <div>
          <small>
            {annual ? 'Esercizi' : 'Periodi infrannuali'} · {archive.length}
          </small>
          <strong>
            {dateLabel(first.date)} – {dateLabel(latest.date)}
          </strong>
        </div>
        <div className="fiscal-jump">
          {last >= size && (
            <button
              aria-label="Otto periodi indietro"
              disabled={index === last}
              onClick={() => pick(archive[Math.min(index + size, last)])}
            >
              <ChevronLeft size={16} />
            </button>
          )}
          <select
            aria-label="Vai alla chiusura"
            value={index}
            onChange={(e) => pick(archive[Number(e.target.value)])}
          >
            {archive.map((p, i) => (
              <option key={i} value={i}>
                {dateLabel(p.date)} · {p.currency}
              </option>
            ))}
          </select>
          {last >= size && (
            <button
              aria-label="Otto periodi avanti"
              disabled={!index}
              onClick={() => pick(archive[Math.max(index - size, 0)])}
            >
              <ChevronRight size={16} />
            </button>
          )}
          <button
            aria-label="Torna all’ultima chiusura"
            title="Ultima chiusura"
            disabled={!index}
            onClick={() => pick(latest)}
          >
            <ArrowRightToLine size={16} />
          </button>
        </div>
      </div>
      {last >= size && (
        <div className="fiscal-track">
          <div aria-hidden="true">
            {archive.toReversed().map((p, i) => (
              <i key={i} data-coverage={coverage(p)} data-active={i === position} />
            ))}
          </div>
          <input
            type="range"
            aria-label="Scorri lo storico dei bilanci"
            min="0"
            max={last}
            value={position}
            aria-valuetext={dateLabel(selected.date)}
            onChange={(e) => pick(archive[last - e.target.valueAsNumber])}
          />
        </div>
      )}
      <small className="fiscal-caption">
        <span>
          Ricavi, utile e cassa libera:{' '}
          <b>
            {complete}/{archive.length}
          </b>{' '}
          periodi con tutte e tre le voci
        </span>
        {complete < archive.length && (
          <span className="amber">
            {last >= size && 'Ambra: dati parziali · '}
            {measures
              .map(
                ([key, label]) =>
                  `${label} ${archive.filter((p) => Number.isFinite(p[key])).length}/${archive.length}`,
              )
              .join(' · ')}
          </span>
        )}
      </small>
    </div>
  )
}
