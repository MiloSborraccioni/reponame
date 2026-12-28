import { useState } from 'react'
import { ArrowUpRight, CalendarClock, ChevronRight, ScanSearch } from 'lucide-react'
import { fmt, signed, tone, type Analysis, type Position } from './book'
import { Modal } from './forms'
import { agenda, pulse } from './priorities'
import './pulse.css'

type Agenda = ReturnType<typeof agenda>
type Open = (s: Position) => void

export function ReviewQueue({ plan, open }: { plan: Agenda; open: Open }) {
  const groups = [
    ['Avvisi attivi', plan.items.slice(0, plan.active)],
    ['Prossimi 7 giorni', plan.items.slice(plan.active, plan.active + plan.upcoming)],
    ['Dossier da completare', plan.items.slice(plan.active + plan.upcoming)],
  ] as const
  return (
    <div className="pulse-detail">
      <p>
        {plan.active ? `Avvisi sul ${fmt(plan.weight, 1)}% del valore titoli.` : 'Nessun avviso attivo.'} Le
        soglie usano i prezzi visualizzati, anche se locali. Ogni posizione compare una sola volta.
      </p>
      {groups.map(
        ([name, items]) =>
          items.length > 0 && (
            <section key={name}>
              <h3>
                {name} · {items.length}
              </h3>
              {items.map(({ s, rank, label }) => (
                <button key={s.id} onClick={() => open(s)}>
                  <span>
                    <b>{s.symbol}</b> · {s.exchange}
                    <small className={rank < 2 ? 'red' : rank < 5 ? 'amber' : ''}>{label}</small>
                  </span>
                  <strong>{fmt(s.weight, 1)}%</strong>
                  <ChevronRight size={16} />
                </button>
              ))}
            </section>
          ),
      )}
    </div>
  )
}

function Bars({ moves }: { moves: ReturnType<typeof pulse>['moves'] }) {
  const top = moves.slice(0, 12)
  const max = Math.max(...top.map(({ amount }) => Math.abs(amount))) || 1
  return (
    <svg className="pulse-bars" viewBox="0 0 68 40" aria-hidden>
      <path d="M0 20H68" stroke="#7293a5" strokeDasharray="1 2" />
      {top.map(({ s, amount }, i) => {
        const h = amount ? Math.max(2, (Math.abs(amount) / max) * 19) : 1
        return (
          <rect
            key={s.id}
            x={i * 5.7}
            y={amount > 0 ? 20 - h : 20}
            rx="1.4"
            width="4"
            height={h}
            fill={amount > 0 ? 'var(--mint)' : amount < 0 ? 'var(--red)' : 'var(--sub)'}
          />
        )
      })}
    </svg>
  )
}

function Weights({ rows }: { rows: Position[] }) {
  let start = 0
  return (
    <svg className="pulse-ring" viewBox="0 0 44 44" fill="none" strokeWidth="5" aria-hidden>
      <circle cx="22" cy="22" r="18" stroke="#214263" />
      {rows.slice(0, 3).map(({ id, weight }, i) => {
        const offset = start
        start += weight
        return (
          <circle
            key={id}
            cx="22"
            cy="22"
            r="18"
            pathLength="100"
            transform="rotate(-90 22 22)"
            stroke={['#67e4ff', '#52a9ff', '#b6a1ff'][i]}
            strokeDasharray={`${weight} 100`}
            strokeDashoffset={-offset}
          />
        )
      })}
    </svg>
  )
}

export function Pulse({
  stats,
  plan,
  hidden,
  open,
  reviews,
  stress,
  discover,
  source,
}: {
  stats: Analysis
  plan: Agenda
  hidden: boolean
  open: Open
  reviews: () => void
  stress: (sector: string) => void
  discover: () => void
  source: string
}) {
  const [panel, setPanel] = useState<'moves' | 'risk'>()
  const { day, ranked, sectors, net, moves } = pulse(stats)
  if (!moves.length) return null
  const period = day ? 'Seduta riportata' : 'Dal carico'
  const count = Math.min(moves.length, 3)
  const lead = plan.items[0]
  const heading = plan.active
    ? `${plan.active} ${plan.active === 1 ? 'avviso' : 'avvisi'}`
    : plan.upcoming
      ? `${plan.upcoming} in settimana`
      : plan.missing
        ? `${plan.missing} da completare`
        : 'In ordine'
  const risk = panel === 'risk'
  return (
    <>
      <section className="pulse" aria-label="Priorità del portafoglio">
        <button onClick={() => setPanel('moves')}>
          <span>
            <small>{day ? period : 'In utile dal carico'}</small>
            <strong className={day ? tone(net) : ''}>
              {day
                ? hidden
                  ? '•••'
                  : `${signed(net)} €`
                : `${moves.filter((m) => m.amount > 0).length} su ${moves.length}`}
            </strong>
          </span>
          <Bars moves={moves} />
        </button>
        <button onClick={() => setPanel('risk')}>
          <span>
            <small>{count === 1 ? 'Prima posizione' : `Prime ${count} posizioni`}</small>
            <strong>{fmt(stats.top, 1)}%</strong>
          </span>
          <Weights rows={stats.rows} />
        </button>
        <button onClick={reviews}>
          <span>
            <small>Agenda tesi{lead && ` · ${lead.s.symbol}`}</small>
            <strong>{heading}</strong>
          </span>
          <CalendarClock aria-hidden />
        </button>
        <button onClick={discover}>
          <span>
            <small>{source}</small>
            <strong>
              Opportunità <ArrowUpRight size={16} />
            </strong>
          </span>
          <ScanSearch aria-hidden />
        </button>
      </section>
      {panel && (
        <Modal
          title={risk ? 'Concentrazione per settore' : `Contributi · ${period.toLowerCase()}`}
          onClose={() => setPanel(undefined)}
        >
          <div className="pulse-detail">
            {risk ? (
              <>
                <p>
                  Peso di ogni settore e impatto sul totale se scendesse del 10%, a cambio invariato. Tocca un
                  settore per simulare altre variazioni.
                </p>
                {sectors.map(([name, weight]) => (
                  <button key={name} onClick={() => stress(name)}>
                    <span>
                      {name}
                      <small>{fmt(weight, 1)}% del portafoglio</small>
                      <i style={{ width: `${weight}%` }} />
                    </span>
                    <strong className="red">{signed(-weight / 10)}%</strong>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </>
            ) : (
              <>
                <p>
                  {day
                    ? 'Importi della seduta riportata, non necessariamente quella odierna.'
                    : 'Seduta incompleta: tutti i contributi sono calcolati dal carico, a cambio costante.'}{' '}
                  Le barre in Panoramica rappresentano fino a 12 titoli in ordine di peso. Qui sono ordinati
                  per impatto assoluto.
                </p>
                {ranked.map(({ s, amount }) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setPanel(undefined)
                      open(s)
                    }}
                  >
                    <span>
                      {s.name}
                      <small>
                        {s.id} · Peso {fmt(s.weight, 1)}%
                      </small>
                      <i
                        className={tone(amount)}
                        style={{ width: `${(Math.abs(amount) / (Math.abs(ranked[0].amount) || 1)) * 100}%` }}
                      />
                    </span>
                    <strong className={tone(amount)}>{hidden ? '•••' : `${signed(amount)} €`}</strong>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
