import { useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Cpu,
  Database,
  Eye,
  EyeOff,
  FileCheck2,
  Landmark,
  Radar,
  RadioTower,
  ShieldCheck,
  Layers3,
  Globe2,
  ChartCandlestick,
  Sparkles,
  ArrowRight,
  LayoutGrid,
} from 'lucide-react'
import { eur, fmt, signed, pct, tone, type Analysis, type Book, type Position } from './book'
import { SessionSummary, type Session } from './sessionDesk'
import { capitalSlices, segment } from './capitalMap'
import type { Quotes } from './quotes'
import type { useVault } from './vaultDesk'
import type { Services } from './procurement'

type Props = {
  book: Book
  stats: Analysis
  feed: Quotes
  vault: ReturnType<typeof useVault>
  services: Services
  hidden: boolean
  toggle: () => void
  go: (page: number, tab?: string) => void
  open: (position: Position) => void
  quality: () => void
  sync: () => void
  alerts: number
  macro: string
  session: Session
  showSession: () => void
  ask: () => void
  chart: (id: string) => void
}

const colors = [
  '#67edd2',
  '#8bc2ff',
  '#e9c289',
  '#ad9aff',
  '#69b9b6',
  '#ee987d',
  '#7989d8',
  '#c4e694',
  '#5c95c0',
  '#738ca2',
]

function CapitalMap({ stats, open, go }: Pick<Props, 'stats' | 'open' | 'go'>) {
  const [sectors, group] = useState(false)
  const [index, pick] = useState(0)
  const [expanded, expand] = useState(false)
  const origin = useRef<number | null>(null)
  const slices = useMemo(() => capitalSlices(stats.rows, sectors), [stats.rows, sectors])
  const selected = slices[index] ? index : 0
  const active = slices[selected]
  if (!active)
    return (
      <button className="secondary" onClick={() => go(1)}>
        Apri portafoglio
      </button>
    )
  function select(i: number) {
    pick((i + slices.length) % slices.length)
    expand(false)
  }
  return (
    <div className="capital-map">
      <div className="map-modes" role="group" aria-label="Suddivisione del capitale">
        {['Titoli', 'Settori'].map((name, i) => (
          <button
            key={name}
            aria-pressed={sectors === !!i}
            onClick={() => {
              group(!!i)
              select(0)
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <svg
        viewBox="0 0 320 200"
        aria-hidden="true"
        onPointerDown={(e) => {
          origin.current = e.clientX
        }}
        onPointerCancel={() => {
          origin.current = null
        }}
        onPointerUp={(e) => {
          const delta = e.clientX - (origin.current ?? e.clientX)
          origin.current = null
          if (Math.abs(delta) > 24) select(selected + (delta < 0 ? 1 : -1))
        }}
      >
        <defs>
          <radialGradient id="capital-light">
            <stop stopColor="#9affe7" stopOpacity=".52" />
            <stop offset="1" stopColor="#58c5d8" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="capital-sheen" x2="0.2" y2="1">
            <stop stopColor="#fff" stopOpacity=".35" />
            <stop offset=".5" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#00132a" stopOpacity=".42" />
          </linearGradient>
        </defs>
        <g transform="translate(160 104) scale(1 .57)">
          <circle r="154" fill="url(#capital-light)" />
          {[130, 143, 152].map((r, i) => (
            <circle
              key={r}
              r={r}
              stroke="#95dace"
              strokeDasharray={i === 1 ? '1 6' : 'none'}
              strokeWidth={i === 1 ? 5 : 1}
              fill="none"
              opacity=".34"
            />
          ))}
          <g className="capital-axis">
            <circle r="143" stroke={colors[selected]} strokeWidth="2" strokeDasharray="62 837" fill="none" />
            <circle cx="143" r="4" fill="white" />
          </g>
          {slices.map((s, i) => {
            const d = segment(s.start, s.weight)
            return (
              <g
                key={i}
                className="capital-slice"
                style={{ transform: `translateY(${i === selected ? -30 : -9}px)` }}
                onClick={() => select(i)}
                fill={colors[i]}
              >
                {[22, 18, 14, 10, 6, 2].map((depth) => (
                  <path
                    key={depth}
                    transform={`translate(0 ${depth})`}
                    d={d}
                    style={{ filter: `brightness(${0.29 + depth / 110})` }}
                  />
                ))}
                <path d={d} opacity={i === selected ? 1 : 0.68} />
                <path
                  d={d}
                  fill="url(#capital-sheen)"
                  stroke={i === selected ? '#fff' : colors[i]}
                  strokeWidth={1.1}
                />
              </g>
            )
          })}
        </g>
        <text x="160" y="110" textAnchor="middle" fill="white" fontSize="17" fontWeight="600">
          {fmt(active.weight, 1)}%
        </text>
      </svg>
      <div className="capital-select">
        <button aria-label="Precedente" onClick={() => select(selected - 1)}>
          <ChevronLeft size={16} />
        </button>
        <button
          style={{ color: colors[selected] }}
          aria-expanded={active.positions.length > 1 ? expanded : undefined}
          onClick={() => (active.positions.length === 1 ? open(active.positions[0]) : expand(!expanded))}
        >
          <span>{active.name}</span>
          <ArrowUpRight size={15} />
        </button>
        <button aria-label="Successivo" onClick={() => select(selected + 1)}>
          <ChevronRight size={16} />
        </button>
      </div>
      {expanded && (
        <div className="capital-members">
          {active.positions.map((s) => (
            <button key={s.id} onClick={() => open(s)}>
              {s.id} · {fmt(s.weight, 1)}%
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Bridge({
  book,
  stats,
  feed,
  vault,
  services,
  hidden,
  toggle,
  go,
  open,
  quality,
  sync,
  alerts,
  macro,
  session,
  showSession,
  ask,
  chart,
}: Props) {
  const n = stats.rows.length
  const prices = `${feed.freshCount}/${n} entro 15 min`
  const covered = n > 0 && !!feed.marked && feed.freshCount === n
  const label = book.demo ? 'Simulazione' : covered ? 'Intraday' : feed.marked ? 'Stima mista' : 'Archivio'
  const closings = book.accounting?.closings.length ?? 0
  const actions = [
    [Database, 'Qualità dati', book.demo ? 'Esempio' : prices, quality],
    [Cpu, 'Comitato AI', services.ai ? '8 analisti + CIO' : 'Modalità locale', () => go(8)],
    [
      FileCheck2,
      'Tesi',
      alerts ? `${alerts} ${alerts === 1 ? 'avviso' : 'avvisi'}` : 'Apri dossier',
      () => go(2),
    ],
    [Radar, 'Opportunità', '5 strategie', () => go(7, 'Opportunità')],
    [Landmark, 'Contabilità', closings ? `${closings} chiusure` : 'Banca Sella', () => go(10)],
    [ShieldCheck, 'Rischio', 'VaR · Monte Carlo', () => go(3)],
    [RadioTower, 'Intelligence', 'Briefing e radar', () => go(9)],
    [
      Cloud,
      'Archivio',
      vault.attention
        ? 'Verifica copie'
        : vault.active
          ? 'Collegato'
          : !vault.available || book.demo
            ? 'Locale'
            : 'Sincronizza',
      sync,
    ],
  ] as const
  const ranked = stats.rows
    .filter((s) => session.moves.has(s.id))
    .sort((a, b) => session.moves.get(b.id)!.change - session.moves.get(a.id)!.change)
  const movers = ranked.length > 4 ? [...ranked.slice(0, 2), ...ranked.slice(-2)] : ranked
  const scale = Math.max(0.01, ...movers.map((s) => Math.abs(session.moves.get(s.id)!.change)))
  return (
    <>
      <button className="ask-meridian" onClick={ask}>
        <Sparkles size={20} />
        <span>
          Chiedi a Meridian<small>Apri un grafico, la seduta o un dossier</small>
        </span>
        <ArrowRight size={18} />
      </button>
      <section className="bridge" aria-label="Regia della holding">
        <div className="capital">
          <div className="capital-ledger">
            <div className="capital-eyebrow">
              <Layers3 size={15} /> MERIDIAN <b>03</b> / HOLDING
            </div>
            <div className="capital-title">
              Valore titoli · {label}
              <button aria-label={hidden ? 'Mostra importi' : 'Nascondi importi'} onClick={toggle}>
                {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <strong>{hidden ? '••••••' : eur(stats.nav)}</strong>
            <div className="capital-change">
              <b className={tone(stats.pl)}>{hidden ? '•••' : `${signed(stats.pl)} €`}</b> dal carico
            </div>
            <button onClick={() => go(7, 'Quotazioni')} className="capital-live">
              <i data-on={covered} />
              {book.demo ? 'Prezzi illustrativi' : prices}
              <ArrowUpRight size={14} />
            </button>
          </div>
          {!hidden ? <CapitalMap {...{ stats, open, go }} /> : <EyeOff size={44} />}
          <button className="capital-macro" onClick={() => go(4)}>
            <Globe2 size={16} /> Macro <span>{macro}</span>
            <ArrowUpRight size={15} />
          </button>
        </div>
        <div className="session-card">
          <button className="session-head" onClick={showSession}>
            <span>
              Seduta <ArrowUpRight size={17} />
            </span>
            <SessionSummary session={session} hidden={hidden} />
          </button>
          {movers.length ? (
            <div className="session-movers" aria-label="Variazioni più alte e più basse">
              {movers.map((s) => {
                const value = session.moves.get(s.id)!.change
                return (
                  <button
                    key={s.id}
                    className={tone(value)}
                    onClick={() => chart(s.id)}
                    aria-label={`Grafico ${s.symbol} · ${pct(value)}`}
                  >
                    <span>{s.symbol}</span>
                    <i>
                      <em
                        style={{
                          width: `${(Math.abs(value) * 49) / scale}%`,
                          [value < 0 ? 'right' : 'left']: '50%',
                        }}
                      />
                    </i>
                    <b>{pct(value)}</b>
                  </button>
                )
              })}
            </div>
          ) : (
            <p>
              {!n
                ? 'Nessun titolo in portafoglio.'
                : services.market
                  ? 'Recupera le chiusure precedenti e gli scambi per vedere le variazioni.'
                  : 'Verifica l’accesso privato e il flusso prezzi per vedere la seduta.'}
            </p>
          )}
          <div className="session-buttons">
            <button onClick={showSession}>
              {session.busy ? 'Recupero…' : session.gaps.size ? 'Recupera seduta' : 'Tutti i movimenti'}
            </button>
            <button onClick={() => go(12)}>
              <ChartCandlestick size={16} />
              Grafici
            </button>
          </div>
        </div>
      </section>
      <details className="all-tools">
        <summary>
          <LayoutGrid size={17} />8 strumenti della holding{' '}
          <small>
            {alerts ? `${alerts} ${alerts === 1 ? 'avviso' : 'avvisi'}` : 'Dati, tesi, rischio e altro'}
          </small>
        </summary>
        <div className="bridge-actions">
          {actions.map(([Icon, title, detail, run], i) => (
            <button key={title} onClick={run} style={{ '--ink': colors[i] } as CSSProperties}>
              <Icon size={20} />
              <span>
                {title}
                <small>{detail}</small>
              </span>
              <ArrowUpRight size={14} />
            </button>
          ))}
        </div>
      </details>
    </>
  )
}
