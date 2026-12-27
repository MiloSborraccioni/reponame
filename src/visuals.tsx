import { useId, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, ChevronDown, Eye, EyeOff } from 'lucide-react'
import {
  type Analysis,
  type Book,
  type Position,
  dateLabel,
  eur,
  fmt,
  pct,
  signed,
  tone,
  total,
} from './book'
import { pathFor } from './sample'

export function Logo({ s }: { s: string }) {
  const marks: Record<string, [string, string, string]> = {
    ASML: ['#fff', '#1851bc', 'ASML'],
    NVDA: ['#76b900', '#fff', 'NV'],
    SU: ['#37b653', '#fff', 'SE'],
    RMS: ['#f28c36', '#222', 'H'],
    MC: ['#f8f7f4', '#1c1927', 'LV'],
    GE: ['#2152a7', '#fff', 'GE'],
    ALV: ['#0f62b0', '#fff', 'AZ'],
    SAN: ['#7b47ee', '#fff', 'S'],
    JPM: ['#eee6dd', '#402f27', 'JP'],
    LLY: ['#c22', '#fff', 'Lilly'],
    LIN: ['#164279', '#fff', 'L'],
    ENR: ['#7b23a8', '#fff', 'SE'],
    SIE: ['#009999', '#fff', 'SI'],
    PRY: ['#1261aa', '#fff', 'P'],
    SAP: ['#1788d1', '#fff', 'SAP'],
    AMD: ['#fff', '#161b21', 'AMD'],
    RR: ['#172f68', '#fff', 'RR'],
    '1ABB': ['#fff', '#ed202b', 'ABB'],
    IBE: ['#f6fff6', '#378722', 'ib'],
    ENGIE: ['#1481c6', '#fff', 'E'],
    HO: ['#243972', '#fff', 'TH'],
  }
  const [bg, color, label] = marks[s] ?? ['#25364a', '#c4d3ea', s.slice(0, 2)]
  if (s === 'MSFT')
    return (
      <span className="logo microsoft">
        <i />
        <i />
        <i />
        <i />
      </span>
    )
  if (s === 'HSBC') return <span className="logo hsbc">◀▶</span>
  return (
    <span
      className={'logo ' + s}
      style={{ background: bg, color, fontSize: label.length > 3 ? 9 : label.length > 2 ? 11 : 14 }}
    >
      {label}
    </span>
  )
}

export function Spark({ data, up }: { data: number[]; up: boolean }) {
  const lo = Math.min(...data),
    gap = Math.max(...data) - lo || 1
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={data
          .map((v, i) => `${(100 * i) / (data.length - 1)},${29 - ((v - lo) / gap) * 26}`)
          .join(' ')}
        fill="none"
        stroke={up ? 'var(--mint)' : 'var(--red)'}
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
    </svg>
  )
}

const colors = ['#39d9b7', '#609aff', '#aa88f7', '#f6b667', '#ed779b', '#55c2e3', '#929dae']
export function Allocation({ rows }: { rows: Position[] }) {
  const [mode, setMode] = useState('Settore'),
    [hover, setHover] = useState(-1)
  const groups = new Map<string, number>()
  for (const s of rows) {
    const key =
      mode === 'Settore'
        ? s.sector
        : mode === 'Titolo'
          ? s.symbol
          : mode === 'Valuta'
            ? s.currency
            : s.exchange
    groups.set(key, (groups.get(key) ?? 0) + s.weight)
  }
  const items = Array.from(groups).sort((a, b) => b[1] - a[1])
  if (items.length > 7) items.splice(6, Infinity, ['Altri', total(items.slice(6).map((x) => x[1]))])
  let offset = 0
  const focus = items[hover]
  return (
    <section className="panel allocation">
      <div className="panel-title">
        <h2>Allocazione</h2>
        <label className="select-mini">
          <select
            aria-label="Raggruppa allocazione"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value)
              setHover(-1)
            }}
          >
            {['Settore', 'Titolo', 'Valuta', 'Borsa'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <ChevronDown size={13} />
        </label>
      </div>
      <div className="allocation-body">
        <div className="ring">
          <svg viewBox="0 0 180 180" role="img" aria-label={`Allocazione per ${mode}`}>
            {items.map(([key, w], i) => {
              const start = offset
              offset += w
              const width = items.length === 1 ? 100 : w - Math.min(0.55, w * 0.15)
              return (
                <circle
                  key={key}
                  cx="90"
                  cy="90"
                  r="74"
                  pathLength="100"
                  transform="rotate(-90 90 90)"
                  fill="none"
                  strokeWidth={hover === i ? 23 : 19}
                  stroke={colors[i]}
                  strokeDasharray={`${width} ${100 - width}`}
                  strokeDashoffset={-start}
                  opacity={focus && i !== hover ? 0.38 : 1}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(-1)}
                />
              )
            })}
          </svg>
          <div>
            <strong>{focus ? fmt(focus[1], 1) + '%' : rows.length}</strong>
            <small>{focus ? focus[0] : 'Titoli'}</small>
          </div>
        </div>
        <div className="legend">
          {items.map(([key, w], i) => (
            <div key={key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(-1)}>
              <i style={{ background: colors[i] }} />
              <span>{key}</span>
              <b>{fmt(w, 1)}%</b>
            </div>
          ))}
        </div>
      </div>
      <div className="allocation-foot">
        <span>Peso prime 3 posizioni</span>
        <strong>{fmt(total(rows.slice(0, 3).map((r) => r.weight)), 1)}%</strong>
      </div>
    </section>
  )
}

type Point = { date: string; value: number }
function Plot({ data, reference }: { data: Point[]; reference?: number[] }) {
  const [at, setAt] = useState<number | null>(null),
    id = useId()
  const vals = data.map((p) => p.value)
  const all = vals.concat(reference ?? [])
  const min = Math.min(...all),
    max = Math.max(...all),
    range = max - min || Math.max(max * 0.05, 1)
  const step = Math.pow(10, Math.floor(Math.log10(range / 4)))
  const interval = Math.ceil(range / 4 / step) * step
  const lo = Math.floor(min / step) * step,
    hi = Math.max(lo + 4 * interval, Math.ceil(max / step) * step)
  const x = (i: number) => (i / (data.length - 1)) * 1000
  const y = (v: number) => 8 + (184 * (hi - v)) / (hi - lo)
  const line = (vs: number[]) => vs.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('')
  const current = at != null ? data[at] : null
  return (
    <div className="graph">
      <div
        className="plot"
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect()
          setAt(Math.round(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (data.length - 1)))
        }}
        onPointerLeave={() => setAt(null)}
      >
        {Array.from({ length: 5 }, (_, i) => {
          const n = hi - ((hi - lo) * i) / 4
          return (
            <div key={i} className="gridline" style={{ top: y(n) / 2 + '%' }}>
              <span>{n >= 10000 ? fmt(n / 1000, n % 1000 === 0 ? 0 : 1) + 'k' : fmt(n, 0)}</span>
            </div>
          )
        })}
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-label="Controvalore dei titoli in euro">
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#25dbb3" stopOpacity=".24" />
              <stop offset="1" stopColor="#25dbb3" stopOpacity=".005" />
            </linearGradient>
          </defs>
          <path d={line(vals) + ' L1000,200 L0,200Z'} fill={`url(#${id})`} />
          {reference && (
            <path
              d={line(reference)}
              fill="none"
              stroke="#8995b4"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1.4"
            />
          )}
          <path
            d={line(vals)}
            fill="none"
            stroke="var(--mint)"
            strokeWidth="2.1"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        <i className="end-dot" style={{ top: y(vals.at(-1)!) / 2 + '%' }} />
        {current && at != null && (
          <div className="cursor" style={{ left: x(at) / 10 + '%' }}>
            <i className="end-dot" style={{ top: y(current.value) / 2 + '%' }} />
            <div className="tip" style={x(at) > 550 ? { right: 9 } : { left: 9 }}>
              {dateLabel(current.date)}
              <strong>{eur(current.value)}</strong>
              {reference && <small>Indice {eur(reference[at])}</small>}
            </div>
          </div>
        )}
        <div className="dates">
          {Array.from({ length: Math.min(data.length, 6) }, (_, i) => {
            const day = data[Math.round((i * (data.length - 1)) / (Math.min(data.length, 6) - 1))].date
            return <span key={i}>{dateLabel(day).slice(0, -5)}</span>
          })}
        </div>
      </div>
    </div>
  )
}

const periods: Record<string, number> = { '1S': 7, '1M': 30, '3M': 90, '6M': 180, '1A': 365, MAX: 730 }
export function PortfolioChart({
  book,
  stats,
  hidden,
  toggle,
  period,
  setPeriod,
}: {
  book: Book
  stats: Analysis
  hidden: boolean
  toggle: () => void
  period: string
  setPeriod: (p: string) => void
}) {
  const [compare, setCompare] = useState(true)
  const { nav, pl, basis, rows, day } = stats
  const days = periods[period]
  const n = Math.min(270, days + 1)
  const points = pathFor(350, n, 0.18 * Math.sqrt(days / 180))
  const base = nav / (1 + points[n - 1])
  const data = book.demo
    ? points.map((v, i) => ({
        date: new Date(Date.parse(book.asOf) - (days - (i * days) / (n - 1)) * 86400000)
          .toISOString()
          .slice(0, 10),
        value: base * (1 + v),
      }))
    : book.snapshots.filter(
        (p) => period === 'MAX' || Date.parse(book.asOf) - Date.parse(p.date) <= days * 86400000,
      )
  const benchmark =
    book.demo && compare
      ? pathFor(170, n, 0.063 * Math.sqrt(days / 180)).map((v, i) => base * (1 + v * 0.58 + points[i] * 0.18))
      : undefined
  const gain = book.demo ? nav - base : pl
  const showChart = data.length > 1 && nav > 0
  const maxPl = Math.max(...rows.map((r) => Math.abs(r.pl)), 1)
  return (
    <section className="panel performance">
      <div className="panel-title">
        <button className="eyelabel" onClick={toggle}>
          Valore titoli {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
        {(book.demo || book.snapshots.length > 1) && (
          <div className="ranges">
            {Object.keys(periods).map((p) => (
              <button key={p} className={p === period ? 'selected' : ''} onClick={() => setPeriod(p)}>
                {p}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="amount">
        {hidden ? '••••••' : fmt(nav)} <span>€</span>
      </div>
      <div className={'gain ' + tone(gain)}>
        {gain >= 0 ? <ArrowUpRight size={17} /> : <ArrowDownRight size={17} />}
        {hidden ? '•••' : signed(gain) + ' €'}{' '}
        <b>{pct(basis ? (gain / (book.demo ? base : basis)) * 100 : 0)}</b>
        <span>{book.demo ? 'nel periodo' : 'dal carico · cambi costanti'}</span>
      </div>
      {showChart && !hidden ? (
        <Plot key={period} data={data} reference={benchmark} />
      ) : (
        <div className="exposure">
          <small>{rows.length ? 'Scostamento dal carico · prime 5 posizioni' : 'Nessun titolo aperto'}</small>
          {rows.slice(0, 5).map((s) => (
            <div key={s.id}>
              <b>{s.symbol}</b>
              <div className="rail">
                <i
                  style={{
                    width: (Math.abs(s.pl) / maxPl) * 50 + '%',
                    left: (s.pl < 0 ? 50 + (s.pl / maxPl) * 50 : 50) + '%',
                    background: s.pl < 0 ? 'var(--red)' : 'var(--mint)',
                  }}
                />
              </div>
              <b className={tone(s.pl)}>{hidden ? '•••' : signed(s.pl) + ' €'}</b>
            </div>
          ))}
        </div>
      )}
      <div className="chart-footer">
        {book.demo ? (
          <>
            <span>
              <i />
              Portafoglio
            </span>
            <button
              className={compare ? '' : 'dim'}
              onClick={() => setCompare(!compare)}
              aria-pressed={compare}
            >
              <i />
              Indice simulato
            </button>
            <small>Serie simulate</small>
          </>
        ) : (
          <span>
            {showChart ? 'Valore rilevato · include acquisti e vendite' : 'Storico da due rilevazioni datate'}
          </span>
        )}
        {!hidden && day != null && (
          <span className="day">
            Seduta <b className={tone(day)}>{signed(day)} €</b>
          </span>
        )}
      </div>
    </section>
  )
}
