import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ScanLine } from 'lucide-react'
import { dateLabel, fmt } from './book'
import { auditInstrument, type Instrument } from './portfolioAudit'
import type { Quotes } from './quotes'

type Result = Awaited<ReturnType<typeof auditInstrument>>
const time = (n: number) => new Date(n).toLocaleString('it-IT', { timeZone: 'Europe/Rome' }) + ' Roma'

export function AuditPanel({
  items,
  feed,
  disabled,
}: {
  items: Instrument[]
  feed: Quotes
  disabled: boolean
}) {
  const [results, save] = useState<Record<string, Result>>({})
  const [busy, mark] = useState('')
  const [notice, tell] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      pending.current?.abort()
      pending.current = null
    },
    [],
  )
  const next = items.filter((item) => !results[item.code]).slice(0, 4)
  async function run(group: Instrument[]) {
    if (disabled || pending.current) return
    const controller = (pending.current = new AbortController())
    tell('')
    try {
      for (const item of group) {
        mark(item.code)
        const result = await auditInstrument(
          item,
          AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
        )
        if (controller.signal.aborted) return
        save((old) => ({ ...old, [item.code]: result }))
        if (result.conflict) {
          feed.onConflict([item.code])
          tell('Verifica interrotta. Correggi l’identità prima di riattivare il flusso.')
          break
        }
        if (result.stop) {
          tell('Sequenza interrotta: controlla accesso e quota in Fonti.')
          break
        }
      }
    } catch {
      if (pending.current)
        tell(
          controller.signal.aborted
            ? 'Interrotto. Restano disponibili i risultati già acquisiti.'
            : 'Tempo scaduto o identità non verificabile. Riprova il singolo titolo.',
        )
    } finally {
      if (pending.current === controller) {
        pending.current = null
        mark('')
      }
    }
  }
  return (
    <details className="quote-status audit-panel">
      <summary>
        <ScanLine />
        <span>
          <b>Confronto del portafoglio</b>
          <small>
            EODHD × Eulerpool · {Object.keys(results).length} su {items.length} controllati
          </small>
        </span>
        <ChevronDown />
      </summary>
      <div>
        <p>
          Prezzi dal flusso autorizzato. Confronta i bilanci dei codici selezionati, prima Eulerpool in
          Europa, prima EODHD negli USA. Fino a 5 richieste a consumo per titolo, senza inviare pesi, tesi o
          quantità. I risultati restano in questa vista.
        </p>
        {busy ? (
          <button className="secondary" onClick={() => pending.current?.abort()}>
            Interrompi · {busy}
          </button>
        ) : (
          next.length > 0 && (
            <button className="secondary" disabled={disabled} onClick={() => run(next)}>
              Confronta · {next.map((i) => i.code).join(', ')}
            </button>
          )
        )}
        {notice && (
          <p className="amber" role="status">
            {notice}
          </p>
        )}
      </div>
      {items.map((item) => {
        const r = results[item.code]
        const price = feed.coverage?.used.find((q) => q.code === item.code)
        return (
          <div key={item.code}>
            <div className="filing-line">
              <b>
                {item.name} · {item.code}
              </b>
              <button className="text-button" disabled={disabled || !!busy} onClick={() => run([item])}>
                {r ? 'Ripeti' : 'Confronta solo questo'}
              </button>
            </div>
            <small>
              {item.isin || 'ISIN mancante'} ·{' '}
              {price
                ? `${price.source || 'EODHD'} · ${fmt(price.price, 3)} ${item.currency} · ${time(price.timestamp)}`
                : 'Nessun controvalore intraday per questo codice'}
            </small>
            {r && (
              <>
                <p>
                  <b>{r.verdict}</b> · {time(r.at)}
                </p>
                {r.checks.map(({ source, report, issue }) => (
                  <small key={source}>
                    {source} ·{' '}
                    {report &&
                      `${report.isin || 'ISIN assente'} · esercizio ${dateLabel(report.yearly[0]?.date ?? '')} · trimestre ${dateLabel(report.quarterly[0]?.date ?? '')} · `}
                    {issue || 'controlli di base superati'}
                  </small>
                ))}
                {r.comparison?.reason && <small>{r.comparison.reason}</small>}
                {r.comparison?.values && (
                  <details>
                    <summary>
                      Voci comuni · {r.comparison.date} · {r.comparison.currency}
                      <ChevronDown />
                    </summary>
                    {r.comparison.values.map((v) => (
                      <small key={v.label} className={v.gap != null && v.gap > 2 ? 'amber' : ''}>
                        {v.label} · EODHD {v.first == null ? '—' : fmt(v.first)} · Eulerpool{' '}
                        {v.second == null ? '—' : fmt(v.second)} ·{' '}
                        {v.gap === null ? 'non confrontabile' : `scarto ${fmt(v.gap)}%`}
                      </small>
                    ))}
                  </details>
                )}
              </>
            )}
          </div>
        )
      })}
    </details>
  )
}
