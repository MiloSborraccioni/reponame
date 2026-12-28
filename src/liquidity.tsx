import { useState } from 'react'
import { ChartColumn } from 'lucide-react'
import type { liquidity } from '../server/liquidity'
import { AnalystNote, type Note } from './analystNote'
import { dateLabel, fmt, pct, type Position } from './book'
import './liquidity.css'

type History = Awaited<ReturnType<typeof liquidity>>
const compact = new Intl.NumberFormat('it-IT', { notation: 'compact', maximumFractionDigits: 2 })
const amount = (n: number | null) => (n === null ? '—' : n > 0 && n < 0.01 ? '< 0,01' : compact.format(n))
const percent = (n: number | null) => (n === null ? '—' : `${fmt(n)}%`)
const sessions = (n: number | null) => (n === null ? '—' : n < 0.0001 ? '< 0,0001' : fmt(n, n < 0.01 ? 4 : 2))

export function exitScenario(adv: number | null, quantity: number, rate: number, multiple: number) {
  if (!adv || adv < 0 || quantity <= 0 || rate <= 0) return null
  const daily = (adv * rate) / 100
  const current = quantity / daily
  const future = current * multiple
  const stress = future * 2 // Half the volume, same participation rate.
  return Number.isFinite(stress) ? { daily, current, future, stress } : null
}

function liquidityNote(
  { id, stale, d20, d60 }: History,
  scenario: ReturnType<typeof exitScenario>,
  rate: number,
  multiple: number,
): Note | null {
  if (stale || d20?.adv == null) return null
  const { adv, medianVolume } = d20
  const positives: string[] = []
  const risks: string[] = []
  let title = 'Capacità teorica sui volumi delle ultime 20 sedute'
  if (!adv) {
    title = 'Nessuno scambio nelle ultime 20 sedute'
    risks.push('Con volume medio nullo non è possibile stimare i tempi di uscita.')
  } else if (d60?.adv) {
    const change = (adv / d60.adv - 1) * 100
    title =
      Math.abs(change) < 0.005
        ? 'Volumi medi a 20 e 60 sedute in linea'
        : `Volume medio a 20 sedute: ${pct(change)} rispetto alla media a 60`
  } else if (!scenario) {
    if (medianVolume === null || medianVolume >= adv) return null
    title = 'Volumi a 20 sedute: la media supera la mediana'
  }
  if (medianVolume !== null && medianVolume < adv) {
    risks.push(
      `In almeno metà delle ultime 20 sedute il volume è stato inferiore alla media di ${amount(adv)} titoli.`,
    )
  }
  if (scenario) {
    const line = `Al ${rate}% del volume medio a 20 sedute, l’uscita teorica richiede ${sessions(scenario.current)} sedute equivalenti.`
    if (scenario.current <= 1) positives.push(line)
    else risks.push(line)
    risks.push(
      `Con posizione ${multiple}× e volumi dimezzati: ${sessions(scenario.stress)} sedute equivalenti.`,
    )
  }
  return {
    context: `FactSet · ${id}`,
    title,
    positives,
    risks,
    watch: 'Confrontare i volumi regionali con quelli della sede effettiva e verificare lo spread.',
  }
}

function Volumes({ series }: Pick<History, 'series'>) {
  const peak = Math.max(...series.map((s) => s.volume ?? 0))
  if (!peak) return null
  return (
    <figure className="liq-volume">
      <figcaption>Volumi giornalieri · massimo {amount(peak)}</figcaption>
      <svg
        role="img"
        aria-label="Volumi per seduta, ultime 20 in verde"
        viewBox={`0 0 ${series.length * 6} 58`}
        preserveAspectRatio="none"
      >
        {series.map(({ date, volume }, i) => {
          const height = volume ? (56 * volume) / peak : 1
          return (
            <rect
              key={date}
              x={i * 6}
              y={58 - height}
              width="4.5"
              height={height}
              fill={volume === null ? '#f4ba6b' : i >= series.length - 20 ? 'var(--mint)' : '#62738d'}
            >
              <title>{`${dateLabel(date)} · ${volume?.toLocaleString('it-IT') ?? 'Dato assente'}`}</title>
            </rect>
          )
        })}
      </svg>
      <div className="liq-line">
        <span>{dateLabel(series[0].date)}</span>
        <span>{dateLabel(series.at(-1)!.date)}</span>
      </div>
    </figure>
  )
}

export function Liquidity({ data, position }: { data: History; position?: Position }) {
  const [rate, setRate] = useState(5)
  const [multiple, setMultiple] = useState(2)
  const { id, fsymId, currency, series, lastClose, d20, d60, stale } = data
  if (position && currency !== position.currency) {
    return (
      <p className="panel pad amber" role="alert">
        {id} è quotato in {currency}, la posizione in {position.currency}. Verifica il mercato: capacità non
        calcolata.
      </p>
    )
  }
  const windows = [d20, d60]
  const scenarios = windows.map((m) =>
    stale || !position ? null : exitScenario(m?.adv ?? null, position.quantity, rate, multiple),
  )
  const note = liquidityNote(data, scenarios[0], rate, multiple)
  const metrics = [
    ['Volume medio', ...windows.map((m) => amount(m?.adv ?? null))],
    ['Mediana volumi', ...windows.map((m) => amount(m?.medianVolume ?? null))],
    [`Scambi medi · ${currency}`, ...windows.map((m) => amount(m?.dailyValue ?? null))],
    ['Volatilità annua', ...windows.map((m) => percent(m?.volatilityPct ?? null))],
    ['Drawdown max', ...windows.map((m) => percent(m?.maxDrawdownPct ?? null))],
  ]
  const capacity = [
    ['Attuale', ...scenarios.map((s) => sessions(s?.current ?? null))],
    [`Futura ${multiple}×`, ...scenarios.map((s) => sessions(s?.future ?? null))],
    [`${multiple}× · stress`, ...scenarios.map((s) => sessions(s?.stress ?? null))],
    ['Titoli/seduta', ...scenarios.map((s) => amount(s?.daily ?? null))],
  ]
  return (
    <section className="panel pad liquidity" aria-label="Liquidità storica e capacità">
      <div className="liq-line">
        <h2>
          <ChartColumn size={17} /> Liquidità storica
        </h2>
        <small>
          FactSet Prices · {id}
          {id !== fsymId && ` · ${fsymId}`}
        </small>
      </div>
      <small>
        Chiusura del {dateLabel(lastClose.date)} · {fmt(lastClose.price, 4)} {currency} · Serie regionale, non
        della singola borsa
      </small>
      {stale && (
        <small className="amber">
          Chiusura di {data.ageDays} giorni fa. Stima di uscita sospesa oltre 5 giorni.
        </small>
      )}
      {!d60 && (
        <small className="amber">
          Storico breve: {series.length} sedute su 60. Servono almeno 20 sedute per la stima.
        </small>
      )}
      {series.some((s) => s.price === null || s.volume === null) && (
        <small className="amber">Dati incompleti. Il trattino indica le misure non calcolabili.</small>
      )}
      <div className="liq-grid">
        <div>
          <Volumes series={series} />
          <table aria-label="Confronto tra finestre storiche">
            <thead>
              <tr>
                <th>Indicatore</th>
                <th>20 sedute</th>
                <th>60 sedute</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map(([name, recent, long]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{recent}</td>
                  <td>{long}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {position && (
          <div className="liq-capacity">
            <strong>Uscita dalla posizione</strong>
            <small>
              {position.exchange}:{position.symbol} · {position.quantity.toLocaleString('it-IT')} titoli
            </small>
            <label>
              <span className="liq-line">
                Partecipazione ai volumi <b>{rate}%</b>
              </span>
              <input
                type="range"
                min="1"
                max="25"
                value={rate}
                aria-valuetext={`${rate}%`}
                onChange={(e) => setRate(e.currentTarget.valueAsNumber)}
              />
            </label>
            <label className="liq-line">
              Posizione futura
              <select value={multiple} onChange={(e) => setMultiple(Number(e.currentTarget.value))}>
                {[2, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}× · {amount(position.quantity * n)} titoli
                  </option>
                ))}
              </select>
            </label>
            <table aria-live="polite" aria-label="Tempi di uscita in sedute equivalenti">
              <thead>
                <tr>
                  <th>Sedute di uscita</th>
                  <th>Media 20</th>
                  <th>Media 60</th>
                </tr>
              </thead>
              <tbody>
                {capacity.map(([name, recent, long]) => (
                  <tr key={name} className={name.endsWith('stress') ? 'amber' : undefined}>
                    <th scope="row">{name}</th>
                    <td>{recent}</td>
                    <td>{long}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small>Stress: volume dimezzato sulla posizione futura, a parità di partecipazione.</small>
            <small>
              Verifica che la serie corrisponda al titolo detenuto. La quantità resta sul dispositivo.
            </small>
          </div>
        )}
      </div>
      <details>
        <summary>Metodo e limiti</summary>
        <p>
          Calendario locale FactSet. Chiusure e volumi rettificati per i frazionamenti
          {data.adjDate && ` (ultimo: ${dateLabel(data.adjDate)})`}, non per dividendi o scissioni. Volumi da
          migliaia a titoli, incluse le sedute a zero. Scambi medi: media di chiusura × volume.
        </p>
        <p>
          Volatilità: deviazione standard campionaria dei rendimenti logaritmici tra chiusure consecutive (19
          o 59 rendimenti) × √252. Drawdown massimo: peggior calo dal picco precedente nella finestra.
        </p>
        <p>
          Sedute equivalenti = quantità ÷ (volume medio × partecipazione). Un volume medio nullo non consente
          una stima. Ipotesi di volumi costanti, senza costi, spread o impatto sul prezzo. La liquidità
          regionale può superare quella accessibile sulla singola sede.
        </p>
      </details>
      {note && <AnalystNote {...note} />}
    </section>
  )
}
