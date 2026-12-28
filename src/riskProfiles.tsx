import { useState } from 'react'
import { eur, fmt, today, type Position, type Book } from './book'
import {
  areas,
  macro,
  regions,
  drivers,
  matched,
  saveHypotheses,
  scenario,
  validRiskHypotheses,
  type Profile,
  type RiskHypotheses,
} from './riskLabFactors'

export function RiskProfiles({
  book,
  rows,
  commit,
}: {
  book: Book
  rows: Position[]
  commit: (next: Book) => void
}) {
  const [draft, set] = useState<RiskHypotheses>(book.riskHypotheses ?? { profiles: {}, shocks: {} })
  const [id, select] = useState(rows[0]?.id)
  const s = rows.find((r) => r.id === id) ?? rows[0]
  if (!s) return null
  const p: Profile = matched(draft, s) ?? {
    name: s.name,
    isin: s.isin,
    currency: s.currency,
    source: '',
    date: today(),
    shares: {},
    betas: {},
  }
  function edit(patch: Partial<Profile>) {
    set({ ...draft, profiles: { ...draft.profiles, [s.id]: { ...p, ...patch } } })
  }
  function remove() {
    const profiles = { ...draft.profiles }
    delete profiles[s.id]
    set({ ...draft, profiles })
  }
  const valid = validRiskHypotheses(draft)
  const model =
    valid &&
    scenario(
      rows.map((r) => r.value),
      rows.map((r) => matched(draft, r)),
      draft.shocks,
    )
  function input(
    label: string,
    key: string,
    obj: Record<string, number>,
    update: (values: Record<string, number>) => void,
  ) {
    return (
      <label key={key}>
        {label}
        <input
          type="number"
          step="any"
          value={obj[key] ?? ''}
          onChange={(e) => {
            const v = { ...obj }
            if (!e.target.value) delete v[key]
            else v[key] = e.target.valueAsNumber
            update(v)
          }}
        />
      </label>
    )
  }
  return (
    <details id="risk-joint" className="panel pad rl">
      <summary>Rischi comuni · esposizioni salvate della holding</summary>
      <p>
        Intero portafoglio visualizzato, senza acquisti simulati. Le aree sono quote dei ricavi; i
        coefficienti indicano la variazione % del titolo in euro per un punto di shock, comprensiva del
        cambio. Nessuna stima automatica dalla sede di quotazione.
      </p>
      <select aria-label="Profilo di rischio" value={s.id} onChange={(e) => select(e.target.value)}>
        {rows.map((r) => (
          <option key={r.id} value={r.id}>
            {r.id} · {matched(draft, r)?.source || 'Da compilare'}
          </option>
        ))}
      </select>
      <div className="rl-fields">
        <label>
          Fonte o ipotesi
          <input maxLength={240} value={p.source} onChange={(e) => edit({ source: e.target.value })} />
        </label>
        <label>
          Riferimento
          <input type="date" max={today()} value={p.date} onChange={(e) => edit({ date: e.target.value })} />
        </label>
      </div>
      <h3>Distribuzione ricavi · %</h3>
      <div className="rl-fields">
        {areas.map((k) => input(regions[k], k, p.shares, (shares) => edit({ shares })))}
      </div>
      <h3>Sensibilità del titolo · da −20 a +20</h3>
      <div className="rl-fields">
        {macro.map((k) => input(drivers[k], k, p.betas, (betas) => edit({ betas })))}
      </div>
      <button className="text-button" onClick={remove}>
        Azzera profilo in bozza
      </button>
      <h3>Shock simultanei sul portafoglio</h3>
      <div className="rl-fields">
        {macro.map((k) =>
          input(
            drivers[k] + (['oil', 'usd'].includes(k) ? ' · % (±50)' : ' · punti (±5)'),
            k,
            draft.shocks,
            (shocks) => set({ ...draft, shocks }),
          ),
        )}
      </div>
      {!model ? (
        <p className="amber">
          Verifica fonte, data, intervalli e somma delle quote (massimo 100%) per ciascun profilo.
        </p>
      ) : (
        <>
          <div className="fact-tiles">
            {model.effects
              .filter((x) => draft.shocks[x.key])
              .map((x) => (
                <div key={x.key}>
                  {drivers[x.key]}
                  <b>{x.amount === null ? '—' : eur(x.amount)}</b>
                  <small>Coperto {fmt(x.coverage * 100)}%</small>
                </div>
              ))}
          </div>
          <p>
            Effetto congiunto: {model.joint.amount === null ? 'non calcolabile' : eur(model.joint.amount)} ·
            copertura {fmt(model.joint.coverage * 100)}%. Somma lineare limitata a −100% per titolo. Solo
            posizioni con tutti i coefficienti attivi. Zero esplicito incluso.
          </p>
          {rows.map(
            (r, i) =>
              model.joint.contributions[i] !== null && (
                <small key={r.id}>
                  {r.id} · {eur(model.joint.contributions[i]!)}
                </small>
              ),
          )}
          <p>Ricavi mappati per peso di portafoglio: {fmt((100 * model.mapped) / model.nav)}%</p>
          {model.geography.map(
            (g) =>
              g.amount !== null && (
                <small key={g.key}>
                  {regions[g.key]} · {fmt((100 * g.amount) / model.nav)}%
                </small>
              ),
          )}
        </>
      )}
      <button className="secondary" disabled={!valid} onClick={() => commit(saveHypotheses(book, draft))}>
        Salva profili e shock
      </button>
    </details>
  )
}
