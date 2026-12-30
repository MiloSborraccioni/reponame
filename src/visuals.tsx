import { memo, useId, useMemo, useState, type PointerEvent } from 'react'
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ChartPie,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  X,
} from 'lucide-react'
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
import './orbit.css'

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
    ABJ: ['#fff', '#ed202b', 'ABB'],
    '1NESN': ['#fff', '#0066a1', 'N'],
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
      style={{
        background: bg,
        color,
        fontSize: label.length > 2 ? 11 : 14,
        minWidth: label.length > 3 ? 34 : undefined,
      }}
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

type Dossier = { open?: (s: Position) => void }
const colors = ['#4ceaff', '#448aff', '#a18bff', '#45e4b0', '#ffbd72', '#f987b7', '#91a6bd']
const groupBy = { Settore: 'sector', Titolo: 'id', Valuta: 'currency', Borsa: 'exchange' } as const
type Group = keyof typeof groupBy
const weightLabel = (w: number) => (w > 0 && w < 0.05 ? '<0,1' : fmt(w, 1)) + '%'

// Separate paths keep the generous touch targets confined to each arc.
function sectorArc(start: number, width: number) {
  const point = (w: number) => {
    const angle = (Math.PI * w) / 50
    return `${76 * Math.sin(angle)} ${-76 * Math.cos(angle)}`
  }
  // A full circle needs two arcs because its endpoints coincide.
  if (width === 100) return 'M0 -76 A76 76 0 1 1 0 76 A76 76 0 1 1 0 -76'
  return `M${point(start)} A76 76 0 ${width > 50 ? 1 : 0} 1 ${point(start + width)}`
}

function allocationGroups(rows: Position[], mode: Group) {
  const groups = new Map<string, Position[]>()
  for (const row of rows) {
    const key = row[groupBy[mode]]
    const members = groups.get(key)
    if (members) members.push(row)
    else groups.set(key, [row])
  }
  const items = Array.from(groups, ([key, members]) => ({
    key,
    label: mode === 'Titolo' ? members[0].symbol : key,
    weight: total(members.map((s) => s.weight)),
    members,
  })).sort((a, b) => b.weight - a.weight)
  if (items.length > colors.length) {
    const rest = items.splice(colors.length - 1)
    items.push({
      key: '',
      label: 'Altri',
      weight: total(rest.map((s) => s.weight)),
      members: rest.flatMap((s) => s.members),
    })
  }
  let offset = 0
  return items.map((item, i) => {
    const gap = items.length === 1 ? 0 : Math.min(0.75, item.weight * 0.2)
    const start = offset + gap / 2
    offset += item.weight
    return { ...item, path: sectorArc(start, items.length === 1 ? 100 : item.weight - gap), color: colors[i] }
  })
}

const Members = memo(function Members({ rows, open }: { rows: Position[] } & Dossier) {
  return (
    <div>
      {rows.map((s) => (
        <button key={s.id} title={`${s.name} · ${s.exchange}`} disabled={!open} onClick={() => open?.(s)}>
          {s.symbol} <b>{weightLabel(s.weight)}</b>
          {open && <ChevronRight size={12} />}
        </button>
      ))}
    </div>
  )
})

export function Allocation({ rows, open }: { rows: Position[] } & Dossier) {
  const [mode, setMode] = useState<Group>('Settore')
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const items = useMemo(() => allocationGroups(rows, mode), [rows, mode])
  const active = items.find((item) => item.key === selected)
  const focus = items.find((item) => item.key === hover) ?? active
  const select = (key: string) => {
    setHover(null)
    setSelected(selected === key ? null : key)
  }
  const top = rows.slice(0, 3)
  return (
    <section className="panel allocation orbit" aria-label="Allocazione">
      <div className="panel-title">
        <h2>
          <ChartPie size={18} />
          Allocazione
        </h2>
        <label className="select-mini">
          <select
            aria-label="Raggruppa allocazione"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as Group)
              setSelected(null)
              setHover(null)
            }}
          >
            {Object.keys(groupBy).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <ChevronDown size={13} />
        </label>
      </div>
      <div className="allocation-body" key={mode}>
        <div className="ring">
          {/* The legend provides keyboard and screen reader controls for the same segments. */}
          <svg viewBox="-100 -100 200 200" aria-hidden="true" fill="none">
            <circle r="96" stroke="#537995" strokeWidth="4" pathLength="120" strokeDasharray=".19 .81" />
            <circle r="96" stroke="#b8eaff" strokeWidth="8" pathLength="12" strokeDasharray=".035 .965" />
            <circle r="76" stroke="#162e42" strokeWidth="20" />
            <circle r="58" stroke="#295269" strokeWidth="1" />
            <circle r="54" stroke="#33596f" strokeWidth="2" pathLength="60" strokeDasharray=".22 .78" />
            {items.map((item) => (
              <g
                key={item.key}
                className="orbit-sector"
                stroke={item.color}
                opacity={focus && focus !== item ? 0.4 : 1}
                onClick={() => select(item.key)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(item.key)}
                onPointerLeave={() => setHover(null)}
              >
                <path d={item.path} strokeWidth={focus === item ? 25 : 20} />
                <path d={item.path} transform="scale(.81)" strokeWidth="2" opacity=".72" />
                <path d={item.path} strokeWidth="42" stroke="transparent" />
              </g>
            ))}
          </svg>
          <div key={focus?.key}>
            <strong className={focus && 'orbit-percent'} style={{ color: focus?.color }}>
              {focus ? weightLabel(focus.weight) : rows.length}
            </strong>
            <small>{focus?.label ?? (rows.length === 1 ? 'Titolo' : 'Titoli')}</small>
          </div>
        </div>
        <div className="legend">
          {!items.length && <small>Nessun titolo aperto</small>}
          {items.map((item) => (
            <button
              key={item.key}
              title={mode === 'Titolo' ? item.key : item.label}
              aria-expanded={active === item}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(item.key)}
              onPointerLeave={() => setHover(null)}
              onClick={() => select(item.key)}
            >
              <i style={{ background: item.color }} />
              <span>{item.label}</span>
              <b>{weightLabel(item.weight)}</b>
              <ChevronRight size={13} />
            </button>
          ))}
        </div>
      </div>
      {active ? (
        <div className="orbit-members" key={`${mode}:${active.key}`}>
          <div>
            <strong style={{ color: active.color }}>{active.label}</strong>
            <span>
              {active.members.length} {active.members.length === 1 ? 'titolo' : 'titoli'}
            </span>
            <button aria-label="Chiudi dettaglio allocazione" onClick={() => select(active.key)}>
              <X size={16} />
            </button>
          </div>
          <Members rows={active.members} open={open} />
        </div>
      ) : (
        <div className="allocation-foot">
          <span>Peso prime 3 posizioni</span>
          <strong>{weightLabel(total(top.map((r) => r.weight)))}</strong>
          <div aria-hidden="true">
            {top.map((s) => (
              <i key={s.id} style={{ width: `${s.weight}%` }} />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

type Point = { date: string; value: number }
type ChartData = { data: Point[]; reference?: number[] }

// Keep pointer updates local: the paths and axes don't change while scrubbing.
function Scrubber({ data, reference, xs, y }: ChartData & { xs: number[]; y: (v: number) => number }) {
  const [at, setAt] = useState<number | null>(null)
  const last = data.length - 1
  const index = Math.min(at ?? last, last)
  const current = data[index]
  const left = xs[index] + '%'
  const top = y(current.value)
  function scrub(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    let lo = 0,
      hi = last
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (x < (xs[mid] + xs[mid + 1]) / 2) hi = mid
      else lo = mid + 1
    }
    setAt(lo)
  }
  return (
    <div
      className="orbit-scrubber"
      role="slider"
      aria-label="Controvalore dei titoli nel tempo"
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={index}
      aria-valuetext={`${dateLabel(current.date)}: ${eur(current.value)}${reference ? `, indice ${eur(reference[index])}` : ''}`}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.focus({ preventScroll: true })
        scrub(e)
      }}
      onPointerMove={scrub}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}
      onPointerCancel={() => setAt(null)}
      onBlur={() => setAt(null)}
      onKeyDown={(e) => {
        const target: Record<string, number | null> = {
          ArrowLeft: index - 1,
          ArrowDown: index - 1,
          ArrowRight: index + 1,
          ArrowUp: index + 1,
          Home: 0,
          End: last,
          Escape: null,
        }
        const next = target[e.key]
        if (next === undefined) return
        e.preventDefault()
        setAt(next === null ? null : Math.max(0, Math.min(last, next)))
      }}
    >
      <i className="end-dot" style={{ top: `${y(data[last].value)}%` }} />
      {at !== null && (
        <>
          <div className="cursor" style={{ left }}>
            <i className="end-dot" style={{ top: `${top}%` }} />
          </div>
          <div
            className="tip"
            style={{
              left: `clamp(0%, ${left} - 76px, 100% - 152px)`,
              top: top < 50 ? 'auto' : '4%',
              bottom: top < 50 ? '4%' : 'auto',
            }}
          >
            {dateLabel(current.date)}
            <strong>{eur(current.value)}</strong>
            {reference && <small>Indice {eur(reference[index])}</small>}
          </div>
        </>
      )}
    </div>
  )
}

const Plot = memo(function Plot({ data, reference }: ChartData) {
  const id = useId()
  const vals = data.map((p) => p.value)
  const all = vals.concat(reference ?? [])
  const min = Math.min(...all),
    max = Math.max(...all),
    range = max - min || Math.max(max * 0.05, 1)
  const step = 10 ** Math.floor(Math.log10(range / 4))
  const interval = Math.ceil(range / 4 / step) * step
  const middle = (max + min) / 2
  const y = (v: number) => 50 + (22 * (middle - v)) / interval
  const dates = data.map((p) => Date.parse(p.date))
  const duration = dates.at(-1)! - dates[0]
  const xs = dates.map((t) => (100 * (t - dates[0])) / duration)
  const line = (vs: number[]) => vs.map((v, i) => `${i ? 'L' : 'M'}${xs[i]},${y(v)}`).join('')
  const path = line(vals)
  const unit = max >= 1e6 ? 1e6 : max >= 10000 ? 1000 : 1
  const digits = Math.max(0, Math.min(4, Math.ceil(Math.log10(unit / interval))))
  const count = data.length >= 5 ? 5 : Math.min(data.length, 3)
  return (
    <div className="graph">
      <div className="plot">
        {Array.from({ length: 5 }, (_, i) => {
          const n = middle + (2 - i) * interval
          return (
            <div key={i} className="gridline" style={{ top: `${y(n)}%` }}>
              <span>
                {fmt(n / unit, digits)}
                {unit === 1e6 ? 'M' : unit === 1000 ? 'k' : ''}
              </span>
            </div>
          )
        })}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#4ceaff" stopOpacity=".34" />
              <stop offset=".55" stopColor="#1189ff" stopOpacity=".16" />
              <stop offset="1" stopColor="#1189ff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={path + ' L100,100 L0,100Z'} fill={`url(#${id})`} />
          {reference && (
            <path
              d={line(reference)}
              fill="none"
              stroke="#a2b2ff"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1.4"
            />
          )}
          <path
            d={path}
            fill="none"
            stroke="var(--ice)"
            strokeWidth="2.3"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        <Scrubber data={data} reference={reference} xs={xs} y={y} />
        <div className="dates">
          {Array.from({ length: count }, (_, i) => {
            const day = new Date(dates[0] + (i * duration) / (count - 1)).toISOString().slice(0, 10)
            const label = dateLabel(day)
            return (
              <span key={i}>
                {duration >= 365 * 86400000
                  ? label.split(' ')[1] + ' ’' + day.slice(2, 4)
                  : label.slice(0, -5)}
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
})

const periods: Record<string, number> = { '1S': 7, '1M': 30, '3M': 90, '6M': 180, '1A': 365, MAX: 730 }

function historyFor(book: Book, nav: number, period: string): ChartData {
  const days = periods[period]
  const end = Date.parse(book.asOf)
  if (!book.demo) {
    return {
      data: book.snapshots.filter((p) => period === 'MAX' || end - Date.parse(p.date) <= days * 86400000),
    }
  }
  const n = Math.min(270, days + 1)
  const points = pathFor(350, n, 0.18 * Math.sqrt(days / 180))
  const base = nav / (1 + points[n - 1])
  return {
    data: points.map((v, i) => ({
      date: new Date(end - Math.round(days - (i * days) / (n - 1)) * 86400000).toISOString().slice(0, 10),
      value: base * (1 + v),
    })),
    reference: pathFor(170, n, 0.063 * Math.sqrt(days / 180)).map(
      (v, i) => base * (1 + v * 0.58 + points[i] * 0.18),
    ),
  }
}

const metrics = { pl: 'P/L €', ret: 'P/L %', weight: 'Peso' } as const
type Metric = keyof typeof metrics

function Exposure({ rows, hidden, open }: { rows: Position[]; hidden: boolean } & Dossier) {
  const [metric, setMetric] = useState<Metric>('pl')
  const field = hidden && metric === 'pl' ? 'ret' : metric
  const weight = field === 'weight'
  const top = rows.slice(0, 5)
  const peak = Math.max(...top.map((s) => Math.abs(s[field]))) || 1
  if (!rows.length)
    return (
      <div className="exposure">
        <small>Nessun titolo aperto</small>
      </div>
    )
  return (
    <div className="exposure">
      <div className="orbit-scale">
        <span>{rows.length > top.length ? `Prime ${top.length} per peso` : 'Posizioni'}</span>
        <div className="orbit-switch" role="group" aria-label="Misura delle posizioni">
          {(Object.keys(metrics) as Metric[]).map((key) =>
            hidden && key === 'pl' ? null : (
              <button key={key} aria-pressed={field === key} onClick={() => setMetric(key)}>
                {metrics[key]}
              </button>
            ),
          )}
        </div>
      </div>
      {top.map((s) => {
        const value = s[field]
        const width = Math.abs(value / peak) * (weight ? 100 : 50)
        return (
          <button
            className="orbit-position"
            key={s.id}
            disabled={!open}
            title={`${s.name} · ${s.exchange}`}
            onClick={() => open?.(s)}
          >
            <b>{s.symbol}</b>
            <span className={'rail ' + (weight ? 'orbit-weight' : tone(value))}>
              <i style={{ width: `${width}%`, left: `${weight ? 0 : value < 0 ? 50 - width : 50}%` }} />
            </span>
            <b className={weight ? '' : tone(value)}>
              {weight ? weightLabel(value) : field === 'ret' ? pct(value) : signed(value) + ' €'}
            </b>
            {open && <ChevronRight size={15} />}
          </button>
        )
      })}
    </div>
  )
}

export function PortfolioChart({
  book,
  stats,
  hidden,
  toggle,
  period,
  setPeriod,
  open,
}: {
  book: Book
  stats: Analysis
  hidden: boolean
  toggle: () => void
  period: string
  setPeriod: (p: string) => void
} & Dossier) {
  const [compare, setCompare] = useState(true)
  const [positions, setPositions] = useState(false)
  const { nav, pl, basis, rows, day } = stats
  const { data, reference } = useMemo(() => historyFor(book, nav, period), [book, nav, period])
  const history = !hidden && (book.demo || book.snapshots.length > 1) && nav > 0
  const showChart = history && !positions && data.length > 1
  const simulated = showChart && book.demo
  const marked = rows.filter((s) => s.marketMark).length
  const basisLabel = book.demo
    ? 'Valore titoli'
    : !marked
      ? 'Valore di archivio'
      : marked === rows.length && !rows.some((s) => s.marketMark?.lastTradeDate)
        ? rows.every((s) => s.marketMark?.closeDate)
          ? 'Valore di chiusura'
          : rows.some((s) => s.marketMark?.closeDate)
            ? 'Intraday e chiusure'
            : 'Valore intraday'
        : 'Stima mista'
  const base = simulated ? data[0].value : basis
  const gain = simulated ? nav - base : pl
  return (
    <section className="panel performance orbit" aria-label="Valore titoli">
      <div className="panel-title">
        <button
          className="eyelabel"
          onClick={toggle}
          aria-pressed={hidden}
          title={hidden ? 'Mostra importi' : 'Nascondi importi'}
        >
          <Activity size={18} />
          {basisLabel} {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
        {history && (
          <div className="orbit-switch" role="group" aria-label="Vista portafoglio">
            <button aria-pressed={!positions} onClick={() => setPositions(false)}>
              Storico
            </button>
            <button aria-pressed={positions} onClick={() => setPositions(true)}>
              Posizioni
            </button>
          </div>
        )}
      </div>
      <div className="orbit-balance">
        <div>
          <div className="amount">
            {hidden ? '••••••' : fmt(nav)} <span>€</span>
          </div>
          <div className={'gain ' + tone(gain)}>
            {gain !== 0 && (gain > 0 ? <ArrowUpRight size={17} /> : <ArrowDownRight size={17} />)}
            {hidden ? '•••' : signed(gain) + ' €'}
            <b>{pct(base ? (gain / base) * 100 : 0)}</b>
            <span>{simulated ? 'nel periodo' : 'dal carico · cambi costanti'}</span>
          </div>
        </div>
        {history && !positions && (
          <div className="ranges" role="group" aria-label="Periodo">
            {Object.keys(periods).map((p) => (
              <button
                key={p}
                className={p === period ? 'selected' : ''}
                aria-pressed={p === period}
                onClick={() => setPeriod(p)}
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </div>
      {showChart ? (
        <Plot key={period} data={data} reference={compare ? reference : undefined} />
      ) : (
        <Exposure rows={rows} hidden={hidden} open={open} />
      )}
      <div className="chart-footer">
        {simulated ? (
          <>
            <span>
              <i />
              Portafoglio demo
            </span>
            <button
              className={compare ? '' : 'dim'}
              onClick={() => setCompare(!compare)}
              aria-pressed={compare}
            >
              <i />
              Indice simulato
            </button>
          </>
        ) : (
          <span>
            {showChart
              ? 'Valore rilevato · include acquisti e vendite'
              : history && !positions
                ? 'Storico insufficiente · amplia il periodo'
                : !book.demo && book.snapshots.length < 2
                  ? 'Storico da due rilevazioni datate'
                  : 'P/L dal carico a cambi costanti'}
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
