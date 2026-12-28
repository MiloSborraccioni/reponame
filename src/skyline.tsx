import { useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ArrowUpRight, Building2, ChevronDown, ChevronLeft, ChevronRight, MoveHorizontal } from 'lucide-react'
import { eur, fmt, signed, tone, type Analysis, type Position } from './book'
import { districtSize, skylineLayout, type SkylineMetric } from './skylineModel'
import './skyline.css'

const diamond = 'M0 -15 26 0 0 15 -26 0Z'
const slab = 'M12 198 172 106H248L408 198 248 290H172Z'
const colors = ['#55ffdf', '#43defd', '#50edbb', '#72bcff']
const light = (s: Position, i: number) =>
  s.pl < 0 ? '#ff8197' : s.pl === 0 ? '#b6cadd' : colors[i % colors.length]

function Ground({ id }: { id: string }) {
  return (
    <>
      <defs>
        <pattern id={`${id}-grid`} width="76" height="44" patternUnits="userSpaceOnUse" x="20">
          <path d="M0 0 76 44M0 44 76 0" stroke="#529ab5" strokeWidth=".7" />
          <path d="M0 22 38 0 76 22 38 44Z" stroke="#4987ab" strokeWidth=".4" />
          <path d="M35 22h6m-3 -3v6" stroke="#8eeaff" />
        </pattern>
        <pattern id={`${id}-glass`} width="26" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 0V24M5 0V24M10 0V24M15 0V24M20 0V24M25 0V24" stroke="#021627" />
          <path d="M0 0H26M0 6H26M0 12H26M0 18H26M0 24H26" stroke="#021627" strokeWidth="2" />
          <path d="M1 3h3m7 0h8M6 9h3m12 0h3M1 15h8m7 0h3M11 21h3" stroke="#dcffff" />
        </pattern>
        <linearGradient id={`${id}-shade`} x2="0" y2="1">
          <stop stopColor="#032644" stopOpacity=".04" />
          <stop offset=".62" stopColor="#041937" stopOpacity=".6" />
          <stop offset="1" stopColor="#021228" stopOpacity=".96" />
        </linearGradient>
        <radialGradient id={`${id}-halo`}>
          <stop stopColor="#c5ffff" stopOpacity=".8" />
          <stop offset=".3" stopColor="#2efaff" stopOpacity=".36" />
          <stop offset="1" stopColor="#00deff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g fill="none">
        <path d="M-120 125H540V333H-120Z" fill={`url(#${id}-grid)`} opacity=".18" />
        <path d={slab} transform="translate(0 10)" fill="#04101f" stroke="#39688c" />
        <path
          d={slab}
          transform="translate(0 6)"
          fill="#082236"
          stroke="#20bfe2"
          strokeDasharray="2 5 19 3"
        />
        <path d={slab} transform="translate(0 3)" fill="#092f43" stroke="#386483" />
        <path d={slab} fill="#0b2942" stroke="#84e7ff" />
        <path d={slab} fill={`url(#${id}-grid)`} opacity=".8" />
        <path d="M20 198 172 286H248L400 198M210 88 400 198M20 198 210 88" stroke="#44eeff" opacity=".42" />
        <path
          className="skyline-traffic"
          d="M20 198 172 286H248L400 198M58 220 248 110M362 220 172 110M96 242 286 132M324 242 134 132"
          stroke="#c1ffff"
          strokeDasharray="2 7 11 73"
          strokeWidth="1.7"
        />
        <ellipse cx="210" cy="256" rx="152" ry="37" fill={`url(#${id}-halo)`} opacity=".55" />
      </g>
    </>
  )
}

type Lot = ReturnType<typeof skylineLayout>['towers'][number]

function Tower({ lot, rank, active, id }: { lot: Lot; rank: number; active: boolean; id: string }) {
  const { x, y, height, stock } = lot
  const glass = rank % 3 === 1
  return (
    <g
      transform={`translate(${x} ${y})`}
      color={light(stock, rank)}
      data-lot={stock.id}
      className={active ? 'skyline-tower lit' : 'skyline-tower'}
    >
      <path
        d={diamond}
        transform="translate(0 4) scale(1.33)"
        fill="#051727"
        stroke="currentColor"
        strokeOpacity=".6"
      />
      <path d={diamond} transform="scale(1.16)" fill="#12445b" stroke="currentColor" />
      <path d="M-26 0 0 15 26 0V5L0 20 -26 5Z" fill="#031321" stroke="currentColor" strokeWidth=".7" />
      <g className="skyline-rise" style={{ animationDelay: `${rank * 37}ms` }} pointerEvents="none">
        <g transform={`translate(0 ${-height})`}>
          {active && <ellipse pointerEvents="none" rx="92" ry="68" fill={`url(#${id}-halo)`} />}
          {height > 0 && (
            <>
              {[-1, 1].map((side) => (
                <g key={side} transform={`matrix(${side} -.577 0 1 0 15)`}>
                  <rect width="26" height={height} fill="#061d33" />
                  <rect width="26" height={height} fill="currentColor" opacity={side < 0 ? 0.85 : 0.42} />
                  <rect width="26" height={height} fill={`url(#${id}-shade)`} />
                  <rect width="26" height={height} fill={`url(#${id}-glass)`} opacity={glass ? 0.32 : 0.67} />
                  <path
                    d={glass ? `M6 0v${height}M13 0v${height}M20 0v${height}` : `M22 0v${height}`}
                    stroke="currentColor"
                    strokeWidth={glass ? 1.5 : 1}
                    opacity=".65"
                  />
                  <path d={`M0 0H26V${height}H0Z`} fill="none" stroke="currentColor" strokeOpacity=".8" />
                  {height > 32 && <path d="M0 5H26M0 8H26" stroke="#d9ffff" opacity=".7" />}
                </g>
              ))}
              <path d={`M0 15v${height}`} stroke="#d5ffff" strokeWidth="1.3" />
            </>
          )}
          <path d={diamond} fill="currentColor" stroke="#ecffff" strokeWidth="1.3" />
          <path
            d={diamond}
            transform="scale(.79)"
            fill="#092e47"
            fillOpacity=".75"
            stroke="#fff"
            strokeWidth=".7"
          />
          {height > 46 && <path d="M-14 0 0 8 14 0V-6L0 2 -14 -6Z" fill="#052a45" stroke="currentColor" />}
          <g transform={`translate(0 ${height > 46 ? -6 : -1})`}>
            <path d={diamond} transform="scale(.54)" fill="currentColor" />
            <path d={diamond} transform="scale(.4)" fill="#071d37" fillOpacity=".52" />
            {glass && height > 60 && (
              <>
                <path d="M0 0V-16M5 0V-9" stroke="#c2fbff" />
                <circle cy="-16" r="2" fill="#ffb883" />
              </>
            )}
          </g>
          {active && <circle r="4" fill="white" />}
        </g>
      </g>
      {/* Keep the hit silhouette at its final size throughout the rise. */}
      <path d={`M-26 0v${-height}l26 -15 26 15V0L0 15Z`} fill="transparent" />
    </g>
  )
}

export function Skyline({ stats, open }: { stats: Analysis; open: (s: Position) => void }) {
  const id = useId()
  const [metric, setMetric] = useState<SkylineMetric>('weight')
  const [selected, select] = useState<string>()
  const drag = useRef<{ id: number; x: number; moving: boolean } | null>(null)
  const { ranked, towers, index, start } = useMemo(
    () => skylineLayout(stats.rows, metric, selected),
    [stats.rows, metric, selected],
  )
  const focus = ranked[index]
  if (!focus) return null
  const lot = towers[index - start]
  const count = ranked.length
  const weight = `${fmt(focus.weight, 2)}%`
  const pl = `${signed(focus.pl)} €`
  const badge = metric === 'weight' ? `${fmt(focus.weight, 1)}%` : `${fmt(focus.pl, 0)} €`
  const label = focus.symbol.length + badge.length <= 13 ? `${focus.symbol}  ${badge}` : focus.symbol
  const labelX = Math.max(84, Math.min(336, lot.x))
  const jump = (n: number) => select(ranked[(index + n + count) % count].id)

  function pick(e: PointerEvent<HTMLDivElement>) {
    const tower = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-lot]')
    const key = tower?.getAttribute('data-lot')
    if (tower && key && e.currentTarget.contains(tower)) return select(key)
    // Keep scrubbing through the gaps and the sky above shorter towers.
    if (!drag.current?.moving) return
    const box = e.currentTarget.querySelector('svg')!.getBoundingClientRect()
    const x = ((e.clientX - box.left) * 420) / box.width
    const y = ((e.clientY - box.top) * 316) / box.height
    const distance = (t: Lot) => Math.hypot(t.x - x, Math.max(0, t.y - t.height - y, y - t.y))
    select(towers.reduce((a, b) => (distance(a) < distance(b) ? a : b)).stock.id)
  }
  return (
    <section className="skyline" aria-label="Skyline del portafoglio">
      <div className="skyline-head">
        <h2>
          <Building2 size={19} aria-hidden /> Skyline
        </h2>
        <div role="group" aria-label="Altezza delle torri">
          <button aria-pressed={metric === 'weight'} onClick={() => setMetric('weight')}>
            Peso
          </button>
          <button aria-pressed={metric === 'pl'} onClick={() => setMetric('pl')}>
            P/L assoluto
          </button>
        </div>
      </div>
      <div
        className="skyline-scene"
        role="slider"
        tabIndex={0}
        aria-label="Titolo in evidenza"
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={index + 1}
        aria-valuetext={`${focus.name}, peso ${weight}, P/L ${pl}`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') jump(1)
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') jump(-1)
          else if (e.key === 'Home') select(ranked[0].id)
          else if (e.key === 'End') select(ranked[count - 1].id)
          else if (e.key === 'Enter') open(focus)
          else return
          e.preventDefault()
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          drag.current = { id: e.pointerId, x: e.clientX, moving: false }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const g = drag.current
          if (!g || g.id !== e.pointerId) return
          if (Math.abs(e.clientX - g.x) > 5) g.moving = true
          if (g.moving) pick(e)
        }}
        onPointerUp={(e) => {
          if (drag.current?.id === e.pointerId) {
            pick(e)
            drag.current = null
          }
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <svg viewBox="0 0 420 316" aria-hidden="true">
          <Ground id={id} />
          {towers.map((t, i) => (
            <Tower key={`${metric}:${t.stock.id}`} lot={t} rank={i} active={t === lot} id={id} />
          ))}
          <g
            key={metric}
            className="skyline-badge"
            transform={`translate(${labelX} ${lot.y - lot.height})`}
            pointerEvents="none"
          >
            <path d={`M0 -20 ${lot.x - labelX} 0`} stroke="white" strokeWidth="1.5" />
            <rect x="-76" y="-49" width="152" height="29" rx="6" fill="#dcfeff" />
            <text
              y="-29"
              textAnchor="middle"
              fill="#032039"
              fontFamily="var(--mono)"
              fontSize={label.length > 14 ? 14 : 16}
              fontWeight="600"
            >
              {label}
            </text>
          </g>
        </svg>
        <span>
          <MoveHorizontal size={15} /> Tocca o trascina
        </span>
        <span>
          {count > districtSize
            ? `${start + 1}–${start + towers.length} / ${count}`
            : `${index + 1} / ${count}`}
        </span>
      </div>
      <div className="skyline-focus">
        <div className="skyline-nav">
          <button aria-label="Titolo precedente" disabled={count === 1} onClick={() => jump(-1)}>
            <ChevronLeft size={19} />
          </button>
          <label>
            <b>{focus.name}</b>
            <small>
              {focus.exchange} · {focus.symbol}
            </small>
            <ChevronDown size={16} />
            <select aria-label="Seleziona titolo" value={focus.id} onChange={(e) => select(e.target.value)}>
              {ranked.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.symbol} · {s.exchange}
                </option>
              ))}
            </select>
          </label>
          <button aria-label="Titolo successivo" disabled={count === 1} onClick={() => jump(1)}>
            <ChevronRight size={19} />
          </button>
        </div>
        <dl aria-live="polite" aria-atomic="true">
          <div>
            <dt>Valore</dt>
            <dd>{eur(focus.value)}</dd>
          </div>
          <div>
            <dt>Peso</dt>
            <dd>{weight}</dd>
          </div>
          <div>
            <dt>P/L dal carico</dt>
            <dd className={tone(focus.pl)}>{pl}</dd>
          </div>
        </dl>
        <div className="skyline-foot">
          <small>
            <span>Utile</span>
            <span>Perdita</span>
          </small>
          <button onClick={() => open(focus)} aria-label={`Apri dossier ${focus.name}`}>
            Dossier <ArrowUpRight size={16} />
          </button>
        </div>
      </div>
    </section>
  )
}
