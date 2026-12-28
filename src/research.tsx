import { useState, type PointerEvent } from 'react'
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
import './trajectory.css'

const labels = {
  eps: 'Utile per azione',
  years: 'Orizzonte (anni)',
  growth: 'Crescita EPS annua (%)',
  multiple: 'P/E a scadenza',
  discount: 'Tasso di sconto (%)',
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
    </section>
  )
}

function Estimate({ book, s, save }: { book: Book; s: Position; save: (a: Assumptions) => void }) {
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
        <Instrument s={s} />
        <b>
          {fmt(s.price)} {s.currency}
        </b>
      </div>
      <Trajectory s={s} />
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
        rispetto all’ultimo prezzo in {s.currency}.
      </small>
      <div className="statusrow">
        <small>{saved ? 'Ultimo salvataggio: ' + dateLabel(saved.date) : 'Ipotesi non salvate'}</small>
        <button className="primary" disabled={!estimates.length || !a.source} onClick={() => save(a)}>
          Salva valutazione
        </button>
      </div>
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
      return { s, gap: model ? scenarios(model, s.price)[1]?.gap : null }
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
        save={(model) => commit({ ...book, models: { ...book.models, [chosen.id]: model } })}
      />
    </div>
  )
}
