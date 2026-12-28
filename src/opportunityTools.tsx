import { useState } from 'react'
import { fmt, pct, scenarios, tone, total, type Analysis } from './book.ts'
import { validIsin } from './isin.ts'
import { listing } from './market.ts'
import type { Idea } from './opportunities.ts'
import { impliedGrowth } from './valuationPaths.ts'
import { sectorModel } from './opportunityReview.ts'
import { sectorProjection, sectorInputs, type SectorModel } from './opportunitySector.ts'

const number = (text: string) =>
  /^-?\d+(?:[.,]\d+)?$/.test(text.trim()) ? Number(text.replace(',', '.')) : NaN

export function portfolioFit(idea: Idea, holdings: Analysis) {
  if (!holdings.nav || !holdings.rows.length) return 'Portafoglio senza posizioni valorizzate.'
  const held = holdings.rows.filter((s) => idea.isin && validIsin(idea.isin) && s.isin === idea.isin)
  const ambiguous = holdings.rows.some((s) => listing(s) === idea.code && (!s.isin || s.isin !== idea.isin))
  const sector = holdings.rows.filter(
    (s) => s.sector.trim().toLowerCase() === idea.sector.trim().toLowerCase(),
  )
  const weight = (rows: Analysis['rows']) => fmt(total(rows.map((s) => s.weight)))
  const identity = held.length
    ? `Già in portafoglio · ${weight(held)}% per ISIN.`
    : 'Nessuna corrispondenza per ISIN.'
  const exposure = sector.length
    ? `${idea.sector}: ${weight(sector)}% del portafoglio a parità di etichetta.`
    : `Nessuna etichetta identica a «${idea.sector}»: esposizione da verificare.`
  return `${identity}${ambiguous ? ' Stesso ticker e listino con ISIN assente o diverso: verifica la classe.' : ''} ${exposure}`
}

const inputs = {
  growth: 'Crescita EPS annua %',
  multiple: 'P/E in uscita ×',
  years: 'Orizzonte in anni',
  discount: 'Sconto annuo %',
}

function ideaModel(idea: Idea, form: Record<keyof typeof inputs, string>) {
  return {
    eps: idea.eps ?? NaN,
    date: idea.date,
    source: 'Screener',
    growth: number(form.growth),
    multiple: number(form.multiple),
    years: number(form.years),
    discount: number(form.discount),
  }
}
export function ideaScenarios(idea: Idea, form: Record<keyof typeof inputs, string>) {
  const paths = scenarios(ideaModel(idea, form), idea.price)
  return paths.every((p) => p.value > 0 && Number.isFinite(p.gap)) ? paths : []
}

export function IdeaScenarios({ idea }: { idea: Idea }) {
  const initial = { growth: '0', multiple: fmt(idea.pe), years: '5', discount: '9' }
  const [form, change] = useState(initial)
  const paths = ideaScenarios(idea, form)
  const currency = idea.code.endsWith('.US') ? '$' : '€'
  const amount = (n: number) => `${n < 0.0001 ? '< 0,0001' : fmt(n, n < 1 ? 4 : 2)} ${currency}`
  return (
    <details className="idea-lab">
      <summary>Simula il valore per azione</summary>
      <small>
        EPS dello screener {amount(idea.eps!)}. Ipotesi illustrative, non prezzi obiettivo. Il P/E iniziale è
        quello della chiusura rettificata.
      </small>
      <div className="idea-inputs">
        {(Object.keys(inputs) as (keyof typeof inputs)[]).map((key) => (
          <label key={key}>
            {inputs[key]}
            <input
              inputMode={key === 'years' ? 'numeric' : 'decimal'}
              value={form[key]}
              maxLength={12}
              onChange={(event) => change({ ...form, [key]: event.target.value })}
            />
          </label>
        ))}
      </div>
      <small>
        Valore attuale = EPS proiettato × P/E finale, scontato a oggi. Scarto rispetto alla chiusura, senza
        dividendi. Prudente ed espansivo variano crescita di ±5 punti e P/E di ±20%.
      </small>
      <div aria-live="polite">
        {paths.length > 0 && (
          <small>
            Crescita EPS annua incorporata nella chiusura con queste ipotesi:{' '}
            {pct(impliedGrowth(ideaModel(idea, form), idea.price))}.
          </small>
        )}
        {paths.length ? (
          paths.map((p) => (
            <div key={p.name} className="idea-path">
              <span>
                {p.name}
                <small>
                  EPS {pct(p.growth)} · {fmt(p.multiple)}×
                </small>
              </span>
              <span>
                {amount(p.value)}
                <strong className={tone(p.gap)}>{pct(p.gap)}</strong>
              </span>
            </div>
          ))
        ) : (
          <small className="amber">
            Crescita da −90 a 100%, P/E positivo fino a 500×, da 1 a 20 anni interi e sconto da 0 a 100%.
          </small>
        )}
      </div>
      <button type="button" className="text-button" onClick={() => change(initial)}>
        Ripristina ipotesi
      </button>
    </details>
  )
}

const fields = {
  bank: ['CET1 %', 'Requisito CET1 %', 'Crediti deteriorati lordi %'],
  insurance: ['Solvency II %', 'Combined ratio danni %'],
  life: ['Solvency II %'],
  property: ['LTV %', 'Occupazione %', 'FFO per azione · variazione annua %'],
}
type Model = keyof typeof fields
export function manualThresholds(model: Model, values: string[]) {
  const parsed = fields[model].map((_, i) => number(values[i] ?? ''))
  if (!parsed.every(Number.isFinite)) return 'Completa i valori con numeri decimali.'
  const [a, b, c] = parsed
  const invalid = 'Verifica le percentuali inserite.'
  const issues = []
  if (model === 'bank') {
    if (parsed.some((n) => n < 0 || n > 100) || !b) return invalid
    if (a < b + 2) issues.push('margine CET1 inferiore a 2 punti')
    if (c > 5) issues.push('crediti deteriorati oltre il 5%')
  } else if (model === 'property') {
    if (a < 0 || b < 0 || b > 100) return invalid
    if (a > 45) issues.push('LTV sopra il 45%')
    if (b < 90) issues.push('occupazione sotto il 90%')
    if (c < 0) issues.push('FFO per azione in calo')
  } else {
    if (a < 0 || b < 0) return invalid
    if (a < 150) issues.push('Solvency II sotto il 150%')
    if (model === 'insurance' && b >= 100) issues.push('combined ratio almeno al 100%')
  }
  return issues.length
    ? `Da approfondire: ${issues.join('; ')}.`
    : 'Entro le soglie indicative sui soli dati inseriti.'
}

export function SectorChecks({ sector }: { sector: string }) {
  const kind = sectorModel(sector)
  const [model, select] = useState<Model | ''>(kind === 'financial' || !kind ? '' : kind)
  const [values, update] = useState<string[]>([])
  if (!kind) return null
  return (
    <details className="idea-lab">
      <summary>Verifica manuale facoltativa</summary>
      <small>Usa dati dello stesso esercizio. I valori restano locali e non confermano l’opportunità.</small>
      {(kind === 'financial' || kind === 'insurance') && (
        <label>
          Comparto
          <select
            value={model}
            onChange={(e) => {
              select(e.target.value as Model | '')
              update([])
            }}
          >
            {kind === 'financial' && <option value="">Scegli il comparto</option>}
            {kind === 'financial' && <option value="bank">Banca</option>}
            <option value="insurance">Assicurazione con ramo danni</option>
            <option value="life">Assicurazione solo vita</option>
          </select>
        </label>
      )}
      {model && (
        <>
          <div className="idea-inputs">
            {fields[model].map((label, i) => (
              <label key={label}>
                {label}
                <input
                  inputMode="decimal"
                  maxLength={12}
                  value={values[i] ?? ''}
                  onChange={(e) => {
                    const next = [...values]
                    next[i] = e.target.value
                    update(next)
                  }}
                />
              </label>
            ))}
          </div>
          <small role="status">{manualThresholds(model, values)} Analisi parziale.</small>
          <SectorValuation key={model} model={model} checks={values} />
        </>
      )}
    </details>
  )
}

function SectorValuation({ model, checks }: { model: SectorModel; checks: string[] }) {
  const [form, set] = useState<Record<string, string>>({})
  const projection = sectorProjection(model, form, checks)
  return (
    <details className="idea-lab">
      <summary>Scenari di settore · valore attuale e distribuzioni</summary>
      <small>
        Valori per azione nella stessa valuta. Variazione del multiplo ±10% e di{' '}
        {model === 'property'
          ? 'crescita FFO e NAV netto delle distribuzioni'
          : model === 'insurance'
            ? 'combined ratio (in senso inverso)'
            : 'ROE'}{' '}
        ±2 punti. Le distribuzioni sono scontate alla fine di ogni anno.
      </small>
      <div className="idea-inputs">
        {sectorInputs(model).map(({ key, label }) => (
          <label key={key}>
            {label}
            <input
              inputMode="decimal"
              maxLength={14}
              value={form[key] ?? ''}
              onChange={(e) => set({ ...form, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {projection.error ? (
        <small>{projection.error}</small>
      ) : (
        <>
          {projection.capital !== undefined && (
            <small>Solvency II sotto stress: {fmt(projection.capital)}%</small>
          )}
          {projection.paths?.map((path) => {
            const r = path.history.at(-1)!
            return (
              <p key={path.name}>
                {path.name} · {fmt(r.value)} ({pct(r.gap)})
                {r.navValue !== undefined && ` · via NAV ${fmt(r.navValue)} (${pct(r.navGap!)})`}
                <small>
                  Distribuzioni incluse: {fmt(r.distributionsPV)}. Multiplo: {fmt(path.multiple)}×.
                </small>
              </p>
            )
          })}
        </>
      )}
    </details>
  )
}

export function CompareIdeas({ ideas }: { ideas: Idea[] }) {
  const [form, set] = useState({ years: '5', discount: '9', growth: '5', multiple: '15' })
  return (
    <details className="fact-map">
      <summary>Confronta le {ideas.length} tesi qualificate · ipotesi comuni</summary>
      <small>
        Stress test illustrativo sulla chiusura dello screener, non prezzi live né stime degli analisti. EPS
        senza dividendi. Scenari ±5 punti di crescita e ±20% sul multiplo.
      </small>
      <div className="idea-inputs">
        {(Object.keys(inputs) as (keyof typeof inputs)[]).map((key) => (
          <label key={key}>
            {inputs[key]}
            <input
              inputMode="decimal"
              maxLength={10}
              value={form[key]}
              onChange={(e) => set({ ...form, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {['Titolo', 'Crescita implicita', 'Prudente', 'Base', 'Espansivo'].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ideas.map((i) => {
              const paths = ideaScenarios(i, form)
              const implied = impliedGrowth(ideaModel(i, form), i.price)
              return (
                <tr key={i.code}>
                  <td>
                    {i.code}
                    <small>{i.date}</small>
                  </td>
                  {paths.length && Number.isFinite(implied) ? (
                    <>
                      <td>{pct(implied)}</td>
                      {paths.map((p) => (
                        <td key={p.name}>{pct(p.gap)}</td>
                      ))}
                    </>
                  ) : (
                    <td colSpan={4}>Verifica i parametri</td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </details>
  )
}
