import { useState, type CSSProperties, type PointerEvent } from 'react'
import {
  ArrowUpRight,
  Activity,
  ChartNoAxesCombined,
  ChevronRight,
  Columns2,
  Crosshair,
  Eye,
  EyeOff,
  LayoutGrid,
  Orbit,
  Radar,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { dateLabel, eur, fmt, pct, signed, tone, type Analysis, type Book, type Position } from './book'
import { PriceOrigin } from './priceOrigin'
import { scenario } from './scenario'
import { Logo } from './visuals'
import { CapitalWheel } from './capitalWheel'
import { SessionSummary, type Session } from './sessionDesk'
import './desk.css'

const measures = ['Seduta', 'Dal carico', 'Peso'] as const
const modes = ['Titolo', 'Confronta', 'Simula'] as const
const icons = [Crosshair, Columns2, SlidersHorizontal]
type Props = {
  book?: Book
  stats: Analysis
  hidden: boolean
  toggle: () => void
  open: (s: Position) => void
  trade: (s: Position) => void
  stress: (sector: string, move: number) => void
  estimate: (s: Position) => void
  macro: () => void
  analyst: () => void
  radar: (selected: Position, second?: Position) => void
  radarDemo: boolean
  session: Session
  showSession: () => void
  chart: (id: string) => void
}

function Simulation({
  stats,
  s,
  hidden,
  stress,
}: Pick<Props, 'stats' | 'hidden' | 'stress'> & { s: Position }) {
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
      {!hidden && (
        <button className="text-button" onClick={() => stress(s.sector, move)}>
          Prova lo shock su {s.sector} e dollaro <ArrowUpRight size={16} />
        </button>
      )}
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

export function Desk({
  book,
  stats,
  hidden,
  toggle,
  open,
  trade,
  stress,
  estimate,
  macro,
  analyst,
  radar,
  radarDemo,
  session,
  showSession,
  chart,
}: Props) {
  const { rows, nav, pl, basis } = stats
  const [metric, measure] = useState<(typeof measures)[number]>('Seduta')
  const [mode, changeMode] = useState<(typeof modes)[number]>('Titolo')
  const [active, pick] = useState('')
  const [other, pair] = useState('')
  const [wheel, setWheel] = useState(true)
  const selected = rows.find((s) => s.id === active) ?? rows[0]
  if (!selected)
    return (
      <section className="panel pad">Nessuna posizione aperta. Registra un acquisto per iniziare.</section>
    )
  const comparing = mode === 'Confronta'
  const second = comparing
    ? (rows.find((s) => s.id === other && s !== selected) ?? rows.find((s) => s !== selected))
    : undefined
  const value = (s: Position) =>
    metric === 'Seduta' ? session.moves.get(s.id)?.change : metric === 'Peso' ? s.weight : s.ret
  function label(s: Position) {
    const v = value(s)
    if (v != null) return metric === 'Peso' ? fmt(v, 1) + '%' : pct(v)
    const observed = session.observations.get(s.id)
    const indicative = session.tradeComparisons.get(s.id)
    if (indicative != null) return `≈${pct(indicative)}`
    if (session.standalone.has(s.id)) return 'Prezzo'
    if (observed?.trade) return 'Scambi'
    if (observed?.book) return 'Book'
    if (session.provisional.has(s.id)) return 'Provv.'
    return session.busy ? '…' : session.attempted ? 'Manca' : 'Carica'
  }
  function signal(s: Position) {
    const v = value(s)
    return metric === 'Peso' ? 'blue' : v == null || v === 0 ? 'neutral' : v > 0 ? 'plus' : 'minus'
  }
  const scale = Math.max(...rows.map((s) => Math.abs(value(s) ?? 0))) || 1
  const focus = second ?? selected
  const info = session.observations.get(focus.id)
  const single = session.tradeComparisons.has(focus.id) ? undefined : session.standalone.get(focus.id)
  const move = session.moves.get(focus.id)
  const context = single
    ? `${single.source} · ${fmt(single.price, 3)} ${focus.currency}`
    : info?.trade
      ? `Scambio ${fmt(info.trade.price, 3)} €`
      : info?.book
        ? `Denaro ${fmt(info.book.bid, 3)} · lettera ${fmt(info.book.ask, 3)} €`
        : ''
  const time = single?.at ?? info?.trade?.timestamp ?? info?.book?.timestamp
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
            {metric === 'Seduta' ? (
              <button className="desk-gain" onClick={showSession}>
                <SessionSummary session={session} hidden={hidden} />
              </button>
            ) : (
              <div className="desk-gain">
                <b className={tone(pl)}>
                  {hidden ? '•••' : signed(pl) + ' €'} · {pct((pl / basis) * 100)}
                </b>{' '}
                dal carico
              </div>
            )}
          </div>
          <button className="desk-lens" onClick={() => setWheel(!wheel)}>
            {wheel ? (
              <>
                <LayoutGrid size={17} /> Mosaico
              </>
            ) : (
              <>
                <Orbit size={17} /> Orbite
              </>
            )}
          </button>
        </div>
        <div className="measure" role="group" aria-label="Misura della mappa">
          {measures.map((m) => (
            <button key={m} aria-pressed={m === metric} onClick={() => measure(m)}>
              {m}
            </button>
          ))}
        </div>
        {metric === 'Seduta' && (
          <button className="day-detail" onClick={showSession}>
            <span>{move?.source ?? session.gaps.get(focus.id)}</span>
            {session.busy
              ? 'Recupero…'
              : session.gaps.size
                ? `${session.moves.size}/${rows.length} · Recupera`
                : 'Dettagli seduta'}{' '}
            ↗
          </button>
        )}
        {metric === 'Seduta' && session.tradeComparisons.size > 0 && (
          <small className="day-context">≈ Ultimi scambi Euronext, non chiusure · esclusi dal totale</small>
        )}
        {metric === 'Seduta' && !move && context && (
          <small className="day-context">
            {focus.symbol} · {context} ·{' '}
            {time
              ? new Date(time).toLocaleString('it-IT', {
                  timeZone: 'Europe/Rome',
                  dateStyle: 'short',
                  timeStyle: 'short',
                }) + ' Roma'
              : single && dateLabel(single.date)}{' '}
            · fuori totale
          </small>
        )}
        {wheel ? (
          <CapitalWheel
            rows={rows}
            focus={second ?? selected}
            anchor={second ? selected : undefined}
            select={select}
            open={open}
            value={label}
            color={(s) =>
              ({ blue: '#74ccff', neutral: '#b2c8da', plus: '#61f3c4', minus: '#ff91a6' })[signal(s)]
            }
          />
        ) : (
          <>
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
                return (
                  <button
                    key={s.id}
                    className={`tile ${signal(s)}${second === s ? ' peer' : ''}`}
                    aria-pressed={s === selected || s === second}
                    data-stock={s.id}
                    aria-label={`${s.symbol} · ${s.name} · ${s.exchange} · ${metric} ${label(s)}`}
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
                    <b>{label(s)}</b>
                  </button>
                )
              })}
            </div>
            <small className="map-tip">Tocca o scorri sui titoli · barre in proporzione al peso</small>
          </>
        )}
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
        {mode !== 'Simula' && !hidden && (
          <button className="radar-link" onClick={() => radar(selected, second)}>
            <Radar size={17} /> Storico e bilanci · {radarDemo ? 'Esempio simulato' : selected.symbol}
            {!radarDemo && second && ` / ${second.symbol}`}
            <ChevronRight size={15} />
          </button>
        )}
        <button className="radar-link" onClick={() => chart(selected.id)}>
          <ChartNoAxesCombined size={17} />
          Grafico e analisi · {selected.symbol}
          <ChevronRight size={15} />
        </button>
        {second ? (
          <Compare
            a={{ ...selected, change: session.moves.get(selected.id)?.change }}
            b={{ ...second, change: session.moves.get(second.id)?.change }}
            hidden={hidden}
            open={open}
          />
        ) : mode === 'Simula' ? (
          <Simulation stats={stats} s={selected} hidden={hidden} stress={stress} />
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
                <PriceOrigin s={selected} book={book} />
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
            {!hidden && (
              <div className="desk-links">
                <button onClick={() => stress(selected.sector, -10)}>
                  <ShieldCheck />{' '}
                  <span>
                    Stress test<small>{selected.sector} · −10%</small>
                  </span>
                </button>
                <button onClick={() => estimate(selected)}>
                  <ChartNoAxesCombined />{' '}
                  <span>
                    Valutazione<small>{selected.symbol} · Scenari</small>
                  </span>
                </button>
                <button onClick={macro}>
                  <Activity />{' '}
                  <span>
                    Storia macro<small>Serie BCE</small>
                  </span>
                </button>
                <button onClick={analyst}>
                  <Sparkles />{' '}
                  <span>
                    Analista<small>Briefing e domande</small>
                  </span>
                </button>
              </div>
            )}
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
