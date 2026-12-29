import { coverageLabel, type AssistedRisk } from './assistedRisk'
import { fmt, pct } from './book'
import './assistedRisk.css'

type Simulation = NonNullable<AssistedRisk['simulation']>

function chartPercent(value: number, axis = false) {
  const n = value * 100
  if (Math.abs(n) >= 10000) return `${n.toExponential(1).replace('.', ',')}%`
  return axis ? `${fmt(n, n && Math.abs(n) < 10 ? 1 : 0)}%` : pct(n)
}

function Fan({ fan }: Pick<Simulation, 'fan'>) {
  const high = Math.max(0.001, ...fan.map((p) => p.high))
  const low = Math.min(-0.001, ...fan.map((p) => p.low))
  const y = (v: number) => 10 + (96 * (high - v)) / (high - low)
  const trace = (key: keyof (typeof fan)[number]) =>
    fan.map((p, i) => `${(226 * i) / (fan.length - 1)},${y(p[key])}`)
  const end = fan.at(-1)!
  const bounds = [high, 0, low].filter((v) => !v || Math.abs(y(v) - y(0)) > 15)
  return (
    <>
      <svg
        viewBox="0 0 284 130"
        role="img"
        aria-label="Rendimenti simulati: fascia dal 5° al 95° percentile e linea mediana. Valori finali sotto il grafico."
      >
        {bounds.map((v) => (
          <g key={v}>
            <line
              x1="0"
              x2="226"
              y1={y(v)}
              y2={y(v)}
              stroke="currentColor"
              opacity={v ? 0.22 : 0.6}
              strokeDasharray={v ? '2 4' : '4 3'}
            />
            <text x="283" y={y(v) + 4} textAnchor="end">
              {chartPercent(v, true)}
            </text>
          </g>
        ))}
        <polygon
          points={[...trace('high'), ...trace('low').reverse()].join(' ')}
          fill="var(--cyan)"
          opacity=".16"
        />
        <polyline points={trace('high').join(' ')} fill="none" stroke="var(--mint)" />
        <polyline points={trace('low').join(' ')} fill="none" stroke="#ff998e" />
        <polyline points={trace('mid').join(' ')} fill="none" stroke="currentColor" strokeWidth="2" />
        <text x="0" y="127">
          Oggi
        </text>
        <text x="113" y="127" textAnchor="middle">
          63
        </text>
        <text x="226" y="127" textAnchor="end">
          126 sedute
        </text>
      </svg>
      <div className="ar-fan">
        <span>
          P5<b>{chartPercent(end.low)}</b>
        </span>
        <span>
          Mediana<b>{chartPercent(end.mid)}</b>
        </span>
        <span>
          P95<b>{chartPercent(end.high)}</b>
        </span>
      </div>
    </>
  )
}

export function AssistedRiskView({ data }: { data: AssistedRisk }) {
  const { simulation, largest, stress, count, included, stopped } = data
  return (
    <section className="assisted-risk" aria-label="Rischio del paniere selezionato">
      <strong>{simulation ? 'Monte Carlo · 126 sedute' : 'Stress del paniere'}</strong>
      {stopped && <span role="status">Verifica interrotta: accesso negato o limite raggiunto.</span>}
      {simulation ? (
        <>
          <span>
            {included}/{count} posizioni · {coverageLabel(data.coverage, included < count)} del valore
            selezionato. Solo quota coperta, pesi rinormalizzati.
          </span>
          <Fan fan={simulation.fan} />
          {data.delayed && (
            <small className="ma-warning">
              Storico incompleto: per almeno un titolo manca l’ultima chiusura attesa.
            </small>
          )}
          <span>
            Volatilità annua {fmt(simulation.volatility * 100)}% · Calo massimo{' '}
            {pct(simulation.drawdown * 100)}
            <br />
            Perdite al 95% per seduta: VaR {fmt(simulation.varLoss * 100)}% · ES {fmt(simulation.es * 100)}%.
          </span>
          <small>
            {data.sources.join(' e ')} · {simulation.from} – {simulation.to} · {simulation.sessions}{' '}
            intervalli comuni rettificati. 1.000 percorsi da sedute storiche ricampionate indipendentemente.
            Scenari, non previsioni.
          </small>
        </>
      ) : (
        <span>
          Copertura storica 0/{count}. Nessuna simulazione: servono almeno 41 chiusure rettificate comuni con
          ISIN e listino verificati.
        </span>
      )}
      <span className="ar-stress">
        Peso maggiore nel paniere: <b>{fmt(largest * 100)}%</b>. Se solo questa posizione perde il 10%, il
        paniere varia del <b>{pct(stress * 100)}</b>.
      </span>
      <small>Cambi costanti · rischio valutario escluso.</small>
    </section>
  )
}
