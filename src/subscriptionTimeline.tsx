import { memo, useEffect, useRef, useState } from 'react'
import { dateLabel } from './book'
import { outcomes, providers, results, type Provider, type Report } from './subscriptions'
import {
  appendHistory,
  historyKey,
  readHistory,
  setRetention,
  summarize,
  trend,
  type Summary,
} from './subscriptionHistory'

function load() {
  try {
    return { saved: readHistory(localStorage), error: '' }
  } catch {
    return {
      saved: null,
      error: 'Cronologia non leggibile. Verifica la memoria del browser o azzera i dati.',
    }
  }
}

export function useSubscriptionHistory() {
  const [{ saved, error }, update] = useState(load)
  const [session, setSession] = useState<Summary[]>([])
  const paused = useRef(!!error)
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== historyKey && event.key !== null) return
      const next = load()
      paused.current = !!next.error
      update(next)
      setSession([])
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function record(report: Report) {
    const entry = summarize(report)
    if (!paused.current) {
      try {
        const entries = appendHistory(localStorage, entry)
        update({ saved: entries, error: '' })
        if (entries) return
      } catch {
        paused.current = true
        update((previous) => ({
          ...previous,
          error: 'Salvataggio sospeso. Verifica la memoria del browser.',
        }))
      }
    }
    setSession((previous) => [entry, ...previous].slice(0, 8))
  }

  function retain(enabled: boolean) {
    try {
      const entries = setRetention(localStorage, enabled ? session : null)
      update({ saved: entries, error: '' })
      paused.current = false
      setSession([])
    } catch {
      paused.current = true
      update((previous) => ({
        ...previous,
        error: enabled
          ? 'Salvataggio non riuscito.'
          : 'Cancellazione non riuscita. Riprova o elimina i dati del sito.',
      }))
      if (!enabled) setSession([])
    }
  }

  return { record, history: saved ?? session, retained: saved !== null, error, retain }
}

function describe(entry: Summary, name: Provider) {
  const { day, state, operation, daily, remaining, limit, used, inputTokens, outputTokens } = entry[name]
  return [
    dateLabel(day),
    outcomes[state],
    operation && results[operation],
    used !== undefined && `${used} usate`,
    remaining !== undefined && `${remaining}${limit !== undefined ? ` su ${limit}` : ''} residue`,
    daily !== undefined && `${daily} residue nel giorno`,
    inputTokens !== undefined &&
      outputTokens !== undefined &&
      `Token: ${inputTokens} in / ${outputTokens} out`,
  ]
    .filter(Boolean)
    .join(' · ')
}

export function SubscriptionTimeline({
  history,
  retained,
  error,
  retain,
}: ReturnType<typeof useSubscriptionHistory>) {
  return (
    <details className="check-history">
      <summary>
        Cronologia e consumi · {history.length} controlli · {retained ? 'su dispositivo' : 'in questa scheda'}
      </summary>
      <label className="check">
        <input type="checkbox" checked={retained} onChange={(event) => retain(event.target.checked)} />
        Conserva su questo dispositivo i riepiloghi visibili e i prossimi, fino a 30 controlli
      </label>
      <p>
        Solo giorno di Roma, servizio, esito e consumi disponibili. Nessuna nuova richiesta. Disattivando
        elimini la cronologia locale. Senza consenso restano solo gli ultimi 8 controlli in memoria.
      </p>
      <button className="text-button" onClick={() => retain(false)}>
        Azzera cronologia e revoca consenso
      </button>
      {error && <p role="alert">{error}</p>}
      {history.length > 0 && <TimelineEntries history={history} />}
    </details>
  )
}

// Live price ticks don't change the local archive.
const TimelineEntries = memo(function TimelineEntries({ history }: { history: Summary[] }) {
  return (
    <>
      <p>
        Dal meno al più recente → Verde: prova riuscita · Arancio: problema · Azzurro: solo accesso · Grigio:
        verifica saltata.
      </p>
      <div className="service-trends">
        {providers.map((name) => {
          const points = history.map((entry) => trend(entry[name])).reverse()
          const count = (value: ReturnType<typeof trend>) => points.filter((point) => point === value).length
          return (
            <section key={name}>
              <b>{name}</b>
              <div className="trend-track" aria-hidden="true">
                {points.map((point, index) => (
                  <i
                    key={index}
                    data-trend={point}
                    title={describe(history[history.length - index - 1], name)}
                  />
                ))}
              </div>
              <span className="green">{count('passed')} riuscite</span> ·{' '}
              <span className="amber">{count('failure')} problemi</span>
              <br />
              {count('access')} solo accesso · {count('skipped')} saltate
            </section>
          )
        })}
      </div>
      <p>
        Dettaglio dal più recente · I contatori sono istantanee, non addebiti da sommare. Per i costi consulta
        la fattura del fornitore.
      </p>
      {history.map((entry, index) => (
        <div key={index}>
          {providers.map((name) => (
            <span key={name}>
              <b>{name}</b> · {describe(entry, name)}
            </span>
          ))}
        </div>
      ))}
    </>
  )
})
