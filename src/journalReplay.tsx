import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Rewind } from 'lucide-react'
import { dateLabel, signed, tone } from './book'
import { journalFrames, replay, tapeCurve } from './replay.ts'
import { saleValue, type JournalEntry } from './journal'
import { AnalystNote } from './analystNote'
import './replay.css'

// Deliberately separate from the demo book and its exports.
const sampleTrades = [0, 330, -95, 510, 160, -105, 180, 430, -97, 422].map((result, i) => ({
  date: `2025-${String(i + 1).padStart(2, '0')}-15`,
  symbol: 'DEMO:ALFA',
  name: 'Esempio',
  type: i === 0 ? ('Acquisto' as const) : ('Vendita' as const),
  realized: result,
  cash: i === 0 ? -9000 : 1000 + result,
  qty: i === 0 ? 90 : 10,
  fee: 0,
  fx: 1,
  price: i === 0 ? 100 : 100 + result / 10,
  currency: 'EUR',
  tactical: false,
  note: '',
}))

export function Replay({
  entries,
  manual,
  example,
  lots,
  label,
}: {
  entries: JournalEntry[]
  manual: boolean
  example: boolean
  lots: boolean
  label: string
}) {
  const frames = useMemo(
    () => (example ? replay(sampleTrades) : journalFrames(entries, manual, lots)),
    [entries, example, lots, manual],
  )
  const end = frames.length - 1
  const [index, setIndex] = useState<number>()
  const [playing, play] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [metric, setMode] = useState<'realized' | 'balance' | 'result'>('realized')
  const dividends = entries.some((e) => e.type === 'Dividendo')
  const flows = !!frames.at(-1)?.recorded
  const mode =
    metric === 'balance' && !lots && !flows
      ? 'realized'
      : metric === 'result' && !dividends
        ? 'realized'
        : metric
  const id = useId()
  const curve = useMemo(() => tapeCurve(frames.map((f) => f[mode])), [frames, mode])
  const i = Math.min(end, index ?? end)
  const frame = frames[i]
  const dot = curve.dots[i]
  const money = !lots || mode !== 'balance'

  useEffect(() => {
    if (!playing || i >= end) return
    const timer = setTimeout(() => {
      if (document.hidden || i + 1 >= end) play(false)
      if (!document.hidden) setIndex(i + 1)
    }, 1100)
    return () => clearTimeout(timer)
  }, [playing, i, end])

  if (!frame) return null
  function seek(next: number) {
    play(false)
    setIndex(Math.max(0, Math.min(end, next)))
  }
  function scrub(e: PointerEvent<HTMLDivElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    seek(Math.round((((e.clientX - left) / width - 0.04) * end) / 0.92))
  }
  const missing =
    mode === 'balance'
      ? !frame.recorded
      : !example &&
        !entries.some((e) => saleValue(e, manual) != null || (mode === 'result' && e.type === 'Dividendo'))
  const figure = !money ? `${frame.balance}` : missing ? 'n.d.' : `${signed(frame[mode])} €`
  const daily = frame.realized - (frames[i - 1]?.realized ?? 0)
  const moves = frame.events.filter((e) => saleValue(e, manual) != null)
  const results = (gain: boolean) =>
    moves
      .filter((e) => (gain ? e.realized! > 0 : e.realized! < 0))
      .sort((a, b) => Math.abs(b.realized!) - Math.abs(a.realized!))
      .slice(0, 1)
      .map(
        (e) =>
          `${gain ? 'Migliore' : 'Peggiore'} vendita della giornata: ${e.symbol} (${signed(e.realized!)} €).`,
      )
  return (
    <section className="panel replay" aria-label="Cronologia interattiva">
      <div className="replay-top">
        <h2>
          <Rewind size={17} /> Replay
        </h2>
        <small>{example ? 'Esempio simulato' : label}</small>
      </div>
      <div className="replay-body">
        <div className="replay-readout">
          <div className="replay-modes">
            <button aria-pressed={mode === 'realized'} onClick={() => setMode('realized')}>
              P/L vendite
            </button>
            {dividends && (
              <button aria-pressed={mode === 'result'} onClick={() => setMode('result')}>
                Con dividendi
              </button>
            )}
            {(lots || flows) && (
              <button aria-pressed={mode === 'balance'} onClick={() => setMode('balance')}>
                {lots ? 'Lotti aperti' : 'Flusso noto'}
              </button>
            )}
          </div>
          <strong className={money && figure !== 'n.d.' ? tone(frame[mode]) : ''}>{figure}</strong>
          <small>
            {money ? 'Cumulato fino al' : 'A fine giornata ·'} {dateLabel(frame.date)}
          </small>
        </div>
        <div className="replay-stage">
          <div
            className="replay-screen"
            role="slider"
            tabIndex={0}
            aria-label="Giorno con movimenti"
            aria-valuemin={1}
            aria-valuemax={frames.length}
            aria-valuenow={i + 1}
            aria-valuetext={`${dateLabel(frame.date)}, ${figure}`}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              touch.current = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null
              if (!touch.current) scrub(e)
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
              const start = touch.current
              if (start && Math.abs(e.clientX - start.x) < Math.max(6, Math.abs(e.clientY - start.y))) return
              touch.current = null
              scrub(e)
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e)
            }}
            onKeyDown={(e) => {
              const keys: Record<string, number> = {
                ArrowLeft: i - 1,
                ArrowRight: i + 1,
                ArrowUp: i + 1,
                ArrowDown: i - 1,
                Home: 0,
                End: end,
              }
              if (keys[e.key] === undefined) return
              e.preventDefault()
              seek(keys[e.key])
            }}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id={id} gradientUnits="userSpaceOnUse" x2="100">
                  <stop stopColor="#d88764" />
                  <stop offset=".48" stopColor="#ffbf73" />
                  <stop offset="1" stopColor="#ffe7b5" />
                </linearGradient>
                <clipPath id={`${id}-lit`}>
                  <rect width={dot.x} height="100" />
                </clipPath>
              </defs>
              <path
                d={`M0 ${curve.zero}H100`}
                stroke="#5983a2"
                strokeDasharray="3 4"
                vectorEffect="non-scaling-stroke"
              />
              <g key={mode} fill="none" stroke={`url(#${id})`}>
                <path d={curve.line} opacity=".38" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                <g clipPath={`url(#${id}-lit)`}>
                  {Array.from({ length: 12 }, (_, k) => (
                    <path
                      key={k}
                      d={curve.line}
                      transform={`translate(${-k * 0.48} ${k * 2.4})`}
                      opacity={k === 0 ? 1 : 0.56 - k * 0.045}
                      strokeWidth={k === 0 ? 2.6 : 1}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </g>
              </g>
            </svg>
            {curve.dots.map((p, n) => (
              <i
                key={n}
                aria-hidden="true"
                style={{ left: `${p.x}%`, top: `${p.y}%`, opacity: n <= i ? 1 : 0.4 }}
              />
            ))}
            <span aria-hidden="true" className="replay-laser" style={{ left: `${dot.x}%` }}>
              <b style={{ top: `${dot.y}%` }} />
            </span>
          </div>
          <div className="replay-controls">
            <button aria-label="Giorno precedente" disabled={i === 0} onClick={() => seek(i - 1)}>
              <ChevronLeft size={18} />
            </button>
            <button
              aria-label={playing ? 'Pausa replay' : 'Riproduci cronologia'}
              disabled={!end}
              onClick={() => {
                if (i === end) setIndex(0)
                play(!playing)
              }}
            >
              {playing ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <button aria-label="Giorno successivo" disabled={i === end} onClick={() => seek(i + 1)}>
              <ChevronRight size={18} />
            </button>
            <span>
              {i + 1} / {frames.length}
            </span>
          </div>
        </div>
      </div>
      <div
        className="replay-events"
        key={frame.date}
        tabIndex={0}
        aria-label={`Movimenti del ${dateLabel(frame.date)}`}
      >
        {frame.events.map((event, n) => (
          <div key={n}>
            <b>{event.symbol}</b>
            <small>
              {event.type}
              {event.qty != null && ` · ${event.qty.toLocaleString('it-IT', { maximumFractionDigits: 8 })}`}
              {event.lot ? ' · Foto' : event.execution ? ' · Manuale' : ''}
            </small>
            {event.type === 'Vendita' && event.realized != null && (
              <span className={tone(event.realized)}>
                {event.overlap && !manual ? 'Escluso' : 'P/L'} {signed(event.realized)} €
              </span>
            )}
            {event.type === 'Dividendo' && event.cash != null && <span>{signed(event.cash)} €</span>}
          </div>
        ))}
      </div>
      <small>Trascina sul grafico. Un passo per giorno con movimenti nella selezione.</small>
      <AnalystNote
        context={`${example ? 'Simulazione' : label} · ${dateLabel(frame.date)}`}
        title={
          moves.length
            ? `Le vendite del giorno ${Math.abs(daily) < 0.005 ? 'lasciano invariato il risultato' : `portano un risultato di ${signed(daily)} €`}.`
            : 'Nessuna vendita con risultato registrato nella giornata.'
        }
        positives={results(true)}
        risks={results(false)}
        watch={
          lots
            ? 'I lotti sono quelli delle foto, non le posizioni di oggi.'
            : 'Il P/L esclude le posizioni ancora aperte. Solo gli eseguiti manuali documentano i flussi di cassa.'
        }
      />
    </section>
  )
}
