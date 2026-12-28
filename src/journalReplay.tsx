import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Rewind } from 'lucide-react'
import { dateLabel, signed, tone, type Book } from './book'
import { replay, tapeCurve } from './replay.ts'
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

export function Replay({ book, manual }: { book: Book; manual: boolean }) {
  const example = manual && book.demo && !book.trades.length
  const source = manual ? (example ? sampleTrades : book.trades) : book.activity!
  const frames = useMemo(() => replay(source), [source])
  const end = frames.length - 1
  const [index, setIndex] = useState(end)
  const [playing, play] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [mode, setMode] = useState<'realized' | 'balance'>('realized')
  const id = useId()
  const curve = useMemo(() => tapeCurve(frames.map((f) => f[mode])), [frames, mode])
  const i = Math.min(end, index)
  const frame = frames[i]
  const dot = curve.dots[i]
  const money = manual || mode === 'realized'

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
  const figure = money ? `${signed(frame[mode])} €` : `${frame.balance}`
  const daily = frame.realized - (frames[i - 1]?.realized ?? 0)
  const moves = frame.events.filter((e) => e.type === 'Vendita' && e.realized != null)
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
        <small>
          {example ? 'Esempio simulato' : manual ? 'Registro manuale' : 'Investing.com · tutti i lotti'}
        </small>
      </div>
      <div className="replay-body">
        <div className="replay-readout">
          <div className="replay-modes">
            <button aria-pressed={mode === 'realized'} onClick={() => setMode('realized')}>
              P/L vendite
            </button>
            <button aria-pressed={mode === 'balance'} onClick={() => setMode('balance')}>
              {manual ? 'Flusso netto' : 'Lotti aperti'}
            </button>
          </div>
          <strong className={money ? tone(frame[mode]) : ''}>{figure}</strong>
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
                  <stop stopColor="#9486ff" />
                  <stop offset=".48" stopColor="#4cc6ff" />
                  <stop offset="1" stopColor="#63ffd8" />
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
              {event.type} · {event.qty.toLocaleString('it-IT', { maximumFractionDigits: 8 })}
            </small>
            {event.type === 'Vendita' && event.realized != null && (
              <span className={tone(event.realized)}>P/L {signed(event.realized)} €</span>
            )}
          </div>
        ))}
      </div>
      <small>
        Trascina sul grafico. Un passo per giorno con movimenti{manual ? '' : ', senza operazioni manuali'}.
      </small>
      <AnalystNote
        context={`${example ? 'Simulazione' : manual ? 'Manuale' : 'Investing.com'} · ${dateLabel(frame.date)}`}
        title={
          moves.length
            ? `Le vendite del giorno ${Math.abs(daily) < 0.005 ? 'lasciano invariato il risultato' : `portano un risultato di ${signed(daily)} €`}.`
            : 'Nessuna vendita con risultato registrato nella giornata.'
        }
        positives={results(true)}
        risks={results(false)}
        watch={
          manual
            ? 'Il flusso netto include acquisti e capitale incassato con le vendite. Non equivale al guadagno realizzato.'
            : 'Il risultato cumulato esclude le posizioni ancora aperte. Il numero di lotti non misura il capitale esposto.'
        }
      />
    </section>
  )
}
