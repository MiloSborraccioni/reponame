import { useEffect, useMemo, useRef, useState } from 'react'
import { ChartNoAxesCombined, Download } from 'lucide-react'
import { analyze, dateLabel, eur, fmt, pct, total, type Book, type Position } from './book'
import { feedIdentity, listing } from './market'
import ecb from './ecb.json'
import {
  align,
  basketLimit,
  correlations,
  clusters,
  factors,
  histories,
  percentiles,
  risk,
  simulate,
  type Exposure,
} from './riskLabModel'
import './riskLab.css'

const fx = ecb.find((s) => s.key === 'EXR/D.USD.EUR.SP00.A')!.points
const percent = (x: number) => fmt(x * 100) + '%'
const palette = [
  '#ff798d',
  '#ff977c',
  '#ffb777',
  '#fcd18b',
  '#e4dfbf',
  '#fff',
  '#99eadf',
  '#5fdbd6',
  '#4cd6ff',
  '#73aeff',
  '#ae95ff',
]

function Surface({ daily, capital }: { daily?: number[]; capital: number }) {
  const [vol, setVol] = useState(20)
  const [step, seek] = useState(9)
  const [depth, tilt] = useState(120)
  const mesh = useMemo(() => simulate(vol / 100, daily), [daily, vol])
  const scale = Math.max(0.001, ...mesh.flat().map(Math.abs))
  const project = (t: number, p: number, value = mesh[t][p]) => {
    const z = (percentiles[p] - 5) / 90
    return [
      34 + ((510 - depth) * t) / 18 + depth * z,
      186 + depth / 4 - (depth * z) / 2 - (62 * t) / 18 - (70 * value) / scale,
    ]
  }
  const trace = (p: number) => mesh.map((_, t) => project(t, p).join(','))
  const cross = (t: number, floor = false) =>
    percentiles.map((_, p) => project(t, p, floor ? 0 : undefined).join(',')).join(' ')
  return (
    <div className="rl-grid">
      <div>
        <h3>Monte Carlo · {daily ? 'campione storico' : 'ipotesi libera'}</h3>
        {!daily && (
          <label>
            Volatilità annua ipotetica · {vol}%
            <input type="range" min="1" max="80" value={vol} onChange={(e) => setVol(+e.target.value)} />
          </label>
        )}
        <div className="rl-results" aria-live="polite">
          {[0, 5, 10].map((p) => (
            <div key={p}>
              <small>
                P{percentiles[p]} · {pct(100 * mesh[step][p])}
              </small>
              <strong style={{ color: palette[p] }}>{eur(capital * (1 + mesh[step][p]))}</strong>
            </div>
          ))}
        </div>
        <p>
          1.000 percorsi · seme fisso.{' '}
          {daily
            ? 'Ricampionamento indipendente di sedute con reinserimento; include la media storica e ignora i regimi.'
            : 'Moto browniano geometrico a rendimento atteso nullo. Volatilità scelta, non stimata; l’acquisto cambia solo il capitale.'}{' '}
          Scenari, non previsioni.
        </p>
      </div>
      <div>
        <svg
          viewBox="0 0 600 322"
          role="img"
          aria-label="Superficie 3D dei rendimenti: tempo verso destra, percentili dal 5° al 95° in profondità, rendimento in altezza. Valori principali a fianco."
        >
          {mesh.map((_, t) => (
            <polyline key={t} points={cross(t, true)} fill="none" stroke="#34475c" />
          ))}
          {percentiles.map((p, i) => (
            <g key={p}>
              <polyline
                points={mesh.map((_, t) => project(t, i, 0)).join(' ')}
                fill="none"
                stroke="#34475c"
              />
              {i > 0 && (
                <polygon
                  fill={palette[i]}
                  fillOpacity=".29"
                  points={[...trace(i), ...trace(i - 1).reverse()].join(' ')}
                />
              )}
              <polyline
                points={trace(i).join(' ')}
                fill="none"
                stroke={palette[i]}
                style={{ strokeWidth: i === 5 ? 3 : 1.6 }}
              />
            </g>
          ))}
          {mesh.map((_, t) => (
            <polyline key={t} points={cross(t)} fill="none" stroke="#fff" opacity={t === step ? 1 : 0.2} />
          ))}
          {[0, 5, 10].map((p) => {
            const [x, y] = project(step, p)
            const [end, h] = project(18, p)
            return (
              <g key={p}>
                <circle cx={x} cy={y} r="6" fill={palette[p]} stroke="#061221" />
                <text x={end + 9} y={h + 5} fill={palette[p]}>
                  P{percentiles[p]}
                </text>
              </g>
            )
          })}
          <text x="26" y="304" fill="#a9bed6">
            Oggi
          </text>
          <text x="450" y="314" fill="#a9bed6">
            126 sedute
          </text>
        </svg>
        <div className="rl-fields">
          <label>
            Orizzonte · {step * 7} sedute
            <input type="range" min="1" max="18" value={step} onChange={(e) => seek(+e.target.value)} />
          </label>
          <label>
            Profondità 3D
            <input type="range" min="65" max="160" value={depth} onChange={(e) => tilt(+e.target.value)} />
          </label>
        </div>
        <small>P5: il 5% dei valori simulati è pari o inferiore alla soglia. Piano grigio: 0%.</small>
      </div>
    </div>
  )
}

function Coverage({ rows, values }: { rows: Position[]; values: number[] }) {
  const [area, region] = useState('Italia')
  const [factor, choose] = useState('Tassi BCE')
  const [inputs, edit] = useState<Record<string, Exposure>>({})
  const [shock, move] = useState(1)
  const data = rows.map((r) => inputs[r.id] ?? {})
  const { mapped, regional, sensitive, impact } = factors(values, data, shock)
  const nav = total(values)
  return (
    <details>
      <summary>Geografia dei ricavi e fattori macro</summary>
      <p>
        Ipotesi locali sul paniere simulato. Inserisci dati per singolo titolo; celle vuote escluse, zero
        esplicito incluso. Cambiare area o fattore azzera la relativa colonna.
      </p>
      <div className="rl-fields">
        <label>
          Area dei ricavi
          <select
            value={area}
            onChange={(e) => {
              region(e.target.value)
              edit(Object.fromEntries(rows.map((r, i) => [r.id, { beta: data[i].beta }])))
            }}
          >
            {[
              'Italia',
              'Europa',
              'Nord America',
              'Asia',
              'America Latina',
              'Africa',
              'Oceania',
              'Cina',
              'Stati Uniti',
            ].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label>
          Fattore
          <select
            value={factor}
            onChange={(e) => {
              choose(e.target.value)
              edit(Object.fromEntries(rows.map((r, i) => [r.id, { share: data[i].share }])))
            }}
          >
            {['Tassi BCE', 'Inflazione', 'Crescita PIL', 'Tassi Fed'].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label>
          Shock · {pct(shock).replace('%', ' pp')}
          <input
            type="range"
            min="-5"
            max="5"
            step=".25"
            value={shock}
            onChange={(e) => move(+e.target.value)}
          />
        </label>
      </div>
      <p>
        Ricavi: quota in {area}, pesata per il capitale. Sensibilità: variazione % del titolo per +1 punto
        percentuale di {factor} (da −20 a +20). Impatto lineare, senza interazioni.
      </p>
      {rows.map((r, i) => (
        <div className="rl-exposure" key={r.id}>
          <b>{r.id}</b>
          {(['share', 'beta'] as const).map((key) => {
            const share = key === 'share'
            const min = share ? 0 : -20,
              max = share ? 100 : 20
            return (
              <label key={key}>
                {share ? 'Ricavi %' : 'Sensibilità %'}
                <input
                  aria-label={`${r.id} ${share ? 'Ricavi %' : 'Sensibilità %'}`}
                  type="number"
                  step="any"
                  min={min}
                  max={max}
                  value={data[i][key] ?? ''}
                  placeholder="—"
                  onChange={(e) => {
                    const x = e.target.valueAsNumber
                    if (Number.isNaN(x) || (x >= min && x <= max))
                      edit({ ...inputs, [r.id]: { ...data[i], [key]: Number.isNaN(x) ? undefined : x } })
                  }}
                />
              </label>
            )
          })}
        </div>
      ))}
      <div className="rl-fields" role="status">
        <div>
          Esposizione · {area}
          <strong>{mapped ? eur(regional) : '—'}</strong>
          <small>Copertura {percent(mapped / nav)}</small>
        </div>
        <div>
          Impatto · {factor}
          <strong>{sensitive ? eur(impact) : '—'}</strong>
          <small>Copertura {percent(sensitive / nav)}</small>
        </div>
      </div>
    </details>
  )
}

function Results({
  sample,
  rows,
  values,
}: {
  sample: ReturnType<typeof align>
  rows: Position[]
  values: number[]
}) {
  const [confidence, set] = useState(95)
  const { dates, returns } = sample
  const before = risk(
    returns,
    rows.map((r) => r.value),
    confidence,
  )
  const after = risk(returns, values, confidence)
  const matrix = correlations(returns)
  const metrics = (r: typeof after) => [
    percent(r.volatility),
    percent(r.drawdown),
    eur(r.varLoss * r.nav),
    eur(r.es * r.nav),
  ]
  const old = metrics(before),
    next = metrics(after)
  return (
    <>
      <div className="rl-fields">
        <div>
          <h3>Rischio storico · {after.daily.length} intervalli</h3>
          <small>
            {dateLabel(dates[0])} — {dateLabel(dates.at(-1)!)}
          </small>
        </div>
        <label>
          Confidenza
          <select value={confidence} onChange={(e) => set(+e.target.value)}>
            <option value="95">95%</option>
            <option value="99">99%</option>
          </select>
        </label>
      </div>
      <div className="rl-scroll" tabIndex={0} role="region" aria-label="Confronto del rischio">
        <table>
          <thead>
            <tr>
              <th>Misura</th>
              <th>Oggi</th>
              <th>Con acquisto</th>
            </tr>
          </thead>
          <tbody>
            {['Vol. annua', 'Calo massimo', 'VaR · seduta', 'ES · seduta'].map((name, i) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{old[i]}</td>
                <td>{next[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!!after.drawdown && (
        <p>
          Con acquisto · dal picco del {dateLabel(dates[after.from])} al minimo del{' '}
          {dateLabel(dates[after.low])}.{' '}
          {after.recovery < 0
            ? 'Picco non recuperato nel campione.'
            : `Recupero il ${dateLabel(dates[after.recovery])}, ${after.recovery - after.low} intervalli dal minimo.`}
        </p>
      )}
      <p>
        Pesi del paniere ripristinati a ogni chiusura comune; non è la performance effettiva. Volatilità
        campionaria × √252. Intervalli anche plurigiornalieri e chiusure non simultanee. VaR: quantile
        empirico delle perdite; ES: media della coda peggiore con peso frazionario. Valori negativi indicano
        guadagni.
      </p>
      <small className={after.mass < 10 ? 'amber' : ''}>
        Coda equivalente a {fmt(after.mass)} osservazioni.
        {after.mass < 10 && ' Stima fragile, amplia il campione.'}
      </small>
      <details>
        <summary>Correlazioni di Pearson</summary>
        <p>Gruppi collegati da correlazioni ≥ 0,70, anche indirette. Peso dopo l’acquisto.</p>
        {clusters(matrix, 0.7).map((group) => (
          <small key={group[0]}>
            {group.map((i) => rows[i].symbol).join(' + ')} ·{' '}
            {percent(total(group.map((i) => values[i])) / after.nav)}
          </small>
        ))}
        <h3>Contributo al rischio dopo l’acquisto</h3>
        {after.contributions.map((c, i) => (
          <small key={rows[i].id}>
            {rows[i].id} · volatilità {c.volatility === null ? '—' : fmt(c.volatility * 100) + ' punti %'} ·
            ES {eur(c.es)}
          </small>
        ))}
        <small>Rendimenti per intervallo comune · — serie costante</small>
        <div className="rl-scroll" tabIndex={0} role="region" aria-label="Matrice di correlazione">
          <table>
            <thead>
              <tr>
                <th>Titolo</th>
                {rows.map((r) => (
                  <th key={r.id}>{r.id}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((row, i) => (
                <tr key={rows[i].id}>
                  <th scope="row">{rows[i].id}</th>
                  {row.map((v, j) => (
                    <td
                      key={rows[j].id}
                      style={{
                        background:
                          v === null
                            ? ''
                            : `rgb(${v > 0 ? '74 190 190' : '255 139 97'} / ${Math.abs(v) * 0.36})`,
                      }}
                    >
                      {v === null ? '—' : fmt(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}

function Basket({ rows, demo }: { rows: Position[]; demo: boolean }) {
  const [target, buy] = useState(0)
  const [amount, add] = useState('')
  const [series, load] = useState<Awaited<ReturnType<typeof histories>>>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [convert, change] = useState(true)
  const [limit, windowSize] = useState(252)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const codes = rows.map((r) => listing(r))
  const currencies = rows.map((r) => r.currency).join(',')
  const available = codes.every(Boolean) && new Set(codes).size === rows.length
  const valid = Number.isFinite(+amount) && +amount >= 0 && +amount <= 1e12
  const base = total(rows.map((r) => r.value))
  const values = rows.map((r, i) => r.value + (target === i && valid ? +amount : 0))
  const nav = total(values)
  async function request() {
    if (demo || busy || !available) return
    const next = new AbortController()
    controller.current = next
    wait(true)
    warn('')
    load(undefined)
    try {
      const result = await histories(codes, next.signal)
      if (!next.signal.aborted) load(result)
    } catch (e) {
      if (!next.signal.aborted) warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const { sample, issue } = useMemo(() => {
    if (!series) return {}
    try {
      const usd = currencies.split(',').map((c) => c === 'USD')
      return { sample: align(series, usd, convert ? fx : null, limit) }
    } catch (e) {
      return { issue: (e as Error).message }
    }
  }, [series, currencies, convert, limit])
  return (
    <>
      <div className="rl-fields">
        <label>
          Simula acquisto
          <select value={target} onChange={(e) => buy(+e.target.value)}>
            {rows.map((r, i) => (
              <option key={r.id} value={i}>
                {r.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nuovo capitale · €
          <input
            type="number"
            min="0"
            max="1000000000000"
            step="any"
            placeholder="0"
            value={amount}
            onChange={(e) => add(e.target.value)}
          />
        </label>
        <div>
          <small>Peso nel paniere</small>
          <strong>
            {percent(rows[target].value / base)} → {percent(values[target] / nav)}
          </strong>
        </div>
      </div>
      {!valid && <p role="alert">Importo ignorato: usa da 0 a 10¹² €.</p>}
      <small>
        Capitale simulato {eur(nav)} · quote frazionarie a prezzi e cambio del libro, senza costi. Nessun
        ordine o modifica al portafoglio.
      </small>
      {demo ? (
        <p>Demo · solo ipotesi locali. Importa le posizioni per richiedere lo storico.</p>
      ) : (
        <>
          <p>
            {available
              ? `Storico EODHD · fino a ${codes.length} richieste a consumo. Verifica i codici: ${codes.join(', ')}. Si inviano solo i codici.`
              : 'Escludi i titoli senza codice di mercato o duplicati per caricare lo storico.'}
          </p>
          <div className="rl-fields">
            {busy ? (
              <button className="secondary" onClick={() => controller.current?.abort()}>
                Annulla caricamento
              </button>
            ) : (
              <button className="secondary" disabled={!available} onClick={request}>
                <Download />
                {series ? 'Aggiorna' : 'Carica'} storico
              </button>
            )}
            <label>
              Intervalli massimi
              <select value={limit} onChange={(e) => windowSize(+e.target.value)}>
                {[63, 252, 756, 1260].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            {currencies.includes('USD') && (
              <label>
                Cambio USD
                <select value={Number(convert)} onChange={(e) => change(!!+e.target.value)}>
                  <option value="1">EUR · BCE per data</option>
                  <option value="0">Fisso · solo prezzi locali</option>
                </select>
              </label>
            )}
          </div>
          <small>
            Chiusure rettificate, solo date comuni.{' '}
            {currencies.includes('USD') &&
              (convert
                ? `Prezzi USD divisi per EUR/USD BCE. Archivio limitato: ${dateLabel(fx[0].date)} – ${dateLabel(fx.at(-1)!.date)}.`
                : 'Rendimenti locali su pesi in euro. Rischio valutario escluso anche dalle simulazioni.')}
          </small>
          {(error || issue) && <p role="alert">{error || issue}</p>}
        </>
      )}
      {sample && <Results {...{ sample, rows, values }} />}
      <Surface capital={nav} daily={sample && risk(sample.returns, values, 95).daily} />
      <Coverage {...{ rows, values }} />
    </>
  )
}

function Lab({ book }: { book: Book }) {
  const { rows, nav } = analyze(book)
  const [ids, select] = useState(() => rows.slice(0, basketLimit).map((r) => r.id))
  const basket = ids.map((id) => rows.find((r) => r.id === id)!)
  if (!nav) return null
  return (
    <section id="risk-lab" className="panel rl">
      <h2>
        <ChartNoAxesCombined />
        Laboratorio quantitativo
      </h2>
      <details>
        <summary>
          Paniere · {ids.length}/{rows.length} titoli · {percent(total(basket.map((r) => r.value)) / nav)} del
          capitale
        </summary>
        <p>
          Solo titoli selezionati, pesi rinormalizzati. Massimo {basketLimit}. Cambiare il paniere azzera
          storico e ipotesi.
        </p>
        <div className="rl-fields">
          {rows.map((r) => (
            <label key={r.id} className="check">
              <input
                type="checkbox"
                checked={ids.includes(r.id)}
                disabled={ids.length >= basketLimit && !ids.includes(r.id)}
                onChange={(e) => select(e.target.checked ? [...ids, r.id] : ids.filter((id) => id !== r.id))}
              />
              {r.id} · {listing(r) || 'senza codice'}
            </label>
          ))}
        </div>
      </details>
      {!!ids.length && <Basket key={JSON.stringify(ids)} rows={basket} demo={book.demo} />}
    </section>
  )
}

export function RiskLab({ book }: { book: Book }) {
  return <Lab key={book.demo + feedIdentity(book.stocks)} book={book} />
}
