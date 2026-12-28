import { useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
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
  Globe2,
  ChartCandlestick,
  Sparkles,
  LayoutGrid,
} from 'lucide-react'
import { dateLabel, eur, fmt, signed, pct, tone, type Analysis, type Book, type Position } from './book'
import { SessionSummary, type Session } from './sessionDesk'
import { capitalSlices, segment } from './capitalMap'
import type { Quotes } from './quotes'
import type { useVault } from './vaultDesk'
import type { Services } from './procurement'
import './bridgeFocus.css'

type Props = {
  book: Book
  stats: Analysis
  feed: Pick<Quotes, 'coverage' | 'freshCount' | 'requested' | 'changed'>
  vault: Pick<ReturnType<typeof useVault>, 'attention' | 'active' | 'available'>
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

function weightLabel(weight: number, whole = false) {
  if (weight < 0.05) return '<0,1%'
  return !whole && weight >= 99.95 ? '>99,9%' : `${fmt(weight, 1)}%`
}

function CapitalMap({ stats, open, go }: Pick<Props, 'stats' | 'open' | 'go'>) {
  const [sectors, group] = useState(false)
  const [index, pick] = useState(0)
  const [expanded, expand] = useState(false)
  const origin = useRef<number | null>(null)
  const swiped = useRef(false)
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
  const weight = weightLabel(active.weight, slices.length === 1)
  const groupView = active.positions.length > 1
  return (
    <div className="capital-map" role="group" aria-label="Mappa del capitale">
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
          swiped.current = false
          origin.current = e.clientX
        }}
        onPointerCancel={() => {
          origin.current = null
        }}
        onPointerUp={(e) => {
          const delta = e.clientX - (origin.current ?? e.clientX)
          origin.current = null
          swiped.current = Math.abs(delta) > 24
          if (swiped.current) select(selected + (delta < 0 ? 1 : -1))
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
          {slices.map((s, i) => {
            const d = segment(s.start, s.weight)
            return (
              <g
                key={i}
                className="capital-slice"
                style={{
                  transform: `translateY(${i === selected ? -30 : -9}px)`,
                }}
                onClick={() => {
                  if (!swiped.current) select(i)
                }}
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
          <circle
            r="143"
            pathLength="100"
            transform={`rotate(${active.start * 3.6 - (1.95 * 180) / Math.PI})`}
            stroke={colors[selected]}
            strokeWidth="4"
            strokeDasharray={`${active.weight} 100`}
            fill="none"
            pointerEvents="none"
          />
        </g>
        <text
          x="160"
          y="108"
          textAnchor="middle"
          fill="white"
          fontSize="23"
          fontWeight="600"
          pointerEvents="none"
        >
          {weight}
        </text>
      </svg>
      <div className="capital-select">
        <button disabled={slices.length === 1} aria-label="Precedente" onClick={() => select(selected - 1)}>
          <ChevronLeft size={16} />
        </button>
        <button
          style={{ color: colors[selected] }}
          aria-expanded={groupView ? expanded : undefined}
          onClick={() => (groupView ? expand(!expanded) : open(active.positions[0]))}
        >
          <span aria-live="polite" aria-atomic="true">
            {active.name}
            <span className="map-weight"> · {weight}</span>
          </span>
          {groupView ? <ChevronDown size={15} /> : <ArrowUpRight size={15} />}
        </button>
        <button disabled={slices.length === 1} aria-label="Successivo" onClick={() => select(selected + 1)}>
          <ChevronRight size={16} />
        </button>
      </div>
      {expanded && groupView && (
        <div className="capital-members">
          {active.positions.map((s) => (
            <button key={s.id} onClick={() => open(s)}>
              {s.id} · {weightLabel(s.weight)}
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
  const prices = n ? `${feed.freshCount}/${n} entro 15 min` : 'Nessun titolo'
  const mode = book.demo ? 'demo' : (feed.coverage?.mode ?? 'archive')
  const label = {
    demo: 'Simulazione',
    current: 'Intraday',
    mixed: 'Stima mista',
    archive: 'Archivio',
  }[mode]
  const source = book.demo
    ? 'Prezzi illustrativi'
    : feed.changed
      ? 'Riconferma i codici'
      : feed.requested || !n
        ? prices
        : book.quoteDate
          ? `Rilevazione · ${dateLabel(book.quoteDate)}`
          : 'Prezzi senza data'
  const amount = hidden ? '••••••' : eur(stats.nav)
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
    .flatMap((s) => {
      const move = session.moves.get(s.id)
      return move ? [{ s, move }] : []
    })
    .sort((a, b) => b.move.change - a.move.change)
  const movers = ranked.length > 4 ? [...ranked.slice(0, 2), ...ranked.slice(-2)] : ranked
  const scale = Math.max(0.01, ...movers.map(({ move }) => Math.abs(move.change)))
  const up = ranked.filter(({ move }) => move.change > 0).length
  const down = ranked.filter(({ move }) => move.change < 0).length
  const flat = ranked.length - up - down
  return (
    <div className="bridge-focus">
      <div className="bridge-links" role="group" aria-label="Accesso rapido">
        <button className="ask-meridian" onClick={ask}>
          <Sparkles size={17} />
          Chiedi a Meridian
        </button>
        <button onClick={() => go(7, 'Radar')}>
          <BookOpen size={17} />
          Storico e bilanci
          <ArrowUpRight size={15} />
        </button>
      </div>
      <section className="bridge" aria-label="Regia della holding">
        <div className="capital">
          <div className="capital-ledger">
            <div className="capital-title">
              Valore titoli
              <button aria-label={hidden ? 'Mostra importi' : 'Nascondi importi'} onClick={toggle}>
                {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <strong data-long={amount.length > 12}>{amount}</strong>
            <div className="capital-change">
              <div className={hidden ? undefined : tone(stats.pl)}>
                <b>{hidden ? '•••' : `${signed(stats.pl)} €`}</b>
                {!hidden && stats.basis > 0 && <span>{pct((stats.pl / stats.basis) * 100)}</span>}
              </div>
              Dal carico · cambi costanti
            </div>
            <button
              onClick={() => go(7, 'Quotazioni')}
              className="capital-source"
              title="Apri Quotazioni"
              data-mode={mode}
            >
              <span>
                {label} <ArrowUpRight size={14} />
              </span>
              <small>{source}</small>
              {feed.coverage?.marked && !book.demo && <small>{feed.coverage.sources.join(' · ')}</small>}
            </button>
          </div>
          {!hidden ? (
            <CapitalMap {...{ stats, open, go }} />
          ) : (
            <EyeOff className="capital-private" size={44} />
          )}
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
            {movers.length ? (
              <SessionSummary session={session} hidden={hidden} />
            ) : (
              <small>{session.busy ? 'Recupero…' : 'Nessuna variazione disponibile'}</small>
            )}
          </button>
          {movers.length ? (
            <div className="session-movers" role="group" aria-label="Variazioni più alte e più basse">
              {session.amount != null ? (
                <div className="session-breadth">
                  <span>
                    <b className="green">{up}</b> in rialzo
                  </span>
                  <span>
                    <b className="red">{down}</b> in calo
                  </span>
                  {flat > 0 && (
                    <span>
                      {flat} {flat === 1 ? 'invariato' : 'invariati'}
                    </span>
                  )}
                </div>
              ) : (
                <small className="session-gap">
                  {session.partial
                    ? `Parziale · ${session.partial.count}/${n} titoli${hidden ? '' : ` · ${signed(session.partial.amount)} €`}`
                    : `Totale sospeso · ${!session.date && !session.demo ? 'Sedute di date diverse' : session.reasons[0]}`}
                </small>
              )}
              {movers.map(({ s, move }) => {
                const value = move.change
                const info = `${move.source}${!session.demo ? ` · ${dateLabel(move.date)}` : ''}`
                return (
                  <button
                    key={s.id}
                    className={tone(value)}
                    onClick={() => chart(s.id)}
                    aria-label={`Grafico ${s.symbol} · ${pct(value)} · ${info}`}
                    title={info}
                  >
                    <span>{s.symbol}</span>
                    <i aria-hidden="true">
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
                : session.canLoad
                  ? 'Apri Seduta per verificare le fonti e recuperare le variazioni dalla chiusura precedente.'
                  : session.enabled
                    ? 'Verifica i codici e i listini disponibili in Quotazioni.'
                    : 'Apri Seduta per verificare l’accesso e le fonti disponibili.'}
            </p>
          )}
          <div className="session-buttons">
            <button onClick={showSession}>
              {session.busy
                ? 'Recupero…'
                : session.canLoad && session.gaps.size
                  ? 'Recupera seduta'
                  : session.amount == null
                    ? 'Dettagli seduta'
                    : 'Tutti i movimenti'}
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
          <LayoutGrid size={17} />
          {actions.length} strumenti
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
    </div>
  )
}
