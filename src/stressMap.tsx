import { memo, useMemo, type CSSProperties, type PointerEvent } from 'react'
import { Hand, MoveHorizontal, MoveVertical, RotateCcw } from 'lucide-react'
import { fmt, pct, signed, tone, type Analysis } from './book'
import { stressGrid, stressPoint } from './stressGrid'
import './stressMap.css'

type Props = {
  stats: Analysis
  sector: string
  shock: number
  usd: number
  impact: number
  onMove: (shock: number, usd: number) => void
}

const presets = [
  { name: 'Ribasso', shock: -25, usd: -10 },
  { name: 'USD forte', shock: 0, usd: 15 },
  { name: 'Rialzo', shock: 20, usd: 5 },
]
const shift = (value: number) => `${value > 0 ? '+' : ''}${fmt(value, Number.isInteger(value) ? 0 : 1)}%`
const path = (points: number[][]) => points.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(' ')

// Only the crosshair and readouts need to change while dragging.
const Contours = memo(function Contours({ grid }: { grid: ReturnType<typeof stressGrid> }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {grid?.bands.map(({ level, line, edges }) => {
        const curve = `M${path(line)}`
        return (
          <g key={level} className={level < 0 ? 'red' : 'green'}>
            <path fill="currentColor" opacity=".046" d={`${curve} ${path(edges)}Z`} />
            {Math.round(level / grid.step) % 3 === 0 && (
              <path d={curve} stroke="currentColor" strokeOpacity=".52" fill="none" />
            )}
          </g>
        )
      })}
      <path d="M50 0V100M0 50H100" stroke="#d3f0ff88" strokeDasharray="3 4" />
      {grid && (
        <g stroke="#edfbff" fill="none">
          <path d={`M${path(grid.zero)}`} strokeWidth="6" opacity=".15" />
          <path d={`M${path(grid.zero)}`} strokeWidth="1.6" />
        </g>
      )}
    </svg>
  )
})

export function StressMap({ stats, sector, shock, usd, impact, onMove }: Props) {
  const grid = useMemo(() => stressGrid(stats.rows, sector), [stats.rows, sector])
  const change = stats.nav ? pct((impact / stats.nav) * 100) : '—'
  const axes = `Prezzi locali ${shift(shock)}, valore del dollaro in EUR ${shift(usd)}`
  const style = { '--x': (shock + 60) / 1.2, '--y': (30 - usd) / 0.6 } as CSSProperties

  function move(event: PointerEvent<HTMLDivElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
    const next = stressPoint(((event.clientX - left) * 100) / width, ((event.clientY - top) * 100) / height)
    if (next.shock !== shock || next.usd !== usd) onMove(next.shock, next.usd)
  }

  return (
    <div className="stress-map" role="group" aria-label="Mappa degli scenari" style={style}>
      <div className="stress-settings">
        <span>
          <MoveVertical size={15} /> USD <b>{shift(usd)}</b>
        </span>
        <span>
          <MoveHorizontal size={15} /> Prezzi <b>{shift(shock)}</b>
        </span>
        <button type="button" title="Azzera prezzi e dollaro" onClick={() => onMove(0, 0)}>
          <RotateCcw size={16} />
        </button>
      </div>
      <output className="stress-impact" aria-label="Impatto sul portafoglio">
        <span className={tone(impact)}>
          <b>{change}</b> {signed(impact)} €
        </span>
      </output>
      <div className="stress-chart">
        <div className="stress-vertical" aria-hidden="true">
          <span>+30%</span>
          <span>0%</span>
          <span>−30%</span>
        </div>
        <div
          className="stress-field"
          role="img"
          aria-label={`${axes}. Usa i cursori sotto la mappa per modificare lo scenario.`}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return
            event.currentTarget.setPointerCapture(event.pointerId)
            move(event)
          }}
          onPointerMove={(event) => {
            if (event.isPrimary && event.currentTarget.hasPointerCapture(event.pointerId)) move(event)
          }}
        >
          <Contours grid={grid} />
          <span className="stress-probe" />
        </div>
        <div className="stress-horizontal" aria-hidden="true">
          <span>−60%</span>
          <span>0%</span>
          <span>+60%</span>
        </div>
      </div>
      <div className="stress-key">
        <span>
          <Hand size={14} /> Tocca o trascina
        </span>
        {grid ? <span className="stress-zero">Pareggio</span> : <span>Nessun impatto</span>}
      </div>
      <div className="stress-presets">
        {presets.map((preset) => (
          <button
            key={preset.name}
            type="button"
            aria-pressed={shock === preset.shock && usd === preset.usd}
            title={`Prezzi ${shift(preset.shock)} · USD ${shift(preset.usd)}`}
            onClick={() => onMove(preset.shock, preset.usd)}
          >
            {preset.name}
          </button>
        ))}
      </div>
    </div>
  )
}
