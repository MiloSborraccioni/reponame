import { useState } from 'react'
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

const labels = {
  eps: 'Utile per azione',
  years: 'Orizzonte (anni)',
  growth: 'Crescita EPS annua (%)',
  multiple: 'P/E a scadenza',
  discount: 'Tasso di sconto (%)',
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
}: {
  book: Book
  rows: Position[]
  commit: (b: Book) => void
}) {
  const [id, select] = useState(rows[0]?.id)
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
