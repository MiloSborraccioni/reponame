import { useEffect, useRef, useState } from 'react'
import { ChartNoAxesCombined, Sheet } from 'lucide-react'
import type { EuropeResearchData } from '../server/europeResearch'
import { calendarDate, dateLabel, fmt, pct, tone } from './book'
import type { Exchange, EuropeanRow } from './europe'
import { financialSeries } from './financialMetrics'
import { validIsin } from './isin'
import { venues } from './market'
import { marketData } from './marketData'
import { monthsBefore } from './priceHistory'
import { validPrice } from './session'
import './europeResearch.css'

type Kind = EuropeResearchData['kind']
type Selection = Pick<EuropeResearchData, 'exchange' | 'code' | 'isin' | 'currency'>
type History = Extract<EuropeResearchData, { kind: 'history' }>
type Statements = Extract<EuropeResearchData, { kind: 'statements' }>
const number = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 6 })

export async function requestEuropeResearch(
  { exchange, code, isin, currency }: Selection,
  kind: Kind,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const result = await marketData<EuropeResearchData>(
    { action: 'europeResearch', exchange, code, isin, kind },
    signal,
  )
  signal.throwIfAborted()
  if (
    result?.kind !== kind ||
    result.code !== code ||
    result.exchange !== exchange ||
    result.isin !== isin ||
    result.currency !== currency
  )
    throw Error('Risposta EODHD non coerente con titolo, ISIN o valuta del listino.')
  if (
    !Array.isArray(result.warnings) ||
    result.warnings.some((warning) => typeof warning !== 'string') ||
    (result.kind === 'history'
      ? !calendarDate(result.through) ||
        !['adjusted', 'close'].includes(result.basis) ||
        !Array.isArray(result.bars) ||
        result.bars.length < 2 ||
        result.bars.some(
          (b, i) =>
            !calendarDate(b.date) ||
            b.date > result.through ||
            (i > 0 && b.date <= result.bars[i - 1].date) ||
            !validPrice(b[result.basis]),
        )
      : !calendarDate(result.asOf) ||
        !Array.isArray(result.yearly) ||
        !result.yearly.length ||
        result.yearly.some(
          (p, i) =>
            !calendarDate(p.date) ||
            p.date > result.asOf ||
            (i > 0 && p.date >= result.yearly[i - 1].date) ||
            !/^[A-Z]{3}$/.test(p.currency),
        ))
  )
    throw Error('Dati EODHD incompleti o non verificabili.')
  return result
}

function DailyChart({ data }: { data: History }) {
  const [months, range] = useState(60)
  const [cursor, seek] = useState<number>()
  const { bars, basis, currency, code } = data
  const end = bars.at(-1)!.date
  const start = monthsBefore(end, months)
  const visible = bars.filter((bar) => bar.date >= start)
  const values = visible.map((b) => b[basis]!)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const last = visible.length - 1
  const index = Math.min(cursor ?? last, last)
  const point = visible[index]
  const change = 100 * (values[index] / values[0] - 1)
  const x = (i: number) => (i / last) * 500
  const y = (n: number) => (max === min ? 55 : 100 - ((n - min) / (max - min)) * 90)
  const label = basis === 'adjusted' ? 'Chiusure rettificate' : 'Chiusure non rettificate'
  const reading = `${dateLabel(point.date)} · ${number.format(values[index])} ${currency} · ${pct(change)} · Volume ${point.volume === null ? '—' : fmt(point.volume, 0)}`
  return (
    <div className="er-chart">
      <div className="er-line">
        <strong>{label}</strong>
        <div role="group" aria-label="Intervallo dello storico">
          {[1, 6, 12, 60].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={months === n}
              onClick={() => {
                range(n)
                seek(undefined)
              }}
            >
              {n < 12 ? `${n}M` : `${n / 12}A`}
            </button>
          ))}
        </div>
      </div>
      <small>
        EODHD · {visible.length} sedute · {dateLabel(visible[0].date)} – {dateLabel(end)}
      </small>
      {last > 0 ? (
        <>
          <svg
            role="img"
            aria-label={`${label} di ${code} in ${currency}, da ${number.format(values[0])} a ${number.format(values[last])}`}
            viewBox="0 0 500 110"
            preserveAspectRatio="none"
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              seek(Math.min(last, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * last))))
            }}
          >
            <path d={`M0 ${y(values[0])}H500`} stroke="var(--sub)" strokeDasharray="4 5" opacity=".6" />
            <polyline
              points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
              fill="none"
              stroke="var(--mint)"
              vectorEffect="non-scaling-stroke"
            />
            <path d={`M${x(index)} 0V110`} stroke="currentColor" opacity=".5" />
            <circle cx={x(index)} cy={y(values[index])} r="3" fill="currentColor" />
          </svg>
          <input
            type="range"
            min="0"
            max={last}
            value={index}
            aria-label={`Esplora le sedute di ${code}`}
            aria-valuetext={reading}
            onChange={(e) => seek(e.target.valueAsNumber)}
          />
          <div className="er-line">
            <span>
              {dateLabel(point.date)} ·{' '}
              <b>
                {number.format(values[index])} {currency}
              </b>
            </span>
            <b className={tone(change)}>{pct(change)} da inizio periodo</b>
          </div>
          <small>
            Volume {point.volume === null ? '—' : fmt(point.volume, 0)}
            {basis === 'adjusted' &&
              ` · Chiusura non rettificata ${point.close === null ? '—' : number.format(point.close) + ' ' + currency}`}
          </small>
        </>
      ) : (
        <small role="status">Una sola seduta. Scegli un intervallo più ampio.</small>
      )}
      {basis === 'close' && (
        <small className="amber">Dividendi e frazionamenti possono alterare la variazione.</small>
      )}
    </div>
  )
}

function Accounts({ data }: { data: Statements }) {
  const { yearly, asOf } = data
  const amount = (value: number | null) =>
    value === null || !Number.isFinite(value) ? '—' : fmt(value / 1e6)
  const columns = yearly.map((p) => {
    const growth = financialSeries([p], 'revenue', yearly).points[0].change
    const margin = financialSeries([p], 'operatingMargin').points[0].value
    return [
      amount(p.revenue),
      growth === null ? '—' : pct(growth),
      margin === null ? '—' : `${fmt(margin)}%`,
      amount(p.income),
      amount(p.fcf),
      amount(p.equity),
      amount(p.netDebt),
    ]
  })
  return (
    <div className="er-accounts">
      <strong>Bilanci annuali · milioni</strong>
      <small>EODHD · aggiornamento {dateLabel(asOf)} · valuta di ciascun esercizio</small>
      <div className="table-wrap" role="region" tabIndex={0} aria-label={`Bilanci di ${data.code}`}>
        <table>
          <thead>
            <tr>
              <th scope="col">Chiusura</th>
              {yearly.map((p) => (
                <th scope="col" key={p.date}>
                  {dateLabel(p.date)}
                  <br />
                  {p.currency}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              'Ricavi',
              'Ricavi a/a',
              'Margine operativo',
              'Utile netto',
              'Cassa libera',
              'Patrimonio netto',
              'Debito netto',
            ].map((label, i) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {columns.map((c, j) => (
                  <td key={yearly[j].date}>{c[i]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        — Dato mancante o non confrontabile. Crescita solo sull’esercizio omologo nella stessa valuta, con
        base positiva.
      </small>
    </div>
  )
}

export function ResearchResult({ result }: { result: EuropeResearchData }) {
  return (
    <div className="er-result">
      {result.kind === 'history' ? <DailyChart data={result} /> : <Accounts data={result} />}
      {result.warnings.map((warning) => (
        <small className="amber" key={warning}>
          {warning}
        </small>
      ))}
    </div>
  )
}

function ResearchPanel({ selection }: { selection: Selection }) {
  const [results, setResults] = useState<Partial<Record<Kind, EuropeResearchData | string>>>({})
  const [busy, wait] = useState<Kind>()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  async function load(kind: Kind) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    wait(kind)
    setResults((old) => ({ ...old, [kind]: undefined }))
    try {
      const result = await requestEuropeResearch(selection, kind, controller.signal)
      setResults((old) => ({ ...old, [kind]: result }))
    } catch (e) {
      if (!controller.signal.aborted) setResults((old) => ({ ...old, [kind]: (e as Error).message }))
    } finally {
      pending.current = null
      if (!controller.signal.aborted) wait(undefined)
    }
  }
  const { currency, exchange } = selection
  const paidCalendar = !Object.hasOwn(venues, exchange)
  return (
    <div className="euro-research">
      <div className="euro-actions">
        <button type="button" className="secondary" disabled={!!busy} onClick={() => load('history')}>
          <ChartNoAxesCombined /> {typeof results.history === 'object' ? 'Aggiorna storico' : 'Storico'} · 1
          credito
        </button>
        <button type="button" className="secondary" disabled={!!busy} onClick={() => load('statements')}>
          <Sheet /> {typeof results.statements === 'object' ? 'Aggiorna bilanci' : 'Bilanci'} · 10 crediti
        </button>
      </div>
      <small>
        EODHD · se le verifiche sono scadute, +1 credito per il listino
        {paidCalendar && ' e +5 per il calendario dello storico'}.
        {currency === 'GBX' && ' GBX = pence, non sterline. Nessuna conversione.'}
      </small>
      {busy && <small role="status">Caricamento {busy === 'history' ? 'storico' : 'bilanci'}…</small>}
      {(['history', 'statements'] as const).map((kind) => {
        const result = results[kind]
        if (!result) return null
        if (typeof result === 'string')
          return (
            <small key={kind} className="amber" role="alert">
              {kind === 'history' ? 'Storico' : 'Bilanci'} · {result}
            </small>
          )
        return <ResearchResult key={kind} result={result} />
      })}
    </div>
  )
}

export function EuropeResearch({
  exchange,
  row,
}: {
  exchange: Exchange
  row: Pick<EuropeanRow, 'code' | 'isin' | 'currency' | 'conflict'>
}) {
  const { code, isin, currency } = row
  if (!validIsin(isin) || !currency || row.conflict || !code.endsWith(`.${exchange}`))
    return <small className="amber">Identità o unità da verificare prima dell’approfondimento.</small>
  // Reset synchronously on identity changes, even if the old fetch ignores abort.
  return (
    <ResearchPanel
      key={`${exchange}:${code}:${isin}:${currency}`}
      selection={{ exchange, code, isin, currency }}
    />
  )
}
