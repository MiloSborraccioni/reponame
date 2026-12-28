import { useState, type ReactNode } from 'react'
import { Globe2, Scale, ShieldCheck, TrendingUp, Users, XCircle, type LucideIcon } from 'lucide-react'
import { dateLabel, pct, type Book } from './book'
import { percent } from './brief'
import { deskNames, desks, type Desk } from './analystModel'
import type { committeeEvidence, DeskBrief } from './committee'

const icons: Record<Desk, LucideIcon> = {
  committee: Users,
  growth: TrendingUp,
  valuation: Scale,
  risk: ShieldCheck,
  macro: Globe2,
  challenge: XCircle,
}

function EvidenceChart({ chart, bars, signed }: DeskBrief) {
  if (!bars.length) return null
  const values = bars.map((bar) => bar.value)
  const min = signed ? Math.min(0, ...values) : 0
  const max = signed ? Math.max(0, ...values) : 100
  const range = max - min || 1
  const origin = (-min * 100) / range
  return (
    <figure className="cm-chart">
      <figcaption>{chart}</figcaption>
      {bars.map(({ label, value }) => {
        const length = (Math.abs(value) * 100) / range
        return (
          <div className="cm-line" key={label}>
            <span>{label}</span>
            <span className="cm-track" aria-hidden="true">
              <i style={{ left: `${origin}%` }} />
              <b
                className={value < 0 ? 'cm-down' : ''}
                style={{ left: `${value < 0 ? origin - length : origin}%`, width: `${length}%` }}
              />
            </span>
            <strong>{signed ? pct(value) : percent(value)}</strong>
          </div>
        )
      })}
    </figure>
  )
}

export function ModelReferences({
  book,
  desk,
  models,
}: {
  book: Book
  desk: Desk
  models: ReturnType<typeof committeeEvidence>['models']
}) {
  const [expanded, expand] = useState(false)
  if (!models.length) return null
  return (
    <details className="cm-sources" onToggle={(event) => expand(event.currentTarget.open)}>
      <summary>Ipotesi e fonti locali · {models.length}</summary>
      {expanded && (
        <div className="brief-list">
          {models.map(({ id, weight, assumed, required, compressed, gaps }) => {
            const model = book.models![id]
            return (
              <div key={id}>
                <span>
                  {id} · Peso {percent(weight)}
                  <small>
                    {desk === 'growth'
                      ? `EPS annuo: ipotesi ${pct(assumed)} · Implicito ${pct(required)} · Con multiplo −20% ${pct(compressed)}`
                      : `Scarto: prudente ${pct(gaps[0])} · Base ${pct(gaps[1])} · Espansivo ${pct(gaps[2])}`}
                  </small>
                  <small>
                    Valutazioni · {dateLabel(model.date)} · {model.source || 'Fonte non indicata'}
                  </small>
                </span>
              </div>
            )
          })}
        </div>
      )}
    </details>
  )
}

export function CommitteePanel({
  desk,
  select,
  book,
  report,
  children,
}: {
  desk: Desk
  select: (value: Desk) => void
  book: Book
  report: DeskBrief
  children?: ReactNode
}) {
  const [done, setDone] = useState<string[]>([])
  const count = report.checks.filter((item) => done.includes(item)).length
  return (
    <section className="cm-panel panel" aria-label="Comitato di ricerca">
      <div className="cm-heading">
        <div>
          <small>Ricerca locale · {book.demo ? 'Simulazione' : 'Portafoglio'}</small>
          <h2>Comitato di ricerca</h2>
        </div>
        <small>
          Prezzi in archivio · {dateLabel(book.quoteDate ?? book.asOf)}
          {'local' in book && (
            <>
              <br />
              Quotazioni di sessione applicate · date in Mercati
            </>
          )}
          <br />
          Calcolo sul dispositivo · Nessun invio
        </small>
      </div>
      <div className="cm-desks" role="group" aria-label="Scegli una prospettiva">
        {desks.map((id) => {
          const Icon = icons[id]
          return (
            <button key={id} type="button" aria-pressed={desk === id} onClick={() => select(id)}>
              <Icon size={18} />
              {deskNames[id]}
            </button>
          )
        })}
      </div>
      <div className="cm-columns">
        <div className="cm-research">
          <div aria-live="polite" aria-atomic="true">
            <h3>{report.title}</h3>
            <p>{report.finding}</p>
          </div>
          {!!book.stocks.length && <EvidenceChart {...report} />}
          <small>{report.limit}</small>
          {children}
        </div>
        <div className="cm-checks">
          <div className="statusrow">
            <h3>Verifiche</h3>
            <strong aria-live="polite">
              {count} / {report.checks.length}
            </strong>
          </div>
          {report.checks.map((item) => (
            <label className="check" key={item}>
              <input
                type="checkbox"
                checked={done.includes(item)}
                onChange={(event) =>
                  setDone(event.target.checked ? [...done, item] : done.filter((task) => task !== item))
                }
              />
              <span>{item}</span>
            </label>
          ))}
          <small>Spunte temporanee · Solo in questa vista</small>
        </div>
      </div>
    </section>
  )
}

// Only style plain section headings. Never inject model HTML, links or markdown.
export function CommitteeAnswer({ answer }: { answer: string }) {
  return answer.split(/^##[ \t]+(.+)$/gm).map((part, i) => {
    if (!part.trim()) return null
    return i % 2 ? <h3 key={i}>{part.trim()}</h3> : <p key={i}>{part.trim()}</p>
  })
}
