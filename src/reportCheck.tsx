import { useEffect, useRef, useState } from 'react'
import { GitCompareArrows } from 'lucide-react'
import { dateLabel, fmt, today } from './book'
import { validIsin } from './isin'
import type { Report } from './market'
import { marketData } from './marketData'
import { counterpart, reconcile, tolerance, type Pair } from './reconciliation'
import './reportCheck.css'

const millions = new Intl.NumberFormat('it-IT', { maximumSignificantDigits: 6 })
const amount = (v: number | null) => (v === null || !Number.isFinite(v) ? '—' : millions.format(v / 1e6))

export function ReportCheck({
  base,
  pair,
  save,
}: {
  base: Report
  pair?: Pair
  save: (result: Pair) => void
}) {
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const target = base.source === 'Eulerpool' ? 'EODHD' : 'Eulerpool'
  const other = counterpart(base, pair)
  const result = other && reconcile(base, other, today())
  async function compare() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    wait(true)
    warn('')
    try {
      const report = await marketData<Report>(
        { action: target === 'EODHD' ? 'report' : 'eulerReport', code: base.code },
        controller.signal,
      )
      if (report?.code !== base.code || !Array.isArray(report.yearly))
        throw Error('Bilancio non riconducibile al titolo.')
      if (!controller.signal.aborted) save({ base, other: report })
    } catch (e) {
      if (!controller.signal.aborted) warn((e as Error).message)
    } finally {
      pending.current = null
      wait(false)
    }
  }
  return (
    <section className="report-check" aria-label="Riscontro dei bilanci">
      <strong>
        <GitCompareArrows size={17} /> EODHD × Eulerpool
      </strong>
      {!result && (!base.isin || !validIsin(base.isin) || base.exchange !== base.code.split('.')[1]) ? (
        <small>Confronto non disponibile: ISIN o sede non verificabili. Nessuna richiesta inviata.</small>
      ) : !result ? (
        <>
          <small>
            Confronta l’ultimo esercizio comune ·{' '}
            {target === 'EODHD' ? '1 richiesta EODHD' : 'fino a 4 richieste Eulerpool'} · solo codice del
            titolo.
          </small>
          <button className="secondary" disabled={busy} onClick={compare}>
            {busy ? 'Confronto…' : `Confronta con ${target}`}
          </button>
        </>
      ) : result.reason ? (
        <p className="amber" role="status">
          {result.reason}
        </p>
      ) : (
        <>
          <small>
            {base.isin} · {dateLabel(result.date)} · milioni di {result.currency}
          </small>
          {!result.latest && (
            <small className="amber">
              Una fonte ha un esercizio più recente. Il confronto riguarda solo il periodo comune.
            </small>
          )}
          <b
            role="status"
            className={
              result.conflicts.length || result.comparable < result.values.length ? 'amber' : 'green'
            }
          >
            {result.comparable} di {result.values.length} voci confrontabili · {result.conflicts.length} oltre
            il {tolerance}%
          </b>
          <div className="report-grid">
            <div>
              <span>Voce</span>
              <span>EODHD</span>
              <span>Eulerpool</span>
              <span>Scarto</span>
            </div>
            {result.values.map(({ label, first, second, gap }) => (
              <div key={label}>
                <b>{label}</b>
                <span>{amount(first)}</span>
                <span>{amount(second)}</span>
                <strong className={gap === null ? '' : gap > tolerance ? 'amber' : 'green'}>
                  {gap === null ? 'n.d.' : `${fmt(gap, 2)}%`}
                </strong>
              </div>
            ))}
          </div>
          <small>
            Scarto assoluto sul maggiore dei due importi in valore assoluto. Il 2% è una soglia di attenzione,
            non una certificazione. Riclassificazioni e rettifiche possono spiegare gli scarti: controlla il
            bilancio dell’emittente. Nessuna media tra fonti.
          </small>
        </>
      )}
      {result && (
        <>
          {(result.reason || result.conflicts.length > 0) && (
            <small className="amber">Conferma sospesa in Opportunità per questa sessione di Mercati.</small>
          )}
          <button className="text-button" disabled={busy} onClick={compare}>
            {busy
              ? 'Confronto…'
              : `Aggiorna ${target} · ${target === 'EODHD' ? '1 richiesta' : 'fino a 4 richieste'}`}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  )
}
