import { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { dateLabel, fmt, pct, signed, tone } from './book'
import type ecb from './ecb.json'
import type { Check } from './macroRecovery'
import { Spark } from './visuals'

type Props = { series: typeof ecb; checks: Check[]; go: (key: string) => void }

export function MacroStrip({ series, checks, go }: Props) {
  const track = useRef<HTMLDivElement>(null)
  function step(direction: number) {
    const rail = track.current
    const width = rail?.firstElementChild?.getBoundingClientRect().width
    if (!rail || !width) return
    const last = Math.round((rail.scrollWidth - rail.clientWidth) / width)
    const next = Math.round(rail.scrollLeft / width) + direction
    rail.scrollLeft = (next < 0 ? last : next > last ? 0 : next) * width
  }
  return (
    <section className="tape" aria-label="Indicatori BCE">
      <div className="wrap">
        <button aria-label="Indicatore precedente" onClick={() => step(-1)}>
          <ChevronLeft size={18} />
        </button>
        <div className="signal-track" ref={track}>
          {series.map(({ key, name, points, unit }) => {
            const last = points.at(-1)
            const prior = points.at(-2)
            const rate = unit === '%'
            const delta =
              last && prior && (rate || prior.value !== 0)
                ? (rate ? last.value - prior.value : last.value / prior.value - 1) * 100
                : null
            const check = checks.find((c) => c.label === name && c.date === last?.date)
            const archive = !check || check.via === 'Archivio'
            return (
              <button
                key={key}
                className="signal-cell"
                onClick={() => go(key)}
                title={`${name} · apri la serie BCE · variazione dalla rilevazione precedente`}
              >
                <span className="signal-name">
                  {name}
                  <time dateTime={last?.date}>{last ? dateLabel(last.date) : 'Senza data'}</time>
                </span>
                {delta !== null && <Spark data={points.slice(-24).map((p) => p.value)} up={delta >= 0} />}
                <span className="signal-value">
                  {last ? fmt(last.value, rate ? 2 : 4) + (rate ? '%' : '') : '—'}
                  <small className={delta === null ? '' : tone(delta)}>
                    {delta === null ? '—' : rate ? signed(delta) + ' pb' : pct(delta)}
                  </small>
                </span>
                <span className="signal-via">
                  BCE
                  {archive && <small className="amber">Archivio</small>}
                </span>
              </button>
            )
          })}
        </div>
        <button aria-label="Indicatore successivo" onClick={() => step(1)}>
          <ChevronRight size={18} />
        </button>
      </div>
    </section>
  )
}
