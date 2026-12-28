import { useId, useMemo, useState } from 'react'
import { ArrowUpRight, ChevronDown, Columns2, RotateCcw, X } from 'lucide-react'
import {
  calendarDate,
  dateLabel,
  eur,
  fmt,
  pct,
  signed,
  today,
  tone,
  total,
  type Analysis,
  type Book,
  type Position,
} from './book'
import { peerResearch, peerSelection, peerShock } from './peerModel'
import { valuationAmount } from './portfolioNotes'
import { PriceOrigin } from './priceOrigin'
import './peerDesk.css'

type Props = { book: Book; stats: Analysis; open: (s: Position) => void }
type Shock = ReturnType<typeof peerShock>
type Research = ReturnType<typeof peerResearch>
const defaults = { move: -10, dollar: -5 }
const clean = (n: number) => (Math.abs(n) < 0.005 ? 0 : n)
const money = (n: number) => `${signed(clean(n))} €`
const pp = (n: number) => `${signed(clean(n))} pp`
const date = (day?: string) => (calendarDate(day) ? dateLabel(day) : 'senza data')

function Slider({
  label,
  value,
  limit,
  change,
}: {
  label: string
  value: number
  limit: number
  change: (n: number) => void
}) {
  return (
    <label className="peer-slider">
      <span>
        {label}
        <b>
          {value > 0 ? '+' : ''}
          {value}%
        </b>
      </span>
      <input
        type="range"
        min={-limit}
        max={limit}
        value={value}
        aria-label={label}
        aria-valuetext={`${value}%`}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
    </label>
  )
}

function Impact({
  label,
  result,
  whole = false,
}: {
  label: string
  result: Shock['group']
  whole?: boolean
}) {
  return (
    <div>
      <small>{label}</small>
      <b className={tone(clean(result.points))}>{whole ? pct(clean(result.points)) : pp(result.points)}</b>
      <small>{money(result.impact)}</small>
    </div>
  )
}

function Exposure({ row, scale }: { row: Shock['rows'][number]; scale: number }) {
  const { s, sector, points, impact, pricePoints } = row
  const x = (n: number) => 50 + (48 * n) / scale
  return (
    <>
      <div>
        <small>Peso · {s.sector}</small>
        <b>{fmt(s.weight)}%</b>
        <div className="peer-sector" aria-hidden="true">
          <i style={{ width: `${sector}%` }} />
          <i style={{ width: `${s.weight}%` }} />
        </div>
        <small>Settore {fmt(sector, 1)}%</small>
        <small>{eur(s.value)}</small>
      </div>
      <div>
        <small>Dal carico</small>
        <b className={tone(clean(s.ret))}>{pct(clean(s.ret))}</b>
        <small>{money(s.pl)}</small>
        <small>
          Prezzo {valuationAmount(s.price)} {s.currency}
        </small>
      </div>
      <div className="peer-effect">
        <small>Shock in euro {pct(clean((100 * impact) / s.value))} · Contributo</small>
        <div className="peer-numbers">
          <b className={tone(clean(points))}>{pp(points)}</b>
          <span>{money(impact)}</span>
        </div>
        <div className={`peer-bridge ${tone(clean(points))}`} aria-hidden="true">
          <i style={{ left: `${Math.min(50, x(points))}%`, width: `${Math.abs(x(points) - 50)}%` }} />
          <span style={{ left: `${x(pricePoints)}%` }} />
        </div>
        <small>
          Solo prezzi {pp(pricePoints)} · Cambio {pp(points - pricePoints)}
        </small>
      </div>
    </>
  )
}

function Thesis({
  s,
  research,
  day,
  scale,
}: {
  s: Position
  research: Research
  day: string
  scale: number
}) {
  const { thesis, floor, target, ratio, valuation } = research
  const review = thesis?.review
  const x = (gap: number) => `${50 + (48 * gap) / scale}%`
  return (
    <>
      <div className="peer-idea">
        <small>
          {thesis?.strategy || 'Tesi'} · {thesis?.state || 'Da definire'}
        </small>
        <p>{thesis?.idea?.trim() || 'Tesi non scritta'}</p>
        {thesis?.invalid?.trim() && <small>Invalidazione · {thesis.invalid}</small>}
        {calendarDate(review) && (
          <small className={review <= day ? 'amber' : ''}>Revisione · {date(review)}</small>
        )}
      </div>
      <div>
        <small>Prezzo · {s.currency}</small>
        <b>{valuationAmount(s.price)}</b>
        <small className={target && target.gap <= 0 ? 'amber' : ''}>
          Obiettivo {target ? `${valuationAmount(target.value)} (${pct(clean(target.gap))})` : '—'}
        </small>
        <small className={floor && floor.gap >= 0 ? 'amber' : ''}>
          Soglia {floor ? `${valuationAmount(floor.value)} (${pct(clean(floor.gap))})` : '—'}
        </small>
        {ratio != null && <small>Rialzo / ribasso {valuationAmount(ratio)}×</small>}
      </div>
      <div>
        <small>Valore attuale · Base</small>
        {valuation ? (
          <>
            <div className="peer-numbers">
              <b>
                {valuationAmount(valuation.base.value)} {s.currency}
              </b>
              <span className={tone(clean(valuation.base.gap))}>{pct(clean(valuation.base.gap))}</span>
            </div>
            <div className="peer-bridge peer-range" aria-hidden="true">
              <i style={{ left: x(valuation.low.gap), right: x(-valuation.high.gap) }} />
              <span style={{ left: x(valuation.base.gap) }} />
            </div>
            <small>
              Prudente {pct(clean(valuation.low.gap))} · Espansivo {pct(clean(valuation.high.gap))}
            </small>
            <small>
              Crescita EPS annua: {pct(clean(valuation.growth))} implicita, {pct(valuation.model.growth)}{' '}
              ipotizzata
            </small>
            <small>
              {valuation.model.years} {valuation.model.years === 1 ? 'anno' : 'anni'} · P/E finale{' '}
              {valuationAmount(valuation.model.multiple)}× · Sconto {fmt(valuation.model.discount, 1)}%
            </small>
            <small>
              {date(valuation.model.date)} · Fonte EPS: {valuation.model.source}
            </small>
          </>
        ) : (
          <small>Nessuna stima valida</small>
        )}
      </div>
    </>
  )
}

export function PeerDesk({ book, stats, open }: Props) {
  const panel = useId()
  const [expanded, expand] = useState(false)
  const [research, showResearch] = useState(false)
  const [choice, choose] = useState<string[]>([])
  const [shock, setShock] = useState(defaults)
  const selected = useMemo(() => peerSelection(stats.rows, choice), [stats.rows, choice])
  const ids = useMemo(() => selected.map((s) => s.id), [selected])
  const options = useMemo(
    () =>
      expanded
        ? stats.rows
            .filter((s) => !ids.includes(s.id))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} · {s.name} · {fmt(s.weight, 1)}%
              </option>
            ))
        : [],
    [stats.rows, ids, expanded],
  )
  if (selected.length < 2) return null
  const weight = total(selected.map((s) => s.weight))
  const day = today()
  const result = peerShock(stats, selected, shock.move, shock.dollar)
  const notes = selected.map((s) => peerResearch(book, s, day))
  const effectScale =
    Math.max(...result.rows.flatMap((r) => [Math.abs(r.points), Math.abs(r.pricePoints)])) || 1
  const gapScale =
    Math.max(
      0,
      ...notes.flatMap(({ valuation: v }) => (v ? [Math.abs(v.low.gap), Math.abs(v.high.gap)] : [])),
    ) || 1
  const uniqueSymbols = new Set(selected.map((s) => s.symbol)).size === selected.length
  function reset() {
    choose([])
    setShock(defaults)
    showResearch(false)
  }
  return (
    <section className="peer-desk" aria-label="Confronto posizioni">
      <button
        type="button"
        className="peer-toggle"
        aria-expanded={expanded}
        aria-controls={panel}
        onClick={() => expand(!expanded)}
      >
        <Columns2 size={19} />
        <strong>Confronta posizioni</strong>
        <span className="peer-summary">
          {selected.map((s) => (uniqueSymbols ? s.symbol : s.id)).join(' · ')}
          <span className="peer-strip" aria-hidden="true">
            {selected.map((s) => (
              <i key={s.id} style={{ width: `${s.weight}%` }} />
            ))}
          </span>
          <b>Peso {fmt(weight, 1)}%</b>
        </span>
        <ChevronDown size={18} />
      </button>
      <div hidden={!expanded} id={panel}>
        {expanded && (
          <>
            <div className="peer-toolbar">
              <div>
                <button type="button" aria-pressed={!research} onClick={() => showResearch(false)}>
                  Rischio
                </button>
                <button type="button" aria-pressed={research} onClick={() => showResearch(true)}>
                  Tesi e valore
                </button>
              </div>
              {selected.length < 4 && options.length > 0 && (
                <select
                  aria-label="Aggiungi una posizione"
                  value=""
                  onChange={(e) => choose([...ids, e.target.value])}
                >
                  <option value="" disabled>
                    ＋ Aggiungi
                  </option>
                  {options}
                </select>
              )}
              <button type="button" onClick={reset}>
                <RotateCcw size={14} />
                Ripristina
              </button>
            </div>
            {!research && (
              <div className="peer-scenario">
                <div className="peer-sliders">
                  <Slider
                    label="Tutti i prezzi"
                    limit={60}
                    value={shock.move}
                    change={(move) => setShock({ ...shock, move })}
                  />
                  {stats.usd > 0 && (
                    <Slider
                      label="USD in euro"
                      limit={30}
                      value={shock.dollar}
                      change={(dollar) => setShock({ ...shock, dollar })}
                    />
                  )}
                </div>
                <div className="peer-totals" role="status" aria-atomic="true">
                  <Impact label="Selezione" result={result.group} />
                  <Impact label="Altri titoli" result={result.rest} />
                  <Impact label="Portafoglio" result={result.whole} whole />
                </div>
              </div>
            )}
            {result.rows.map((row, i) => {
              const { s } = row
              return (
                <article
                  key={s.id}
                  aria-label={s.id}
                  className={`peer-row${research ? ' peer-research' : ''}`}
                >
                  <div className="peer-name">
                    <div>
                      <select
                        aria-label={`Sostituisci ${s.id}`}
                        value={s.id}
                        disabled={!options.length}
                        onChange={(e) => choose(ids.map((id) => (id === s.id ? e.target.value : id)))}
                      >
                        <option value={s.id}>
                          {s.symbol} · {s.exchange}
                        </option>
                        {options}
                      </select>
                      {selected.length > 2 && (
                        <button
                          type="button"
                          aria-label={`Rimuovi ${s.id}`}
                          onClick={() => choose(ids.filter((id) => id !== s.id))}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Apri dossier ${s.id} · ${s.name}`}
                      onClick={() => open(s)}
                    >
                      {s.name}
                      <ArrowUpRight size={15} />
                    </button>
                    <PriceOrigin s={s} book={book} />
                  </div>
                  {research ? (
                    <Thesis s={s} research={notes[i]} day={day} scale={gapScale} />
                  ) : (
                    <Exposure row={row} scale={effectScale} />
                  )}
                </article>
              )
            })}
            <div className="peer-notes">
              {research ? (
                <small>
                  Livelli personali e scarti dal prezzo indicato. La fascia va dal valore prudente
                  all’espansivo, il punto indica la base e il centro il prezzo. La crescita implicita
                  giustifica il prezzo a parità di P/E finale e sconto. Ipotesi salvate con data e fonte, non
                  previsioni.
                </small>
              ) : (
                <>
                  {stats.usd > 0 && (
                    <small>
                      <strong>Titoli in USD selezionati: {fmt(result.usdWeight)}% del portafoglio.</strong>{' '}
                      Effetto cambio dopo lo shock sui prezzi: {money(result.fx)}. La valuta di quotazione non
                      descrive i ricavi.
                    </small>
                  )}
                  <small>
                    Shock ipotetico a quantità fisse: barre centrate su zero, punto a cambio invariato.
                    Contributi in punti percentuali (pp) sul portafoglio iniziale. Dal carico: prezzi in
                    valuta di quotazione e P/L in euro, senza dividendi né cambio storico.
                  </small>
                </>
              )}
              <small>
                {book.demo && 'Simulazione · '}Prezzi in archivio: {date(book.quoteDate ?? book.asOf)}. Le
                quotazioni in sessione possono avere date diverse.
                {stats.usd > 0 && ` EUR/USD ${fmt(book.fx, 4)} · ${date(book.fxDate)}.`}
              </small>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
