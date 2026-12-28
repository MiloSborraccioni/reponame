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
  AudioLines,
  Axis3d,
  CircleDot,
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
  '#50f4ff',
  '#619cff',
  '#ffb458',
  '#b8a0ff',
  '#43e6b7',
  '#f6857b',
  '#5cbfff',
  '#ceef88',
  '#6e86ff',
  '#87b7cb',
]

function weightLabel(weight: number, whole = false) {
  if (weight < 0.05) return '<0,1%'
  return !whole && weight >= 99.95 ? '>99,9%' : `${fmt(weight, 1)}%`
}

function CapitalMap({ stats, open, go }: Pick<Props, 'stats' | 'open' | 'go'>) {
  const [sectors, group] = useState(false)
  const [flat, project] = useState(false)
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
    <div className="capital-map" role="group" aria-label="Mappa del capitale" data-flat={flat}>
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
        <button aria-label="Vista frontale" aria-pressed={flat} onClick={() => project(!flat)}>
          {flat ? <CircleDot size={16} /> : <Axis3d size={16} />}
          {flat ? '2D' : '3D'}
        </button>
      </div>
      <svg
        viewBox="0 0 380 294"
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
          <radialGradient id="dial-glass">
            <stop stopColor="#1676a1" stopOpacity=".64" />
            <stop offset=".66" stopColor="#031427" />
            <stop offset="1" stopColor="#063254" />
          </radialGradient>
          <radialGradient id="dial-cut" gradientUnits="userSpaceOnUse" r="111" cx="0" cy="0">
            <stop offset=".55" stopColor="#ffffff" stopOpacity=".55" />
            <stop offset=".58" stopColor="#02152d" stopOpacity=".78" />
            <stop offset=".88" stopColor="#031635" stopOpacity=".45" />
            <stop offset=".9" stopColor="#e0fcff" stopOpacity=".12" />
            <stop offset=".97" stopColor="#001533" stopOpacity=".57" />
            <stop offset="1" stopColor="white" stopOpacity=".6" />
          </radialGradient>
        </defs>
        <g fill="none" stroke="#53cbe9" strokeWidth=".9" pointerEvents="none">
          {[0, 1].map((side) => (
            <g key={side} transform={side ? 'translate(380) scale(-1 1)' : undefined}>
              <path d="M5 77V54h47l23 23h21M5 217v23h47l23-23h21" opacity=".6" />
              <path d="M5 100v94" strokeWidth="6" strokeDasharray="1 6" />
              <path d="M2 147h30M6 50h18M6 244h18" stroke="#ffa949" strokeWidth="2" />
            </g>
          ))}
        </g>
        <g transform="translate(190 147)">
          <g className="dial-plane">
            <g fill="none" stroke="#5ceaff" pointerEvents="none">
              <circle r="151" opacity=".4" strokeDasharray="40 8 4 6" />
              <circle r="141" opacity=".75" strokeWidth="7" strokeDasharray="1 4" />
              <circle r="131" opacity=".55" />
              <circle r="117" opacity=".75" strokeDasharray="1 3" />
              <g className="dial-bezel">
                <circle r="156" strokeWidth="2" strokeDasharray="80 108 24 33" />
                <circle r="149" strokeWidth="4" strokeDasharray="22 212" stroke="#ffa947" />
              </g>
            </g>
            {/* Keep the percentage scale stationary; lift the chosen slice out of it. */}
            {slices.map((s, i) => {
              const d = segment(s.start, s.weight)
              const chosen = i === selected
              return (
                <g
                  key={i}
                  className="capital-slice"
                  data-selected={chosen}
                  color={colors[i]}
                  onClick={() => {
                    if (!swiped.current) select(i)
                  }}
                >
                  {!flat && (
                    <g fill="#031931" stroke="currentColor" strokeOpacity=".4">
                      {[18, 14, 10, 6, 2].map((depth) => (
                        <path key={depth} transform={`translate(0 ${depth})`} d={d} />
                      ))}
                    </g>
                  )}
                  <path d={d} fill="currentColor" opacity={chosen ? 1 : 0.61} />
                  <path d={d} fill="url(#dial-cut)" stroke={chosen ? 'white' : 'currentColor'} />
                </g>
              )
            })}
            <circle
              r="125"
              pathLength="100"
              transform={`rotate(${active.start * 3.6 - (1.95 * 180) / Math.PI})`}
              stroke={colors[selected]}
              strokeWidth="5"
              strokeDasharray={`${active.weight} 100`}
              fill="none"
              pointerEvents="none"
            />
          </g>
          <g pointerEvents="none" textAnchor="middle">
            <circle r="48" fill="url(#dial-glass)" stroke="#65ddff" />
            <circle r="43" fill="none" stroke={colors[selected]} strokeWidth="2" strokeDasharray="42 26" />
            <text y="-10" fontSize="10" letterSpacing="2" fill="#91defa">
              PESO
            </text>
            <text y="15" fontSize={weight.length > 5 ? 18 : 22} fontWeight="600" fill="white">
              {weight}
            </text>
          </g>
        </g>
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
          <AudioLines size={21} />
          Chiedi a Meridian
          <svg className="command-pulse" aria-hidden="true" viewBox="0 0 148 32">
            <path d="M0 16H25l4-4 4 10 6-19 5 26 5-19 4 10 4-4h10l3-6 4 12 4-6h70" />
          </svg>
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
              <button className="session-jump" onClick={showSession}>
                Seduta
                <ArrowUpRight size={15} />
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
              {!book.demo && feed.requested && n > 0 && (
                <meter
                  min={0}
                  max={n}
                  value={feed.freshCount}
                  aria-label="Titoli con prezzo entro 15 minuti"
                />
              )}
              {feed.coverage?.marked && !book.demo && <small>{feed.coverage.sources.join(' · ')}</small>}
            </button>
          </div>
          {!hidden ? (
            <CapitalMap {...{ stats, open, go }} />
          ) : (
            <EyeOff className="capital-private" size={44} />
          )}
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
      <button className="capital-macro" onClick={() => go(4)}>
        <Globe2 size={16} /> Macro <span>{macro}</span>
        <ArrowUpRight size={15} />
      </button>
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
