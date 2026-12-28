import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Info } from 'lucide-react'
import { dateLabel } from './book'
import { financialMetrics, financialSeries, type FinancialMetric } from './financialMetrics'
import type { Period } from './market'
import './financialLens.css'

const groups: { label: string; keys: FinancialMetric[] }[] = [
  { label: 'Risultati', keys: ['revenue', 'operating', 'income', 'operatingCash', 'fcf'] },
  {
    label: 'Margini e cassa',
    keys: ['operatingMargin', 'netMargin', 'operatingCashMargin', 'fcfMargin', 'conversion'],
  },
  { label: 'Patrimonio', keys: ['assets', 'equity', 'netDebt'] },
  { label: 'Solidità', keys: ['leverage', 'equityRatio'] },
]

const decimal = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1, useGrouping: 'always' })
const fraction = new Intl.NumberFormat('it-IT', { maximumSignificantDigits: 2 })
const exponential = new Intl.NumberFormat('it-IT', { notation: 'scientific', maximumFractionDigits: 1 })
const month = new Intl.DateTimeFormat('it-IT', { month: 'short', timeZone: 'UTC' })

function number(value: number, signed = false) {
  const abs = Math.abs(value)
  const format = abs >= 1e7 || (abs > 0 && abs < 0.0001) ? exponential : abs < 1 ? fraction : decimal
  return (signed && value > 0 ? '+' : '') + format.format(value || 0)
}

function scale(values: (number | null)[]) {
  const data = values.filter((v) => v !== null)
  const lo = Math.min(0, ...data)
  const hi = Math.max(0, ...data)
  if (lo === hi) return { ticks: data.length ? [0] : [], y: () => 50 }
  // Round the grid outwards while keeping a true zero baseline for negative flows.
  const raw = (hi - lo) / 4
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].find((n) => n * power >= raw)! * power
  const bottom = Math.floor(lo / step)
  const top = Math.ceil(hi / step)
  const ticks = Array.from({ length: top - bottom + 1 }, (_, i) => (bottom + i) * step)
  return { ticks, y: (n: number) => ((top - n / step) / (top - bottom)) * 100 }
}

export function FinancialLens({
  periods,
  archive = periods,
  annual,
  selected,
  pick,
}: {
  periods: Period[]
  archive?: Period[]
  annual: boolean
  selected: Period
  pick: (period: Period) => void
}) {
  const [key, select] = useState<FinancialMetric>('revenue')
  const [growth, setGrowth] = useState(false)
  const [preview, hover] = useState<Period>()
  const group = groups.find((g) => g.keys.includes(key))!
  const metric = financialMetrics[key]
  const series = useMemo(
    () =>
      new Map(group.keys.map((item) => [item, financialSeries(periods, item, archive, selected)] as const)),
    [archive, periods, selected, group],
  )
  if (!periods.length) return null
  const { currency, mixed, ratio, points } = series.get(key)!
  if (!currency)
    return <small className="amber">Valuta di bilancio assente: grafico e confronti non disponibili.</small>

  const last = periods.length - 1
  const focused = preview && periods.includes(preview) ? preview : selected
  const index = last - Math.max(0, periods.indexOf(focused))
  const absolute = archive.indexOf(selected)
  const current = points[index]
  const divisor = ratio ? 1 : 1e6
  const unit = ratio ? '%' : `mln ${currency}`
  const delta = ratio ? 'pp' : '%'
  const amount = (v: number | null) => (v === null ? '—' : number(v / divisor))
  const change = (v: number | null) => (v === null ? '—' : `${number(v, true)}${ratio ? ' pp' : '%'}`)
  const values = points.map((p) => (growth ? p.change : p.value === null ? null : p.value / divisor))
  const { ticks, y } = scale(
    growth ? values : [...values, ...points.map((p) => (p.previous ? p.previous.value / divisor : null))],
  )
  const baseline = y(0)
  const choose = (period: Period) => {
    hover(undefined)
    pick(period)
  }
  return (
    <section className="financial-lens" aria-label="Andamento del bilancio">
      {mixed && (
        <small className="amber">
          Grafico in {currency}. Seleziona un’altra valuta nella tabella per cambiare scala, senza
          conversioni.
        </small>
      )}
      <div className="fl-layout">
        <div className="fl-main">
          <div className="fl-tools">
            <div className="fl-step">
              <button
                aria-label="Periodo precedente"
                disabled={absolute === archive.length - 1}
                onClick={() => choose(archive[absolute + 1])}
              >
                <ChevronLeft size={16} />
              </button>
              <time dateTime={current.date} aria-live="polite">
                {dateLabel(current.date)}
              </time>
              <button
                aria-label="Periodo successivo"
                disabled={absolute === 0}
                onClick={() => choose(archive[absolute - 1])}
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="fl-switch" role="group" aria-label="Vista del grafico">
              <button aria-pressed={!growth} onClick={() => setGrowth(false)}>
                Valore
              </button>
              <button aria-pressed={growth} onClick={() => setGrowth(true)}>
                Var. a/a
              </button>
            </div>
          </div>
          <div className="fl-readout" aria-live="polite" aria-atomic="true">
            <span>{metric.label}</span>
            <strong>
              {growth ? change(current.change) : amount(current.value)}
              {!growth && <em> {unit}</em>}
            </strong>
            <span className="fl-delta">
              {growth ? `${amount(current.value)} ${unit}` : `${change(current.change)} a/a`}
            </span>
          </div>
          <div className="fl-plot">
            <div className="fl-grid" aria-hidden="true">
              {ticks.map((tick) => (
                <span key={tick} className={tick === 0 ? 'fl-zero' : ''} style={{ top: `${y(tick)}%` }}>
                  <b>{number(tick)}</b>
                </span>
              ))}
            </div>
            <div
              className="fl-columns"
              role="group"
              aria-label={`${metric.label} · ${growth ? `Variazione annua (${delta})` : unit}`}
              onPointerLeave={() => hover(undefined)}
            >
              {points.map((p, i) => {
                const value = values[i]
                const end = value === null ? baseline : y(value)
                const label = `${dateLabel(p.date)}: ${amount(p.value)} ${unit}, ${change(p.change)} a/a`
                return (
                  <button
                    key={i}
                    aria-label={p.warning ? `${label}. ${p.warning}` : label}
                    aria-pressed={i === index}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse') hover(periods[last - i])
                    }}
                    onClick={() => choose(periods[last - i])}
                  >
                    {value === null ? (
                      <span className="fl-gap">—</span>
                    ) : (
                      <span
                        className={value < 0 ? 'fl-bar fl-negative' : 'fl-bar'}
                        style={{ top: `${Math.min(end, baseline)}%`, height: `${Math.abs(end - baseline)}%` }}
                      />
                    )}
                    {!growth && p.previous && (
                      <span className="fl-mark" style={{ top: `${y(p.previous.value / divisor)}%` }} />
                    )}
                    <span className="fl-date">
                      {!annual && Number.isFinite(Date.parse(p.date)) && month.format(new Date(p.date))}
                      <span>
                        {annual ? <span className="fl-century">{p.date.slice(0, 2)}</span> : '’'}
                        {p.date.slice(2, 4)}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="fl-caption" role="status">
            {current.previous && (
              <small className="fl-prior">
                {!growth && <i />}
                {dateLabel(current.previous.date)} · {amount(current.previous.value)} {unit}
              </small>
            )}
            {current.warning && (
              <small className="fl-warning">
                <Info size={14} />
                {current.warning}
              </small>
            )}
          </div>
        </div>
        <div className="fl-picker">
          <div className="fl-switch" role="group" aria-label="Gruppo di indicatori">
            {groups.map((g) => (
              <button
                key={g.label}
                aria-pressed={g === group}
                onClick={() => {
                  if (g !== group) select(g.keys[0])
                }}
              >
                {g.label}
              </button>
            ))}
          </div>
          <div className="fl-rows" role="group" aria-label="Indicatore del grafico">
            <div>
              <span>{dateLabel(current.date)}</span>
              <span>{unit}</span>
              <span>Var. a/a</span>
            </div>
            {group.keys.map((item) => {
              const p = series.get(item)!.points[index]
              return (
                <button key={item} aria-pressed={item === key} onClick={() => select(item)} title={p.warning}>
                  <span>{financialMetrics[item].label}</span>
                  <b>{amount(p.value)}</b>
                  <span>{change(p.change)}</span>
                </button>
              )
            })}
          </div>
          {'base' in metric && (
            <small>
              {metric.label} = {financialMetrics[metric.field].label.toLowerCase()} /{' '}
              {financialMetrics[metric.base].label.toLowerCase()}. Variazione in punti percentuali (pp).
            </small>
          )}
        </div>
      </div>
      <small className="fl-help">
        Seleziona una colonna per aggiornare anche l’analisi sotto la tabella. A/a: confronto con{' '}
        {annual ? 'l’esercizio' : 'il periodo'} di un anno prima (chiusura ±7 giorni). Il trattino indica un
        dato assente o non confrontabile.
      </small>
    </section>
  )
}
