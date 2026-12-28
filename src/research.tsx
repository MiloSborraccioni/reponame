import { useId, useState, type PointerEvent } from 'react'
import { ChevronsLeftRight, SlidersHorizontal } from 'lucide-react'
import {
  type Book,
  type Position,
  type Assumptions,
  scenarios,
  fmt,
  pct,
  tone,
  today,
  dateLabel,
} from './book'
import { Instrument } from './panels'
import { AnalystNote } from './analystNote'
import { valuationAmount as amount, valuationNote } from './portfolioNotes'
import { impliedGrowth, savedScenarios, sensitivity, valuationPaths } from './valuationPaths'
import { DcfDesk } from './dcfDesk'
import './trajectory.css'
import './valuationPaths.css'

const labels = {
  eps: 'Utile per azione',
  years: 'Orizzonte (anni)',
  growth: 'Crescita EPS annua (%)',
  multiple: 'P/E a scadenza',
  discount: 'Tasso di sconto (%)',
}

const levers = [
  { key: 'growth', label: 'Crescita', min: -90, max: 100, unit: '%' },
  { key: 'multiple', label: 'P/E', min: 0.1, max: 500, unit: '×' },
  { key: 'discount', label: 'Sconto', min: 0, max: 100, unit: '%' },
] as const

const colors = ['#ffba82', '#63eaff', '#ac99ff']
const yearX = (i: number) => 12 + (296 * i) / 19

function ScenarioPaths({
  s,
  model,
  estimates,
  emptyEPS,
  update,
}: {
  s: Position
  model: Assumptions
  estimates: ReturnType<typeof scenarios>
  emptyEPS: boolean
  update: (key: keyof Assumptions, value: number) => void
}) {
  const uid = useId()
  const [focus, select] = useState(1)
  const [future, showFuture] = useState(false)
  const [lever, choose] = useState(0)
  const measure = emptyEPS ? 'requiredEPS' : future ? 'exit' : 'value'
  const title = emptyEPS ? 'EPS di pareggio' : future ? 'Prezzo futuro' : 'Valore attuale'
  const paths = valuationPaths(model, s.price, measure)
  if (!paths.length) return <p>Controlla le ipotesi qui sotto per tracciare gli scenari.</p>

  const values = paths.flatMap((p) => p.points)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const y = (n: number) => 134 - (118 * (n - low)) / (high - low || 1)
  const index = model.years - 1
  const x = yearX(index)
  const selected = paths[focus]
  const horizon = `${model.years} ${model.years === 1 ? 'anno' : 'anni'}`
  const active = levers[lever]
  const adjust = (years: number) => update('years', Math.min(20, Math.max(1, years)))
  function scrub(e: PointerEvent<SVGSVGElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    const year = 1 + Math.round((((e.clientX - left) / width) * 320 - 12) / (yearX(1) - yearX(0)))
    if (year !== model.years) adjust(year)
  }
  return (
    <section className="vp-stage" aria-label="Scenari di valutazione">
      <div className="vp-heading">
        <div>
          <small>
            {title} · {s.currency}
          </small>
          <h2 style={{ color: colors[focus] }}>
            {selected.name} · {amount(selected.points[index])}
          </h2>
        </div>
        <b>{horizon}</b>
      </div>
      {!emptyEPS && (
        <div className="vp-switch">
          {['Valore attuale', 'Prezzo futuro'].map((name, i) => (
            <button key={name} aria-pressed={future === !!i} onClick={() => showFuture(!!i)}>
              {name}
            </button>
          ))}
        </div>
      )}
      <svg
        className="vp-plot"
        viewBox="0 0 320 178"
        preserveAspectRatio="none"
        role="slider"
        tabIndex={0}
        aria-label="Orizzonte di valutazione"
        aria-valuemin={1}
        aria-valuemax={20}
        aria-valuenow={model.years}
        aria-valuetext={`${horizon}, ${selected.name}, ${title} ${amount(selected.points[index])} ${s.currency}`}
        onKeyDown={(e) => {
          const steps: Record<string, number> = {
            ArrowLeft: -1,
            ArrowDown: -1,
            ArrowRight: 1,
            ArrowUp: 1,
            PageDown: -5,
            PageUp: 5,
            Home: -20,
            End: 20,
          }
          if (!(e.key in steps)) return
          e.preventDefault()
          adjust(model.years + steps[e.key])
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          scrub(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e)
        }}
      >
        <defs>
          {colors.map((color, i) => (
            <linearGradient key={color} id={`${uid}-surface-${i}`} x2="0" y2="1">
              <stop stopColor={color} stopOpacity=".46" />
              <stop offset="1" stopColor={color} stopOpacity=".02" />
            </linearGradient>
          ))}
          <linearGradient id={`${uid}-beam`}>
            <stop stopColor={colors[focus]} stopOpacity="0" />
            <stop offset="1" stopColor={colors[focus]} stopOpacity=".26" />
          </linearGradient>
        </defs>
        <g stroke="#70a3d338" strokeWidth=".7">
          {[16, 55, 95, 134, 140, 148, 158].map((v) => (
            <path key={v} d={`M12 ${v}H308`} strokeDasharray={v < 134 ? '2 4' : 'none'} />
          ))}
          {selected.points.map((_, i) => (
            <path key={i} d={`M${yearX(i)} 158L${40 + (240 * i) / 19} 134`} />
          ))}
        </g>
        <rect x={x - 12} y="5" width="12" height="153" fill={`url(#${uid}-beam)`} />
        <path d={`M${x} 5V158`} stroke={colors[focus]} strokeWidth="1" />
        {[0, 1, 2]
          .filter((i) => i !== focus)
          .concat(focus)
          .map((i) => {
            const points = paths[i].points
            const curve = points.map((v, j) => `${yearX(j)},${y(v)}`).join(' ')
            const color = colors[i]
            const height = y(points[index])
            return (
              <g key={i} opacity={i === focus ? 1 : 0.78}>
                <polygon
                  points={`${curve} 308,153 12,153`}
                  fill={`url(#${uid}-surface-${i})`}
                  opacity={i === focus ? 1 : 0.4}
                />
                <polyline
                  points={curve}
                  transform="translate(0,5)"
                  stroke={color}
                  strokeWidth="1"
                  opacity=".45"
                  fill="none"
                />
                <polyline points={curve} stroke={color} strokeWidth="6" opacity=".18" fill="none" />
                <polyline
                  className="vp-edge"
                  points={curve}
                  pathLength={1}
                  stroke={color}
                  strokeWidth={i === focus ? 2.6 : 1.6}
                  fill="none"
                />
                {points.map((v, j) => (
                  <path key={j} d={`M${yearX(j)} ${y(v)}v5`} stroke={color} strokeWidth=".8" opacity=".75" />
                ))}
                <circle cx={x} cy={height} r={i === focus ? 9 : 6} fill={color} opacity=".32" />
                <circle
                  cx={x}
                  cy={height}
                  r={i === focus ? 4.5 : 3}
                  fill="#fff"
                  stroke={color}
                  strokeWidth="2"
                />
              </g>
            )
          })}
        {[1, 5, 10, 15, 20].map((year) => (
          <text key={year} x={yearX(year - 1)} y="174" textAnchor="middle" fill="#bbd4ea">
            {year}
          </text>
        ))}
      </svg>
      <small className="vp-caption">
        <ChevronsLeftRight size={16} aria-hidden="true" /> Trascina per cambiare gli anni
      </small>
      <div className="vp-cards">
        {paths.map((path, i) => (
          <button
            key={path.name}
            aria-pressed={focus === i}
            style={{ color: colors[i] }}
            onClick={() => select(i)}
          >
            {path.name}
            <b>{amount(path.points[index])}</b>
          </button>
        ))}
      </div>
      <div className="vp-switch">
        {levers.map(({ label }, i) => (
          <button key={label} aria-pressed={lever === i} onClick={() => choose(i)}>
            {label}
          </button>
        ))}
      </div>
      <label className="vp-lever">
        <SlidersHorizontal size={15} aria-hidden="true" />
        <input
          type="range"
          aria-label={labels[active.key]}
          min={active.min}
          max={active.max}
          step="0.1"
          value={model[active.key]}
          onChange={(e) => update(active.key, +e.target.value)}
        />
        <b>
          {fmt(model[active.key], 1)}
          {active.unit}
        </b>
      </label>
      <AnalystNote {...valuationNote(s, model, estimates, selected)} />
    </section>
  )
}

function Trajectory({ s }: { s: Position }) {
  const [years, setYears] = useState(5)
  const [gain, change] = useState(100)
  const factor = 1 + gain / 100
  const annual = factor ** (1 / years)
  const y = (k: number) => 128 - (k - 0.5) * 44
  const x = (t: number) => 10 + (280 * t) / 10
  const end = x(years)
  const price = s.price * factor
  function project(e: PointerEvent<SVGSVGElement>) {
    const matrix = e.currentTarget.getScreenCTM()
    if (!matrix) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
    setYears(Math.max(1, Math.min(10, Math.round((p.x - x(0)) / (x(1) - x(0))))))
    change(Math.max(-50, Math.min(200, Math.round((100 * (y(1) - p.y)) / (y(1) - y(2))))))
  }
  const line = Array.from({ length: 41 }, (_, i) => {
    const t = (years * i) / 40
    return `${x(t)},${y(annual ** t)}`
  }).join(' ')
  return (
    <section className="trajectory">
      <div className="statusrow">
        <h2>Traiettoria del prezzo</h2>
        <small>Ipotesi</small>
      </div>
      <div className="statusrow">
        <div>
          <small>Prezzo obiettivo · {s.currency}</small>
          <strong>{fmt(price)}</strong>
        </div>
        <div>
          <small>Crescita annua richiesta</small>
          <strong className={tone(gain)}>{pct((annual - 1) * 100)}</strong>
        </div>
      </div>
      <svg
        viewBox="0 0 326 153"
        aria-hidden="true"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return
          e.currentTarget.setPointerCapture(e.pointerId)
          project(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) project(e)
        }}
      >
        <defs>
          <linearGradient id="pathFill" x2="0" y2="1">
            <stop stopColor="#4ceaff" stopOpacity=".32" />
            <stop offset="1" stopColor="#4ceaff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[1, 2, 3].map((k) => (
          <g key={k}>
            <path d={`M10 ${y(k)}H294`} stroke={k === 1 ? '#769bb6' : '#335369'} strokeDasharray="3 4" />
            <text x="302" y={y(k) + 4}>
              {k}×
            </text>
          </g>
        ))}
        <polygon points={`10,135 ${line} ${end},135`} fill="url(#pathFill)" />
        <polyline points={line} stroke="#4ceaff" strokeWidth="2.5" fill="none" />
        <path d={`M${end} ${y(factor)}V135`} stroke="var(--cyan)" strokeDasharray="2 3" />
        {Array.from({ length: 11 }, (_, i) => (
          <g key={i}>
            {i <= years && <circle cx={x(i)} cy={y(annual ** i)} r="3" fill="#baffff" />}
            <text x={x(i)} y="149" textAnchor="middle">
              {i}
            </text>
          </g>
        ))}
        <circle cx={end} cy={y(factor)} r="8" fill="#4ceaff44" stroke="var(--cyan)" />
      </svg>
      <small>Trascina il punto: a destra aumentano gli anni, in alto il prezzo obiettivo.</small>
      <label>
        Orizzonte · {years} {years === 1 ? 'anno' : 'anni'}
        <input type="range" min="1" max="10" value={years} onChange={(e) => setYears(+e.target.value)} />
      </label>
      <label>
        Variazione totale dal prezzo di partenza · {pct(gain)}
        <input type="range" min="-50" max="200" value={gain} onChange={(e) => change(+e.target.value)} />
      </label>
      <div className="trajectory-presets">
        {[-25, 50, 100, 200].map((k, i) => (
          <button key={k} aria-pressed={gain === k} onClick={() => change(k)}>
            {['−25%', '+50%', '2×', '3×'][i]}
          </button>
        ))}
      </div>
      <small>
        Da {fmt(s.price)} {s.currency}, crescita composta costante. Non è una previsione. Esclusi cambio,
        dividendi e costi. Le ipotesi qui sopra non modificano la valutazione.
      </small>
      <AnalystNote
        context={`${s.id} · traiettoria ipotetica`}
        title={
          gain < 0
            ? `Dopo un calo del ${fmt(-gain)}% serve un rialzo del ${fmt((1 / factor - 1) * 100)}% per recuperare.`
            : gain === 0
              ? 'Prezzo invariato: nessuna plusvalenza rispetto a oggi.'
              : `A P/E costante e con utili positivi, l’EPS dovrebbe crescere del ${fmt((annual - 1) * 100)}% annuo.`
        }
        positives={[]}
        risks={
          gain > 0
            ? [
                `Se il P/E finale fosse più basso del 20%, la crescita annua necessaria salirebbe al ${fmt(((factor / 0.8) ** (1 / years) - 1) * 100)}%.`,
              ]
            : []
        }
        watch="Confronta questo percorso con le ipotesi su utili e multipli negli scenari. Il prezzo obiettivo non è una stima del valore di oggi."
      />
    </section>
  )
}

function Sensitivity({
  s,
  model,
  emptyEPS,
  apply,
}: {
  s: Position
  model: Assumptions
  emptyEPS: boolean
  apply: (growth: number, multiple: number) => void
}) {
  const [cell, select] = useState([1, 1])
  const grid = sensitivity(model, s.price, emptyEPS)
  if (!grid.length) return null
  const selected = grid[cell[0]][cell[1]]
  const format = (value: number) => (emptyEPS ? amount(value) : pct(value))
  return (
    <div className="sensitivity">
      <h3>
        {emptyEPS ? 'EPS necessario oggi' : 'Scarto dal prezzo'} · {s.currency}
      </h3>
      <small>
        {emptyEPS
          ? 'Senza EPS osservato: utile per azione che giustificherebbe il prezzo, non una stima.'
          : `Crescita EPS annua implicita al P/E di base: ${pct(impliedGrowth(model, s.price))}.`}{' '}
        Sconto e orizzonte fissi. Scegli una combinazione.
      </small>
      <div className="sensitivity-grid" role="group" aria-label="Sensibilità alla crescita e al multiplo">
        <small>
          EPS ↓<br />
          P/E →
        </small>
        {grid[0].map(({ multiple }, i) => (
          <b key={i}>{fmt(multiple, 1)}×</b>
        ))}
        {grid.map((row, i) => (
          <div className="sensitivity-row" key={i}>
            <b>{fmt(row[0].growth, 1)}%</b>
            {row.map(({ value, growth, multiple }, j) => (
              <button
                key={j}
                type="button"
                disabled={value === null}
                aria-label={`Crescita ${growth}%, P/E ${fmt(multiple, 2)}: ${value === null ? 'fuori intervallo' : format(value)}`}
                className={emptyEPS ? '' : tone(value ?? 0)}
                aria-pressed={cell[0] === i && cell[1] === j}
                onClick={() => select([i, j])}
              >
                {value === null ? '—' : format(value)}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="statusrow">
        <small aria-live="polite">
          Crescita {pct(selected.growth)} · P/E {fmt(selected.multiple)}× ·{' '}
          {selected.value === null
            ? 'Fuori intervallo'
            : emptyEPS
              ? `EPS ${format(selected.value)} ${s.currency}`
              : `Valore ${amount(s.price * (1 + selected.value / 100))} ${s.currency}`}
        </small>
        <button
          type="button"
          className="secondary"
          disabled={selected.value === null || (cell[0] === 1 && cell[1] === 1)}
          onClick={() => apply(selected.growth, selected.multiple)}
        >
          Usa nella bozza
        </button>
      </div>
    </div>
  )
}

function Estimate({
  book,
  s,
  save,
  commit,
}: {
  book: Book
  s: Position
  save: (a: Assumptions) => void
  commit: (b: Book) => void
}) {
  const saved = book.models?.[s.id]
  const [form, setForm] = useState<Record<string, string>>({
    eps: saved ? String(saved.eps) : '',
    growth: String(saved?.growth ?? 10),
    multiple: String(saved?.multiple ?? 20),
    discount: String(saved?.discount ?? 9),
    years: String(saved?.years ?? 5),
    source: saved?.source ?? '',
  })
  const num = (key: string) => (form[key]?.trim() ? Number(form[key].replace(',', '.')) : NaN)
  const a = {
    eps: num('eps'),
    years: num('years'),
    growth: num('growth'),
    multiple: num('multiple'),
    discount: num('discount'),
    source: form.source.trim(),
    date: today(),
  }
  const estimates = scenarios(a, s.price)
  const field = (key: string) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  })
  return (
    <section className="panel pad">
      <div className="panel-title">
        <Instrument s={s} book={book} />
        <b>
          {fmt(s.price)} {s.currency}
        </b>
      </div>
      <ScenarioPaths
        s={s}
        model={a}
        estimates={estimates}
        emptyEPS={!form.eps.trim()}
        update={(key, value) => setForm({ ...form, [key]: String(value) })}
      />
      <h2>Valutazione per multipli</h2>
      <p>
        Inserisci l’utile per azione normalizzato nella valuta della quotazione, corretto per eventuali ADR.
        Le ipotesi iniziali sono illustrative, non stime di consenso.
      </p>
      <div className="fields">
        {Object.entries(labels).map(([key, name]) => (
          <label key={key}>
            {name}
            {key === 'eps' ? ' · ' + s.currency : ''}
            <input {...field(key)} inputMode="decimal" placeholder={key === 'eps' ? 'EPS positivo' : ''} />
          </label>
        ))}
        <label>
          Fonte e periodo
          <input {...field('source')} placeholder="Bilancio, esercizio, pagina" />
        </label>
      </div>
      {estimates.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Crescita</th>
                <th>P/E</th>
                <th>Prezzo futuro</th>
                <th>Valore attuale</th>
                <th>Scarto</th>
              </tr>
            </thead>
            <tbody>
              {estimates.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{fmt(r.growth, 1)}%</td>
                  <td>{fmt(r.multiple, 1)}×</td>
                  <td>{fmt(r.exit)}</td>
                  <td>{fmt(r.value)}</td>
                  <td className={tone(r.gap)}>{pct(r.gap)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          EPS positivo, orizzonte 1–20 anni, crescita −90% / +100%, P/E positivo fino a 500 e sconto 0–100%.
          Per salvare indica anche la fonte.
        </p>
      )}
      <small>
        Prezzo futuro = EPS capitalizzato × P/E finale. Valore attuale = prezzo futuro scontato, senza
        dividendi. Gli scenari laterali variano la crescita di ±5 punti e il multiplo di ±20%. Lo scarto è
        rispetto al prezzo indicato in {s.currency}.
      </small>
      <div className="statusrow">
        <small>{saved ? 'Ultimo salvataggio: ' + dateLabel(saved.date) : 'Ipotesi non salvate'}</small>
        <button className="primary" disabled={!estimates.length || !a.source} onClick={() => save(a)}>
          Salva valutazione
        </button>
      </div>
      <DcfDesk key={s.isin} {...{ book, s, commit }} />
      <Sensitivity
        key={`${a.growth}:${a.multiple}`}
        s={s}
        model={a}
        emptyEPS={!form.eps.trim()}
        apply={(growth, multiple) =>
          setForm({ ...form, growth: String(growth), multiple: String(+multiple.toPrecision(12)) })
        }
      />
      <details className="vp-goal">
        <summary>Traiettoria del prezzo · Simula un obiettivo</summary>
        <Trajectory s={s} />
      </details>
    </section>
  )
}

export function Research({
  book,
  rows,
  commit,
  initial,
}: {
  book: Book
  rows: Position[]
  commit: (b: Book) => void
  initial?: string
}) {
  const [id, select] = useState(initial ?? rows[0]?.id)
  const chosen = rows.find((s) => s.id === id) ?? rows[0]
  if (!chosen) return <p>Inserisci una posizione per confrontare gli scenari.</p>
  const ranked = rows
    .map((s) => {
      const model = book.models?.[s.id]
      return { s, gap: savedScenarios(model, s.price)[1]?.gap ?? null }
    })
    .sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity))
  return (
    <div className="split research">
      <section className="panel">
        <select
          className="trajectory-select"
          aria-label="Titolo da valutare"
          value={chosen.id}
          onChange={(e) => select(e.target.value)}
        >
          {ranked.map(({ s, gap }) => (
            <option key={s.id} value={s.id}>
              {s.symbol} · {s.name} · {s.exchange} {gap == null ? '' : pct(gap)}
            </option>
          ))}
        </select>
        <div className="panel-title">
          <h2>Confronto titoli</h2>
          <small>Scarto base</small>
        </div>
        {ranked.map(({ s, gap }) => (
          <button
            key={s.id}
            className={'estimate-row ' + (s.id === chosen.id ? 'selected' : '')}
            onClick={() => select(s.id)}
          >
            <Instrument s={s} />
            <span className={tone(gap ?? 0)}>{gap == null ? 'Da stimare' : pct(gap)}</span>
          </button>
        ))}
      </section>
      <Estimate
        key={chosen.id}
        s={chosen}
        book={book}
        commit={commit}
        save={(model) => commit({ ...book, models: { ...book.models, [chosen.id]: model } })}
      />
    </div>
  )
}
