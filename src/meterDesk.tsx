import { useState, useEffect } from 'react'
import { fmt } from './book'
import { journal, enableMeter, meterEvent, services, summary } from './meter'
import './statementMap.css'

export function MeterDesk() {
  const [rows, set] = useState(journal)
  const [rates, update] = useState(['', ''])
  const [error, warn] = useState(false)
  useEffect(() => {
    const refresh = () => set(journal())
    window.addEventListener(meterEvent, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(meterEvent, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  const [input, output] = rates.map((v) => (/^\d+([.,]\d+)?$/.test(v) ? Number(v.replace(',', '.')) : NaN))
  return (
    <details className="fact-map">
      <summary>Registro operativo e consumi · {rows ? rows.length + ' richieste' : 'disattivato'}</summary>
      <p>
        Ultime 250 richieste web su questo dispositivo: mercati, minuti, AI e test abbonamenti. Solo servizio,
        ora, durata, stato HTTP e conteggi token disponibili. Non misura WebSocket, attività in background o
        singole chiamate a monte. Un 200 non garantisce la qualità dei dati.
      </p>
      <button
        className="secondary"
        onClick={() => {
          try {
            enableMeter(!rows)
            warn(false)
          } catch {
            warn(true)
          }
        }}
      >
        {rows ? 'Disattiva e cancella registro' : 'Attiva registro locale'}
      </button>
      {error && <small>Archivio locale non disponibile.</small>}
      {rows && (
        <>
          <div className="idea-inputs">
            {['Ingresso', 'Uscita'].map((name, i) => (
              <label key={name}>
                {name} USD / milione di token
                <input
                  inputMode="decimal"
                  maxLength={10}
                  value={rates[i]}
                  onChange={(e) => update(rates.map((s, j) => (i === j ? e.target.value : s)))}
                />
              </label>
            ))}
          </div>
          <div className="fact-tiles">
            {services.map((s) => {
              const r = summary(rows, s, input, output)
              return (
                <div key={s}>
                  <b>{s}</b>
                  <small>
                    {r.ok}/{r.count} HTTP 2xx · {r.ms === null ? '—' : r.ms + ' ms medi'}
                  </small>
                  {s === 'OpenAI' && (
                    <small>
                      {r.tokens || '—'} token rilevati ·{' '}
                      {r.cost === null
                        ? 'stima non disponibile'
                        : `${fmt(r.cost, 5)} USD su ${r.priced}/${r.count} invii`}
                    </small>
                  )}
                </div>
              )
            })}
          </div>
          <small>
            Stima alle tariffe inserite solo per risposte con conteggi separati, senza sconti, cache o
            imposte. Non è la fattura.
          </small>
          {rows
            .slice(-20)
            .reverse()
            .map((r, i) => (
              <small key={i} className={r.status >= 200 && r.status < 300 ? '' : 'amber'}>
                {new Date(r.at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} Roma · {r.service} ·{' '}
                {r.status ? 'HTTP ' + r.status : 'rete o annullamento'} · {r.ms} ms
              </small>
            ))}
        </>
      )}
    </details>
  )
}
