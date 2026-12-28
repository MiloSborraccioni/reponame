import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { dateLabel, eur, fmt, pct, type Analysis, type Position } from './book'
import type { Session } from './sessionDesk'
import { heatLevel, mapView, squarify, tileLabels, type Period } from './positionsMapModel'
import './positionsMap.css'

type Props = {
  stats: Analysis
  session: Session
  open: (s: Position) => void
  hidden: boolean
  showSession: () => void
}

const periods: Period[] = ['Seduta', 'Dal carico']
const variation = (value: number | null) => (value === null ? 'n.d.' : pct(value))
const weight = (s: Position) => (s.weight > 0 && s.weight < 0.005 ? '<0,01%' : `${fmt(s.weight)}%`)

function Tiles({
  rows,
  view,
  focus,
  select,
  open,
}: {
  rows: Position[]
  view: ReturnType<typeof mapView>
  focus: Position
  select: (id: string) => void
  open: Props['open']
}) {
  const group = useId()
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 640, height: 216 })
  useLayoutEffect(() => {
    const element = ref.current!
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const tiles = useMemo(() => squarify(rows, size.width, size.height), [rows, size])
  return (
    <div
      className="pm-tiles"
      ref={ref}
      role="radiogroup"
      aria-label={`Area per peso, colore per variazione: ${view.period}. Frecce per selezionare, Invio per il dossier.`}
    >
      {!tiles.length && <span>Pesi non disponibili</span>}
      {tiles.map(({ position: s, x, y, width, height }) => {
        const value = view.change(s)
        const text = variation(value)
        const label = tileLabels({ width, height }, s.symbol, text)
        const description = `${s.symbol} · ${s.exchange} · ${s.name} · Peso ${weight(s)} · ${view.period}: ${text}`
        const fontSize = Math.max(
          11,
          Math.min(
            23,
            height / 2.8,
            (width - 8) / Math.max(s.symbol.length, label === 'both' ? text.length * 0.57 : 1),
          ),
        )
        return (
          <label
            className="pm-tile"
            key={s.id}
            data-position={s.id}
            data-heat={heatLevel(value, view.period)}
            title={description}
            style={{
              left: `${(100 * x) / size.width}%`,
              top: `${(100 * y) / size.height}%`,
              width: `${(100 * width) / size.width}%`,
              height: `${(100 * height) / size.height}%`,
              fontSize,
            }}
          >
            <input
              type="radio"
              name={group}
              aria-label={description}
              checked={focus.id === s.id}
              onChange={() => select(s.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  open(s)
                }
              }}
            />
            {label !== 'none' && <b>{s.symbol}</b>}
            {label === 'both' && <span>{text}</span>}
          </label>
        )
      })}
    </div>
  )
}

export function PositionsMap({ stats, session, open, hidden, showSession }: Props) {
  const [selected, select] = useState<string>()
  const [preference, setPreference] = useState<Period>()
  const { rows } = stats
  const focus = rows.find((s) => s.id === selected) ?? rows[0]
  if (!focus) return null
  const view = mapView(rows, session.moves, preference)
  const { period, coverage, change } = view
  const value = change(focus)
  const missing = rows.some((s) => change(s) === null)
  const sessionInfo = !coverage
    ? 'Seduta n.d.'
    : session.demo
      ? 'Simulazione'
      : session.date
        ? `Seduta ${coverage}/${rows.length}`
        : 'Date diverse'
  return (
    <section className="positions-map" aria-label="Mappa posizioni">
      <div className="pm-head">
        <h2>
          Mappa<span> posizioni</span>
        </h2>
        <div className="pm-key">
          <div className="pm-legend">
            Area: peso
            <span
              role="img"
              aria-label={`Colore: variazione ${period.toLowerCase()}, da negativa a positiva`}
            >
              −
              {[-3, -2, -1, 0, 1, 2, 3].map((level) => (
                <i key={level} data-heat={level} />
              ))}
              +
            </span>
            {missing && (
              <span>
                <i data-heat="missing" /> n.d.
              </span>
            )}
          </div>
          <button
            className="pm-session"
            onClick={showSession}
            title={`Dettagli seduta · ${coverage}/${rows.length} variazioni`}
          >
            {sessionInfo}
            {coverage > 0 && session.date && !session.demo && <span> · {dateLabel(session.date)}</span>}
            <ArrowUpRight size={14} aria-hidden />
          </button>
        </div>
        <div className="pm-switch" role="group" aria-label="Variazione mostrata nella mappa">
          {periods.map((p) => (
            <button
              key={p}
              aria-pressed={p === period}
              disabled={p === 'Seduta' && !coverage}
              onClick={() => setPreference(p)}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      <div className="pm-body">
        <Tiles rows={rows} view={view} focus={focus} select={select} open={open} />
        <div className="pm-detail">
          <label className="pm-picker">
            <span>
              <b>{focus.symbol}</b> {focus.exchange} <ChevronDown size={15} aria-hidden />
            </span>
            <small>{focus.name}</small>
            <select aria-label="Seleziona titolo" value={focus.id} onChange={(e) => select(e.target.value)}>
              {rows.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.symbol} · {s.exchange} · {s.name} · {weight(s)}
                </option>
              ))}
            </select>
          </label>
          <dl aria-live="polite" aria-atomic="true">
            <div>
              <dt>Valore</dt>
              <dd>{hidden ? '•••' : eur(focus.value)}</dd>
            </div>
            <div>
              <dt>Peso</dt>
              <dd>{weight(focus)}</dd>
            </div>
            <div>
              <dt>{period}</dt>
              <dd data-sign={value === null ? 'missing' : Math.sign(value)}>{variation(value)}</dd>
            </div>
          </dl>
          <button className="pm-open" onClick={() => open(focus)} aria-label={`Apri dossier ${focus.name}`}>
            Dossier <ArrowUpRight size={16} aria-hidden />
          </button>
        </div>
      </div>
    </section>
  )
}
