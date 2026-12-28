import { useEffect, useEffectEvent, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Zap } from 'lucide-react'
import { fmt, pct, signed, stress, tone, total, type Analysis, type Position } from './book'
import './shockFlow.css'

type Props = {
  stats: Analysis
  sector: string
  shock: number
  usd: number
  onMove: (price: number, dollar: number) => void
  open: (s: Position) => void
}

const pageSize = 5
const shift = (n: number) => `${n > 0 ? '+' : ''}${fmt(n, Number.isInteger(n) ? 0 : 1)}%`
const scale = (n: number, progress: number) =>
  progress === 100 ? n : (Math.sign(n) * Math.round((Math.abs(n) * progress) / 50)) / 2 || 0

function Branch({
  row,
  y,
  sector,
  shock,
  usd,
  max,
}: Pick<Props, 'sector' | 'shock' | 'usd'> & {
  row: Position & { impact: number }
  y: number
  max: number
}) {
  const price = sector === 'Tutti' || sector === row.sector
  const dollar = row.currency === 'USD'
  const width = 1.5 + 7 * Math.sqrt(Math.abs(row.impact) / (max || 1))
  const stream = `M72 ${y}H100`
  return (
    <g fill="none" className={tone(row.impact)}>
      {[
        { show: price, active: shock, color: 'var(--sf-price)', start: 25 },
        { show: dollar, active: usd, color: 'var(--sf-usd)', start: 75 },
      ].map(({ show, active, start, color }) => {
        if (!show) return null
        const path = `M0 ${start}C36 ${start} 39 ${y} 72 ${y}`
        return (
          <g key={start} stroke={color} opacity={active ? 1 : 0.22}>
            <path d={path} strokeWidth="8" opacity=".09" />
            <path d={path} strokeWidth="1.6" opacity=".7" />
            {!!active && <path className="sf-pulse" d={path} pathLength="100" strokeWidth="2.4" />}
          </g>
        )
      })}
      <path d={stream} stroke="currentColor" strokeWidth={width + 6} opacity=".12" />
      <path d={stream} stroke="currentColor" strokeWidth={width} opacity=".8" />
      <path d={stream} stroke="#fff" strokeWidth=".8" opacity=".8" />
    </g>
  )
}

export function ShockFlow({ stats, sector, shock, usd, onMove, open }: Props) {
  const [page, setPage] = useState(0)
  const initial = { sector, shock, usd, progress: 100, playing: false }
  const [track, setTrack] = useState(initial)
  const { progress, playing } = track
  // A move on the map or either external slider becomes the new full-strength scenario.
  if (
    track.sector !== sector ||
    scale(track.shock, progress) !== shock ||
    scale(track.usd, progress) !== usd
  ) {
    setTrack(initial)
    setPage(0)
  }

  function seek(next: number, run = false) {
    setTrack({ ...track, progress: next, playing: run && next < 100 })
    onMove(scale(track.shock, next), scale(track.usd, next))
  }
  const advance = useEffectEvent(() => {
    if (playing) seek(Math.min(progress + 2, 100), true)
  })
  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(advance, 50)
    return () => window.clearInterval(id)
  }, [playing])

  if (!stats.rows.length) return null
  // Keep destinations in their final order even when the two shocks partly offset one another.
  const final = stress(stats.rows, sector, track.shock, track.usd).sort(
    (a, b) => Math.abs(b.impact) - Math.abs(a.impact),
  )
  const rows = progress === 100 ? final : stress(final, sector, shock, usd)
  const impact = total(rows.map((s) => s.impact).sort((a, b) => Math.abs(b) - Math.abs(a)))
  const max = Math.max(...final.map((s) => Math.abs(s.impact)), ...rows.map((s) => Math.abs(s.impact)))
  const pages = Math.ceil(rows.length / pageSize)
  const current = Math.min(page, pages - 1)
  const start = current * pageSize
  const visible = rows.slice(start, start + pageSize)
  const enabled = !!(track.shock || track.usd)
  return (
    <section className="panel shock-flow" aria-label="Propagazione dello shock" data-playing={playing}>
      <div className="sf-console">
        <h2>
          <Zap size={17} aria-hidden="true" /> Propagazione
        </h2>
        <small>Impatto totale · Prezzi: {sector} · Cambio: USD</small>
        <div className={'sf-impact ' + tone(impact)}>
          <strong>{signed(impact)} €</strong>
          {stats.nav > 0 && <span>{pct((impact / stats.nav) * 100)}</span>}
        </div>
        <div className="sf-playback">
          <button
            type="button"
            disabled={!enabled}
            aria-label={playing ? 'Pausa' : progress === 100 ? 'Riproduci shock' : 'Riprendi shock'}
            onClick={() => seek(progress === 100 ? 0 : progress, !playing)}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <input
            type="range"
            min="0"
            max="100"
            aria-label="Intensità dello shock"
            aria-valuetext={`${progress}% dello scenario`}
            value={progress}
            disabled={!enabled}
            onChange={(e) => seek(+e.target.value)}
          />
          <b>{progress}%</b>
        </div>
        <small>
          {enabled
            ? `A piena intensità: prezzi ${shift(track.shock)} · USD ${shift(track.usd)}`
            : 'Imposta uno shock nello stress test per riprodurlo.'}
        </small>
      </div>
      <div className="sf-chart">
        <div className="sf-network">
          <div className="sf-inputs">
            <span>
              Prezzi<b>{shift(shock)}</b>
            </span>
            <span>
              USD<b>{shift(usd)}</b>
            </span>
          </div>
          <div className="sf-river" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              {visible.map((row, i) => (
                <Branch
                  key={row.id}
                  {...{ row, sector, shock, usd, max }}
                  y={((i + 0.5) * 100) / visible.length}
                />
              ))}
            </svg>
            {visible.map((row, i) => (
              <i
                key={row.id}
                className={tone(row.impact)}
                style={{ top: `${((i + 0.5) * 100) / visible.length}%` }}
              />
            ))}
          </div>
          <div className="sf-nodes">
            {visible.map((row) => (
              <button
                key={row.id}
                type="button"
                aria-label={`Apri ${row.symbol} · ${row.exchange}, impatto ${signed(row.impact)} €`}
                onClick={() => {
                  if (playing) seek(progress)
                  open(row)
                }}
              >
                <b>{row.symbol}</b>
                <span className={tone(row.impact)}>{signed(row.impact)} €</span>
              </button>
            ))}
          </div>
        </div>
        <div className="sf-key">
          <small>Spessore: impatto assoluto in €</small>
          {pages > 1 && (
            <div>
              <button
                type="button"
                aria-label="Titoli precedenti"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft size={17} />
              </button>
              <span aria-live="polite">
                {start + 1}–{start + visible.length} / {rows.length}
              </span>
              <button
                type="button"
                aria-label="Titoli successivi"
                disabled={current === pages - 1}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
