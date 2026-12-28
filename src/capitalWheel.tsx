import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { fmt, type Position } from './book'
import './capitalWheel.css'

type Props = {
  rows: Position[]
  focus: Position
  anchor?: Position
  select: (id: string) => void
  open: (s: Position) => void
  value: (s: Position) => string
  color: (s: Position) => string
}

const pageSize = 12
const wrap = (n: number, length: number) => ((n % length) + length) % length
const shortest = (angle: number) => wrap(angle + 180, 360) - 180
function direction(e: PointerEvent<HTMLDivElement>) {
  const rect = e.currentTarget.getBoundingClientRect()
  const x = e.clientX - rect.left - rect.width / 2
  const y = e.clientY - rect.top - rect.height / 2
  return Math.hypot(x, y) < rect.width * 0.15 ? null : (Math.atan2(y, x) * 180) / Math.PI
}

export function CapitalWheel({ rows, focus, anchor, select, open, value, color }: Props) {
  const index = rows.indexOf(focus)
  const start = index - (index % pageSize)
  const ring = rows.slice(start, start + pageSize)
  const step = 360 / ring.length
  const target = -(index - start) * step
  const [turn, rotate] = useState(target)
  const [moving, drag] = useState(false)
  const gesture = useRef<{ id: number; last: number; angle: number; moved: boolean } | undefined>(undefined)
  // Keep the shortest route across the 12 o'clock seam, including when prices reorder the book.
  const angle = moving ? turn : turn + shortest(target - turn)

  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary) return
    gesture.current = undefined
    if (ring.length < 2) return
    const last = direction(e)
    if (last != null) gesture.current = { id: e.pointerId, last, angle, moved: false }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId || !e.buttons) return
    const current = direction(e)
    if (current == null) return
    const delta = shortest(current - g.last)
    if (!g.moved && Math.abs(delta) < 3) return
    if (!g.moved) {
      e.currentTarget.setPointerCapture(e.pointerId)
      g.moved = true
      drag(true)
    }
    g.angle += delta
    g.last = current
    rotate(g.angle)
    const next = ring[wrap(Math.round(-g.angle / step), ring.length)]
    if (next !== focus && next !== anchor) select(next.id)
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id === e.pointerId) drag(false)
  }
  function jump(amount: number) {
    let next = rows[wrap(index + amount, rows.length)]
    if (next === anchor) next = rows[wrap(rows.indexOf(next) + Math.sign(amount), rows.length)]
    rotate(angle)
    select(next.id)
  }
  const single = rows.length - (anchor ? 1 : 0) === 1
  return (
    <div className="capital-wheel">
      <div
        className={`wheel-stage${moving ? ' turning' : ''}`}
        role="group"
        aria-label="Orbite del portafoglio"
        onPointerDown={begin}
        onPointerMove={move}
        onPointerCancel={finish}
        onPointerUp={finish}
        onClickCapture={(e) => {
          if (e.detail && gesture.current?.moved) e.stopPropagation()
        }}
        onKeyDown={(e) => {
          if (!single && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault()
            jump(e.key === 'ArrowRight' ? 1 : -1)
          }
        }}
      >
        <svg viewBox="-180 -180 360 360" fill="none" aria-hidden="true">
          <defs>
            <radialGradient id="wheel-core">
              <stop stopColor="#113e59" />
              <stop offset=".84" stopColor="#062037" />
              <stop offset="1" stopColor="#0e5166" />
            </radialGradient>
          </defs>
          <g stroke="#397b99">
            <circle r="170" strokeDasharray="1 4.34" strokeWidth="4" />
            <circle r="161" opacity=".4" />
            <circle r="141" strokeDasharray="2 4" />
            <circle r="110" opacity=".55" />
            <circle r="96" pathLength="120" strokeDasharray=".18 .82" strokeWidth="6" />
            <circle r="75" strokeDasharray="34 5 4 5" />
          </g>
          <g className="wheel-rotor" style={{ transform: `rotate(${angle}deg)` }}>
            {ring.map((s, i) => (
              <g key={s.id} transform={`rotate(${i * step})`} stroke={s === anchor ? '#ffce80' : color(s)}>
                <path
                  className={s === focus ? 'wheel-stream' : ''}
                  opacity={s === focus ? 1 : 0.48}
                  d="M0 -119 C0 -95 -28 -102 -28 -73"
                  strokeWidth={s === focus ? 2.5 : 1}
                />
                <circle cy="-140" r="32" opacity=".25" strokeDasharray="1 3" />
                <circle
                  cy="-140"
                  r="31"
                  pathLength="100"
                  strokeDasharray={`${s.weight} 100`}
                  strokeWidth="3"
                />
              </g>
            ))}
          </g>
          <circle r="68" fill="url(#wheel-core)" stroke="#478ba7" />
          <circle r="83" stroke="#143954" strokeWidth="7" />
          <circle
            className="wheel-weight"
            r="83"
            pathLength="100"
            transform="rotate(-90)"
            stroke="var(--cyan)"
            strokeDasharray={`${focus.weight} 100`}
            strokeWidth="7"
          />
          <path d="M-5 -179 H5 L0 -173Z" fill="var(--cyan)" />
        </svg>
        {ring.map((s, i) => (
          <button
            className={'wheel-node' + (s === anchor ? ' pinned' : '')}
            key={s.id}
            aria-pressed={s === focus}
            aria-label={`${s.symbol} · ${s.name} · ${s.exchange} · ${value(s)}`}
            style={{ '--wheel-angle': `${angle + step * i}deg`, '--signal': color(s) } as CSSProperties}
            onClick={() => {
              rotate(angle)
              select(s.id)
            }}
          >
            <b>{s.symbol}</b>
            <span>{value(s)}</span>
          </button>
        ))}
        <button className="wheel-focus" aria-label={`Apri dossier ${focus.name}`} onClick={() => open(focus)}>
          <small>{focus.exchange}</small>
          <strong>{focus.symbol}</strong>
          <span>Peso {fmt(focus.weight, 1)}%</span>
          <b>
            Dossier <ArrowUpRight size={13} />
          </b>
        </button>
      </div>
      <div className="wheel-controls">
        <button aria-label="Titolo precedente" disabled={single} onClick={() => jump(-1)}>
          <ChevronLeft />
        </button>
        <div aria-live="polite">
          <b>{focus.name}</b>
          <small>
            {index + 1}/{rows.length} · {anchor ? `Confronto con ${anchor.symbol}` : focus.sector}
          </small>
        </div>
        <button aria-label="Titolo successivo" disabled={single} onClick={() => jump(1)}>
          <ChevronRight />
        </button>
      </div>
      <small className="map-tip">
        {rows.length > pageSize
          ? `Titoli ${start + 1}–${start + ring.length} · usa le frecce per continuare`
          : 'Ruota l’anello o tocca un titolo · archi proporzionali al peso'}
      </small>
    </div>
  )
}
