import { useState } from 'react'
import { fmt, pct, today, type Book, type Position } from './book'
import { dcf } from './dcf'
import { statementKey } from './statementHistory'
import { sectorModel } from './opportunityReview'
import './statementMap.css'

const labels = {
  cash: 'FCFE per azione',
  years: 'Anni',
  growth: 'Crescita annua %',
  discount: 'Costo del capitale proprio %',
  terminal: 'Crescita perpetua %',
  date: 'Data della fonte',
  source: 'Fonte e ipotesi',
}
export function DcfDesk({ s, book, commit }: { s: Position; book: Book; commit: (b: Book) => void }) {
  const id = statementKey(s)
  const saved = book.dcf?.[id]
  const [form, set] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(
        saved ?? { cash: '', years: 5, growth: 5, discount: 10, terminal: 2, date: today(), source: '' },
      ).map(([k, v]) => [k, String(v)]),
    ),
  )
  const n = (key: string) =>
    /^-?\d+(?:[.,]\d+)?$/.test(form[key]) ? Number(form[key].replace(',', '.')) : NaN
  const m = {
    cash: n('cash'),
    years: n('years'),
    growth: n('growth'),
    discount: n('discount'),
    terminal: n('terminal'),
    date: form.date,
    source: form.source.trim(),
  }
  const result = dcf(m, s.price)
  if (sectorModel(s.sector))
    return (
      <small>
        Per questo settore usa i parametri specifici in Opportunità: non applichiamo un DCF standard.
      </small>
    )
  return (
    <details className="fact-map">
      <summary>DCF inverso · flusso di cassa per azione</summary>
      <p>
        Inserisci il flusso normalizzato disponibile per gli azionisti in {s.currency}, dopo investimenti e
        finanziamenti netti. Non usare la cassa operativa né l’utile. Ipotesi locali, non consenso.
      </p>
      <div className="idea-inputs">
        {Object.entries(labels).map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              type={key === 'date' ? 'date' : 'text'}
              maxLength={key === 'source' ? 180 : 14}
              inputMode={key === 'source' ? 'text' : 'decimal'}
              value={form[key]}
              onChange={(e) => set({ ...form, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {result ? (
        <>
          <p>
            Valore attuale {fmt(result.value)} {s.currency} · {pct(result.gap)} rispetto a {fmt(s.price)}.
            Crescita implicita {result.implied === null ? 'fuori intervallo' : pct(result.implied)}.
          </p>
          <small className={result.terminalWeight > 75 ? 'amber' : ''}>
            Il valore terminale pesa il {fmt(result.terminalWeight)}%. Seleziona un costo del capitale per
            verificare la sensibilità.
          </small>
          <div className="fact-tiles">
            {[-1, 0, 1].map((i) => {
              const discount = m.discount + i
              const r = dcf({ ...m, discount }, s.price)
              return (
                <button
                  key={i}
                  type="button"
                  disabled={!r}
                  aria-pressed={i === 0}
                  onClick={() => set({ ...form, discount: String(discount) })}
                >
                  {fmt(discount)}%<b>{r ? fmt(r.value) : '—'}</b>
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <small>
          Fonte, data, flusso positivo, 1–15 anni, crescita da −50 a 60%, costo da 1 a 50%, perpetuità da −5 a
          6% e almeno un punto sotto il costo.
        </small>
      )}
      <button
        type="button"
        className="secondary"
        disabled={!result || !id}
        onClick={() => commit({ ...book, dcf: { ...book.dcf, [id]: m } })}
      >
        Salva DCF
      </button>
      {!id && <small>Controlla sede, valuta e ISIN per salvare.</small>}
      {saved && (
        <small>
          Salvato · fonte del {saved.date} · {saved.source}
        </small>
      )}
    </details>
  )
}
