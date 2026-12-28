import { useState, type CSSProperties, type PointerEvent } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  Columns2,
  Crosshair,
  Eye,
  EyeOff,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react'
import { eur, fmt, pct, signed, tone, type Analysis, type Position } from './book'
import { scenario } from './scenario'
import { Logo } from './visuals'
import './desk.css'

const measures = ['Seduta', 'Dal carico', 'Peso'] as const
const modes = ['Titolo', 'Confronta', 'Simula'] as const
const icons = [Crosshair, Columns2, SlidersHorizontal]
type Props = {
  stats: Analysis
  hidden: boolean
  toggle: () => void
  open: (s: Position) => void
  trade: (s: Position) => void
}

function Gauge({ weight, label }: { weight: number; label: string }) {
  return (
    <div className="weight-dial" aria-label={`Peso ${label}: ${fmt(weight)}%`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="47" pathLength="100" strokeDasharray=".3 1.7" strokeWidth="4" />
        <circle cx="50" cy="50" r="40" strokeWidth="5" />
        <circle cx="50" cy="50" r="40" pathLength="100" strokeDasharray={`${weight} 100`} strokeWidth="5" />
      </svg>
      <span>{label}</span>
      <b>{fmt(weight, 1)}%</b>
    </div>
  )
}

function Simulation({ stats, s, hidden }: { stats: Analysis; s: Position; hidden: boolean }) {
  const [move, setMove] = useState(-5)
  const [sector, setSector] = useState(false)
  const result = scenario(stats, s, move, sector)
  return (
    <div className="simulation">
      <div className="sim-scope">
        <button aria-pressed={!sector} onClick={() => setSector(false)}>
          {s.symbol}
        </button>
        <button aria-pressed={sector} onClick={() => setSector(true)}>
          Settore · {s.sector}
        </button>
        <button aria-label="Azzera scenario" onClick={() => setMove(0)}>
          <RotateCcw size={16} />
        </button>
      </div>
      <div className="shock">
        <b className={tone(move)}>{pct(move)}</b>
        <input
          type="range"
          aria-label="Variazione simulata"
          aria-valuetext={pct(move)}
          min="-30"
          max="30"
          step="0.5"
          value={move}
          onChange={(e) => setMove(Number(e.target.value))}
        />
      </div>
      <div className="sim-results" aria-live="polite">
        <div>
          <small>Impatto · {pct(result.change)}</small>
          <strong className={tone(result.impact)}>{hidden ? '•••' : signed(result.impact) + ' €'}</strong>
        </div>
        <div>
          <small>Nuovo totale titoli</small>
          <strong>{hidden ? '•••' : eur(result.nav)}</strong>
        </div>
      </div>
      <small>
        Peso {fmt(result.before, 1)}% → {fmt(result.after, 1)}% · {result.count}{' '}
        {result.count === 1 ? 'titolo' : 'titoli'} · cambi fissi
      </small>
      <small>Simulazione locale, nessuna modifica al portafoglio.</small>
    </div>
  )
}

function Compare({ a, b, hidden, open }: { a: Position; b: Position; hidden: boolean; open: Props['open'] }) {
  const values = (s: Position) => [
    <button onClick={() => open(s)}>
      {s.symbol} <ArrowUpRight size={14} />
    </button>,
    `${s.exchange} · ${s.currency}`,
    fmt(s.weight) + '%',
    <span className={tone(s.ret)}>{pct(s.ret)}</span>,
    <span className={tone(s.pl)}>{hidden ? '•••' : signed(s.pl) + ' €'}</span>,
    s.change == null ? '—' : <span className={tone(s.change)}>{pct(s.change)}</span>,
  ]
  const left = values(a),
    right = values(b)
  return (
    <div className="pair">
      <small>Tocca un altro titolo per cambiare la seconda colonna.</small>
      {['Titolo', 'Listino', 'Peso', 'Dal carico', 'P/L', 'Seduta'].map((label, i) => (
        <div key={label}>
          <small>{label}</small>
          <b>{left[i]}</b>
          <b>{right[i]}</b>
        </div>
      ))}
    </div>
  )
}

export function Desk({ stats, hidden, toggle, open, trade }: Props) {
  const { rows, nav, pl, basis } = stats
  const [metric, measure] = useState<(typeof measures)[number]>(() =>
    rows.some((s) => s.change != null) ? 'Seduta' : 'Peso',
  )
  const [mode, changeMode] = useState<(typeof modes)[number]>('Titolo')
  const [active, pick] = useState('')
  const [other, pair] = useState('')
  const selected = rows.find((s) => s.id === active) ?? rows[0]
  if (!selected)
    return (
      <section className="panel pad">Nessuna posizione aperta. Registra un acquisto per iniziare.</section>
    )
  const comparing = mode === 'Confronta'
  const second = comparing
    ? (rows.find((s) => s.id === other && s !== selected) ?? rows.find((s) => s !== selected))
    : undefined
  const value = (s: Position) => (metric === 'Seduta' ? s.change : metric === 'Peso' ? s.weight : s.ret)
  const scale = Math.max(...rows.map((s) => Math.abs(value(s) ?? 0))) || 1
  const amount = (n: number) => (hidden ? '•••' : eur(n))
  function select(id: string) {
    if (comparing) {
      if (id !== selected.id) pair(id)
    } else pick(id)
  }
  function scrub(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.buttons !== 1) return
    const tile = document.elementFromPoint(e.clientX, e.clientY)?.closest('button[data-stock]')
    if (tile instanceof HTMLButtonElement && tile.dataset.stock && e.currentTarget.contains(tile))
      select(tile.dataset.stock)
  }
  return (
    <section className="desk" aria-label="Mappa del portafoglio">
      <div className="panel heat">
        <div className="desk-head">
          <div>
            <button
              className="desk-eye"
              onClick={toggle}
              aria-pressed={hidden}
              aria-label={hidden ? 'Mostra importi' : 'Nascondi importi'}
            >
              Valore titoli · {rows.length} {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <div className="amount">{amount(nav)}</div>
            <div className="desk-gain">
              <b className={tone(pl)}>
                {hidden ? '•••' : signed(pl) + ' €'} · {pct((pl / basis) * 100)}
              </b>{' '}
              dal carico
            </div>
          </div>
          <Gauge weight={selected.weight} label={selected.symbol} />
        </div>
        <div className="measure" role="group" aria-label="Misura della mappa">
          {measures.map((m) => (
            <button key={m} aria-pressed={m === metric} onClick={() => measure(m)}>
              {m}
            </button>
          ))}
        </div>
        <div
          className="heat-grid"
          onPointerMove={scrub}
          onPointerDown={(e) => {
            if (e.isPrimary && e.button === 0 && e.target instanceof Element)
              e.target.closest('button')?.setPointerCapture(e.pointerId)
          }}
        >
          {rows.map((s) => {
            const v = value(s)
            const color =
              metric === 'Peso' ? 'blue' : v == null || v === 0 ? 'neutral' : v > 0 ? 'plus' : 'minus'
            const label = v == null ? '—' : metric === 'Peso' ? fmt(v, 1) + '%' : pct(v)
            return (
              <button
                key={s.id}
                className={`tile ${color}${second === s ? ' peer' : ''}`}
                aria-pressed={s === selected || s === second}
                data-stock={s.id}
                aria-label={`${s.symbol} · ${s.name} · ${s.exchange} · ${metric} ${label}`}
                onClick={(e) => {
                  if (!e.detail) select(s.id)
                }}
                onPointerUp={(e) => {
                  if (e.button === 0) scrubEnd(e, select)
                }}
                style={
                  {
                    '--heat': 0.12 + (0.43 * Math.abs(v ?? 0)) / scale,
                    '--exposure': `${(100 * s.weight) / rows[0].weight}%`,
                  } as CSSProperties
                }
              >
                <strong>{s.symbol}</strong>
                <span>{s.name}</span>
                <b>{label}</b>
              </button>
            )
          })}
        </div>
        <small className="map-tip">Tocca o scorri sui titoli · barre in proporzione al peso</small>
      </div>
      <div className="panel inspector">
        <div className="desk-modes">
          {modes.map((m, i) => {
            const Icon = icons[i]
            return (
              <button
                key={m}
                disabled={i === 1 && rows.length < 2}
                onClick={() => changeMode(m)}
                aria-pressed={m === mode}
              >
                <Icon size={16} />
                {m}
              </button>
            )
          })}
        </div>
        {second ? (
          <Compare a={selected} b={second} hidden={hidden} open={open} />
        ) : mode === 'Simula' ? (
          <Simulation stats={stats} s={selected} hidden={hidden} />
        ) : (
          <div className="instrument-focus" key={selected.id}>
            <button className="focus-name" onClick={() => open(selected)}>
              <Logo s={selected.symbol} />
              <span>
                {selected.name}
                <small>
                  {selected.symbol} · {selected.exchange} · {selected.sector}
                </small>
              </span>
              <ChevronRight size={18} />
            </button>
            <div className="focus-grid">
              <div>
                <small>Controvalore</small>
                <strong>{amount(selected.value)}</strong>
              </div>
              <div>
                <small>Prezzo · {selected.currency}</small>
                <strong>
                  {fmt(selected.price)}{' '}
                  <span className={tone(selected.change ?? 0)}>
                    {selected.change == null ? '' : pct(selected.change)}
                  </span>
                </strong>
              </div>
              <div>
                <small>P/L dal carico</small>
                <strong className={tone(selected.pl)}>{hidden ? '•••' : signed(selected.pl) + ' €'}</strong>
              </div>
              <div>
                <small>Peso</small>
                <strong>{fmt(selected.weight)}%</strong>
              </div>
            </div>
            <div className="focus-actions">
              <button onClick={() => open(selected)}>
                Dossier <ArrowUpRight size={16} />
              </button>
              <button onClick={() => trade(selected)}>Registra operazione</button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function scrubEnd(e: PointerEvent<HTMLButtonElement>, select: (id: string) => void) {
  const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('button[data-stock]')
  if (target instanceof HTMLButtonElement && target.dataset.stock) select(target.dataset.stock)
}
