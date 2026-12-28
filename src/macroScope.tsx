import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  AudioLines,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChartNoAxesCombined,
  ExternalLink,
  Layers,
  Pause,
  Pin,
  PinOff,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react'
import { type Analysis, dateLabel, eur, fmt, signed, tone } from './book'
import { AnalystNote } from './analystNote'
import { macroNote } from './portfolioNotes'
import type ecb from './ecb.json'
import { historyTrace, nearestObservation, usdTranslation, type MacroSeries } from './macroHistory'
import './macroScope.css'
import { Relief, reliefLayers, RidgeKeys } from './bceRelief'

type Trace = ReturnType<typeof historyTrace>
type Dot = Trace['dots'][number]
type Props = { series: typeof ecb; stats: Analysis; selected?: string; setSelected: (key: string) => void }
type View = {
  layers: ReturnType<typeof reliefLayers>
  relief: boolean
  setRelief: (value: boolean) => void
  choose: (key: string) => void
}

const month = new Intl.DateTimeFormat('it-IT', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const period = (date: string) =>
  date.length === 7 ? month.format(new Date(date + '-01T00:00Z')) : dateLabel(date)
const quote = (value: number, unit: string) => fmt(value, unit === '%' ? 2 : unit === 'GBP' ? 5 : 4)

function delta(value: number, base: number, unit: string) {
  const change = value - base
  return (
    <b className={tone(change)}>
      {unit === '%' ? `${signed(100 * change)} pb` : `${change > 0 ? '+' : ''}${quote(change, unit)} ${unit}`}
    </b>
  )
}

function context({ key, unit }: MacroSeries, usd: number) {
  if (key.startsWith('FM/'))
    return 'Tasso sui depositi delle banche presso la BCE. Ogni passo indica una variazione, anche a distanza di anni.'
  if (key.startsWith('YC/'))
    return 'Rendimento spot a dieci anni dei titoli di Stato AAA in euro. È un riferimento per i tassi di sconto.'
  if (key.startsWith('HICP/'))
    return 'Variazione annua dei prezzi al consumo armonizzati nell’area euro (IPCA). Ogni dato si riferisce a un mese.'
  if (unit === 'GBP')
    return 'Sterline per euro. La valuta di negoziazione può essere diversa da quella dei ricavi.'
  if (unit === 'CHF') return 'Franchi per euro. Verifica la valuta contabile delle partecipate svizzere.'
  if (unit === 'USD')
    return usd
      ? `A prezzi locali invariati, se il dollaro perde l’1% in euro, l’effetto sui soli titoli in USD è di ${eur(-usd * 0.01)}.`
      : 'Dollari per euro. Se il cambio sale, un dollaro vale meno in euro. Non ci sono titoli in USD in portafoglio.'
}

function TraceChart({
  trace,
  current,
  anchor,
  item,
  seek,
  view,
}: {
  trace: Trace
  current: Dot
  anchor: Dot | null
  item: MacroSeries
  seek: (i: number) => void
  view: View
}) {
  const id = useId()
  const { dots, path, low, high, ticks } = trace
  const { unit, name } = item
  const left = `${current.x}%`
  const top = `${current.y}%`
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  function scrub(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    seek(nearestObservation((e.clientX - rect.left) / rect.width, dots.length))
  }
  return (
    <div
      className={view.relief ? 'ms-plot bce-relief' : 'ms-plot'}
      role="slider"
      tabIndex={0}
      aria-label={`Cronologia ${name}, una rilevazione per passo`}
      aria-valuemin={1}
      aria-valuemax={dots.length}
      aria-valuenow={current.i + 1}
      aria-valuetext={`${period(current.date)}, ${quote(current.value, unit)} ${unit}`}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.focus({ preventScroll: true })
        touchStart.current = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null
        if (!touchStart.current) scrub(e)
      }}
      onPointerMove={(e) => {
        if (!e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        // A vertical swipe to scroll the page must not also select a new observation.
        const start = touchStart.current
        if (start && Math.abs(e.clientX - start.x) < Math.max(5, Math.abs(e.clientY - start.y))) return
        touchStart.current = null
        scrub(e)
      }}
      onPointerUp={(e) => {
        if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e)
      }}
      onKeyDown={(e) => {
        const index = current.i
        const next: Record<string, number> = {
          ArrowLeft: index - 1,
          ArrowDown: index - 1,
          ArrowRight: index + 1,
          ArrowUp: index + 1,
          PageDown: index - 10,
          PageUp: index + 10,
          Home: 0,
          End: dots.length - 1,
        }
        if (next[e.key] == null) return
        e.preventDefault()
        seek(next[e.key])
      }}
    >
      {view.relief ? (
        <Relief layers={view.layers} current={current} anchor={anchor} />
      ) : (
        <>
          {ticks.map((y) => (
            <div className="ms-grid" key={y} style={{ top: `${y}%` }}>
              {Math.abs(y - current.y) > 13 && (
                <span>{quote(high.value - ((y - 10) / 80) * (high.value - low.value), unit)}</span>
              )}
            </div>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={id} x2="0" y2="1" gradientUnits="objectBoundingBox">
                <stop stopColor="#48efff" stopOpacity=".42" />
                <stop offset=".7" stopColor="#1685f8" stopOpacity=".15" />
                <stop offset="1" stopColor="#1685f8" stopOpacity="0" />
              </linearGradient>
              <clipPath id={`${id}-past`}>
                <rect width={current.x} height="100" />
              </clipPath>
            </defs>
            <path d={path} fill="none" stroke="#507492" vectorEffect="non-scaling-stroke" />
            <g clipPath={`url(#${id}-past)`}>
              <path d={`${path}V100H0Z`} fill={`url(#${id})`} />
              <path
                d={path}
                fill="none"
                stroke="var(--cyan)"
                strokeWidth="2.2"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          </svg>
          {anchor && (
            <div className="ms-anchor" style={{ left: `${anchor.x}%` }}>
              <i style={{ top: `${anchor.y}%` }} />
            </div>
          )}
          <div className="ms-needle" style={{ left }} />
          <div className="ms-level" style={{ top }}>
            <span>{quote(current.value, unit)}</span>
          </div>
          <div className="ms-target" style={{ top, left }} />
        </>
      )}
    </div>
  )
}

function Explorer({ item, stats, view }: { item: MacroSeries; stats: Analysis; view: View }) {
  const { key, name, unit, points } = item
  const trace = view.layers[0]
  const { dots, low, high } = trace
  const end = dots.length - 1
  const [index, setIndex] = useState(end)
  const [pin, setPin] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const current = dots[index]
  const previous = dots[index - 1]
  const base = dots[pin ?? 0]
  const impact = unit === 'USD' && stats.usd ? usdTranslation(stats.usd, base.value, current.value) : null
  const options = useMemo(
    () =>
      points.map(({ date, value }, i) => (
        <option key={date} value={i}>
          {period(date)} · {quote(value, unit)} {unit}
        </option>
      )),
    [points, unit],
  )

  function seek(i: number) {
    setPlaying(false)
    setIndex(Math.min(end, Math.max(0, i)))
  }

  useEffect(() => {
    if (!playing || index === end) return
    const timer = window.setTimeout(() => {
      setIndex(index + 1)
      if (index + 1 === end) setPlaying(false)
    }, 540)
    return () => window.clearTimeout(timer)
  }, [index, end, playing])

  return (
    <div className="ms-body">
      <div className="ms-stage">
        <div className="ms-reading">
          <div aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
            <b>{name}</b>
            <span className="ms-sr">{period(current.date)}</span>
            <strong>
              {quote(current.value, unit)} <span>{unit}</span>
            </strong>
          </div>
          <div>
            <label className="ms-date">
              {period(current.date)} <ChevronDown size={14} />
              <select
                aria-label="Vai alla rilevazione"
                value={index}
                onFocus={() => setPlaying(false)}
                onChange={(e) => seek(+e.target.value)}
              >
                {options}
              </select>
            </label>
            <small>
              {previous ? (
                <span title={`Rispetto al dato del ${period(previous.date)}`}>
                  {delta(current.value, previous.value, unit)} vs prec.
                </span>
              ) : (
                'Prima rilevazione'
              )}
            </small>
          </div>
        </div>
        <div className="bce-views" role="group" aria-label="Vista dello storico">
          <button aria-pressed={view.relief} onClick={() => view.setRelief(true)}>
            <Layers size={16} /> Onde
          </button>
          <button aria-pressed={!view.relief} onClick={() => view.setRelief(false)}>
            <ChartNoAxesCombined size={16} /> Grafico
          </button>
        </div>
        <div className="bce-scene">
          <TraceChart
            trace={trace}
            current={current}
            anchor={pin === null ? null : base}
            item={item}
            seek={seek}
            view={view}
          />
          {view.relief && <RidgeKeys layers={view.layers} choose={view.choose} />}
        </div>
        <div className="ms-axis">
          <time dateTime={dots[0].date}>{period(dots[0].date)}</time>
          <span>
            {index + 1} / {dots.length}
          </span>
          <time dateTime={dots[end].date}>{period(dots[end].date)}</time>
        </div>
        {view.relief && (
          <small className="bce-caption">
            Altezze normalizzate per serie (min–max). Le date si riferiscono solo all’onda in primo piano.
          </small>
        )}
        <div className="ms-transport">
          <small>Scorri sul grafico · {dots.length} rilevazioni</small>
          <div role="group" aria-label="Riproduzione dello storico">
            <button aria-label="Prima rilevazione" disabled={!index} onClick={() => seek(0)}>
              <SkipBack size={16} />
            </button>
            <button aria-label="Rilevazione precedente" disabled={!index} onClick={() => seek(index - 1)}>
              <ChevronLeft size={20} />
            </button>
            <button
              className="ms-play"
              disabled={!end}
              aria-label={playing ? 'Pausa' : 'Riproduci lo storico'}
              onClick={() => {
                if (index === end) setIndex(0)
                setPlaying(!playing)
              }}
            >
              {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            </button>
            <button
              aria-label="Rilevazione successiva"
              disabled={index === end}
              onClick={() => seek(index + 1)}
            >
              <ChevronRight size={20} />
            </button>
            <button aria-label="Ultima rilevazione" disabled={index === end} onClick={() => seek(end)}>
              <SkipForward size={16} />
            </button>
          </div>
        </div>
      </div>
      <div className="ms-detail">
        <div className="ms-base">
          <div>
            <small className={pin !== null ? 'amber' : ''}>Base · {period(base.date)}</small>
            {delta(current.value, base.value, unit)}
          </div>
          <button
            aria-label={
              pin === null ? 'Fissa data come base del confronto' : 'Sblocca e ripristina la base iniziale'
            }
            onClick={() => {
              setPlaying(false)
              setPin(pin === null ? index : null)
            }}
          >
            {pin === null ? (
              <>
                <Pin size={15} /> Fissa data
              </>
            ) : (
              <>
                <PinOff size={15} /> Sblocca
              </>
            )}
          </button>
        </div>
        {impact !== null && (
          <div className="ms-impact">
            <span>Effetto cambio simulato</span>
            <b className={tone(impact)}>{signed(Math.abs(impact) < 0.005 ? 0 : impact)} €</b>
            <small>
              Dalla base alla data scelta, su {eur(stats.usd)} di titoli in USD ai prezzi attuali.
            </small>
          </div>
        )}
        <div className="ms-limits">
          {[low, high].map((dot, i) => (
            <button key={i} onClick={() => seek(dot.i)} title={`Vai a ${period(dot.date)}`}>
              <small>{i ? 'Massimo' : 'Minimo'}</small>
              <b>
                {quote(dot.value, unit)} {unit}
              </b>
              <small>{period(dot.date)}</small>
            </button>
          ))}
        </div>
        <p>{context(item, stats.usd)}</p>
        <a
          href={`https://data.ecb.europa.eu/data/datasets/${key.split('/')[0]}/${key.replace('/', '.')}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Fonte BCE · ${name}`}
        >
          Fonte BCE <ExternalLink size={14} />
        </a>
      </div>
      <AnalystNote
        {...macroNote(
          item,
          `BCE · ${period(current.date)} rispetto a ${period(base.date)}`,
          current.value,
          base.value,
          impact,
        )}
      />
    </div>
  )
}

export function MacroScope({ series, stats, selected, setSelected }: Props) {
  const active = useRef<HTMLButtonElement>(null)
  const [relief, setRelief] = useState(true)
  const items = useMemo(() => series.filter((s) => s.points.length), [series])
  const item = items.find((s) => s.key === selected) ?? items[0]
  const layers = useMemo(() => (item ? reliefLayers(items, item) : []), [items, item])
  const keyFocus = useRef(false)
  const scope = useRef<HTMLElement>(null)
  useEffect(() => {
    const button = active.current
    const strip = button?.parentElement
    if (!button || !strip) return
    strip.scrollLeft +=
      button.getBoundingClientRect().left -
      strip.getBoundingClientRect().left -
      (strip.clientWidth - button.offsetWidth) / 2
    if (keyFocus.current) {
      scope.current
        ?.querySelector<HTMLButtonElement>('.bce-keys [aria-pressed="true"]')
        ?.focus({ preventScroll: true })
      keyFocus.current = false
    }
  }, [item?.key])
  if (!item)
    return (
      <AnalystNote
        context="Serie storiche BCE"
        title="Nessuna rilevazione disponibile"
        positives={[]}
        risks={[]}
        watch="Verifica la disponibilità di due rilevazioni della stessa serie prima di confrontarle."
      />
    )
  function choose(key: string) {
    if (key === item.key) return
    keyFocus.current = true
    setSelected(key)
  }
  return (
    <section id="macro-series" ref={scope} className="panel macro-scope" aria-label="Serie storiche BCE">
      <h2>
        <AudioLines size={18} /> Serie storiche BCE <small>Ultimi valori</small>
      </h2>
      <div className="ms-strip" role="group" aria-label="Seleziona una serie · ultimi valori">
        {items.map((s) => {
          const { name, key, unit, points } = s
          const last = points.at(-1)!
          const label = `${name} · ${period(last.date)} · ${quote(last.value, unit)} ${unit}`
          return (
            <button
              key={key}
              title={label}
              aria-label={label}
              aria-pressed={item === s}
              ref={item === s ? active : null}
              onClick={() => setSelected(key)}
            >
              <span>{key.startsWith('HICP/') ? 'IPCA euro' : name}</span>
              <b>
                {quote(last.value, unit)}
                {unit === '%' ? '%' : ''}
              </b>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d={historyTrace(s).path}
                  stroke="currentColor"
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </button>
          )
        })}
      </div>
      <Explorer
        key={`${item.key}:${item.points.map((p) => p.date).join()}`}
        item={item}
        stats={stats}
        view={{ layers, relief, setRelief, choose }}
      />
    </section>
  )
}
