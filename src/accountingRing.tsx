import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { eur, fmt, pct, tone, total, type Analysis } from './book.ts'

const tau = Math.PI * 2
const project = (r: number, angle: number, y = 0) =>
  `${r * Math.cos(angle)} ${r * 0.58 * Math.sin(angle) + y}`
function arc(start: number, end: number) {
  const large = +(end - start > Math.PI)
  return `M${project(204, start)} A204 118.32 0 ${large} 1 ${project(204, end)}
    L${project(113, end)} A113 65.54 0 ${large} 0 ${project(113, start)}Z`
}

export function AccountingRing({ analysis }: { analysis: Analysis }) {
  const [id, select] = useState('')
  const sorted = [...analysis.rows].sort((a, b) => Math.abs(b.pl) - Math.abs(a.pl))
  const sum = total(sorted.map((s) => Math.abs(s.pl)))
  if (!sum || !Number.isFinite(sum)) return <p>Nessun contributo aperto da rappresentare.</p>
  const index = Math.max(
    0,
    sorted.findIndex((s) => s.id === id),
  )
  const stock = sorted[index]
  // The front-most slice is the selected position. Depth layers are
  // painted back to front, then capped with the common face.
  let angle =
    Math.PI / 2 -
    (tau * (total(sorted.slice(0, index).map((s) => Math.abs(s.pl))) + Math.abs(stock.pl) / 2)) / sum
  const slices = sorted
    .map((s, i) => {
      const start = angle
      const span = (tau * Math.abs(s.pl)) / sum
      angle += span
      const gap = Math.min(0.009, span * 0.08)
      const color =
        s.pl > 0 ? ['#79ffe1', '#29d2be', '#4fecd0', '#27a7ad'] : ['#ff9e94', '#fe738b', '#eb6781']
      return {
        id: s.id,
        path: arc(start + gap, angle - gap),
        color: color[i % color.length],
        selected: i === index,
        title: `${s.id} · ${eur(s.pl)}`,
      }
    })
    .filter((_, i) => sorted[i].pl !== 0)
  const step = (delta: number) => select(sorted[(index + delta + sorted.length) % sorted.length].id)
  return (
    <div className="ac-orbit">
      <svg viewBox="-235 -148 470 308" aria-hidden>
        {[-1, 1].map((sign) => (
          <path
            key={sign}
            d={`M${sign * 228} 0H${sign * 85} M0 ${sign * 135}V${sign * 58}`}
            stroke="#4f7896"
            strokeDasharray="3 5"
          />
        ))}
        <ellipse rx={219} ry={127} fill="none" stroke="#3d6681" strokeDasharray="1 10" />
        <ellipse cy={23} rx={205} ry={119} fill="#0006" />
        {[24, 20, 16, 12, 8, 4, 0].map((depth) => (
          <g key={depth} transform={`translate(0 ${depth})`}>
            {slices.map((slice) => (
              <path
                key={slice.id}
                d={slice.path}
                transform={slice.selected ? 'translate(0 -9)' : undefined}
                fill={slice.color}
                fillOpacity={depth ? 0.68 : 1}
                stroke={depth ? 'none' : slice.selected ? 'white' : '#091c2f'}
                style={{
                  filter: depth ? `brightness(${0.64 - depth * 0.012})` : undefined,
                  cursor: 'pointer',
                }}
                onClick={() => select(slice.id)}
              >
                <title>{slice.title}</title>
              </path>
            ))}
          </g>
        ))}
        <g textAnchor="middle" fill="#acc7da" fontSize={15} pointerEvents="none">
          <text y={-8}>P/L APERTO</text>
          <text y={21} fontSize={21} fontWeight="600" fill="white">
            {eur(analysis.pl)}
          </text>
        </g>
      </svg>
      <div>
        <div className="ac-switch">
          <button aria-label="Titolo precedente" onClick={() => step(-1)}>
            <ChevronLeft size={18} />
          </button>
          <select
            aria-label="Contributo per titolo"
            value={stock.id}
            onChange={(e) => select(e.target.value)}
          >
            {sorted.map((s) => (
              <option key={s.id}>{s.id}</option>
            ))}
          </select>
          <button aria-label="Titolo successivo" onClick={() => step(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div aria-live="polite">
          <small>{stock.name}</small>
          <strong className={tone(stock.pl)}>{eur(stock.pl)}</strong>
          <p>
            {pct(stock.ret)} sul carico · {fmt((100 * Math.abs(stock.pl)) / sum, 1)}% dei movimenti assoluti
            di P/L
          </p>
        </div>
      </div>
    </div>
  )
}
