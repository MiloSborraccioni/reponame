import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Radio, RefreshCw } from 'lucide-react'
import {
  automaticEulerCheck,
  saveEulerCheck,
  checks,
  outcomes,
  providers,
  validReport,
  type Report,
} from './subscriptions'
import type { Quotes } from './quotes'

const validity = 15 * 60_000
function automatic() {
  try {
    return automaticEulerCheck(localStorage)
  } catch {
    return false
  }
}

// Mounted once outside the keyed page. Neither a ticker change, navigation
// nor the visibility heartbeat should spend another Eulerpool request.
export function SubscriptionMonitor({
  feed,
  size,
  prices,
}: {
  feed: Quotes
  size: number
  prices: () => void
}) {
  const [auto, setAuto] = useState(automatic)
  const [storageIssue, warn] = useState(false)
  const [report, setReport] = useState<Report>()
  const [busy, wait] = useState(false)
  const [problem, fail] = useState('')
  const [expired, expire] = useState(false)
  const [online, connect] = useState(navigator.onLine)
  const current = useRef<AbortController | null>(null)
  const checked = useRef(0)

  async function run(eulerpool: boolean) {
    if (current.current || !navigator.onLine) return
    const controller = new AbortController()
    current.current = controller
    wait(true)
    fail('')
    try {
      const res = await fetch('/api/subscriptions', {
        method: 'POST',
        mode: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eulerpool }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(13000)]),
      })
      if (controller.signal.aborted) return
      if (res.status === 429) return fail('Troppe verifiche. Riprova fra un minuto.')
      if (res.status === 401 || res.status === 403)
        return fail('Sessione non verificata. Riapri Meridian e accedi.')
      if (!res.ok) throw Error()
      const data = await res.json()
      if (!validReport(data) || providers.some((name) => Math.abs(Date.now() - data[name].at) > validity))
        throw Error()
      if (controller.signal.aborted) return
      checked.current = Math.min(...providers.map((name) => data[name].at))
      setReport(data)
      expire(false)
    } catch {
      if (!controller.signal.aborted) fail('Controllo non riuscito. Verifica la connessione e riprova.')
    } finally {
      if (current.current === controller) {
        current.current = null
        wait(false)
      }
    }
  }
  useEffect(() => {
    let started = false
    function update() {
      connect(navigator.onLine)
      if (checked.current && (!navigator.onLine || Math.abs(Date.now() - checked.current) >= validity))
        expire(true)
      if (started || document.hidden || !navigator.onLine) return
      started = true
      void run(automatic())
    }
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    window.addEventListener('pageshow', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      current.current?.abort()
      current.current = null
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
      window.removeEventListener('pageshow', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  useEffect(() => {
    if (!report) return
    const timer = setTimeout(() => expire(true), Math.max(0, checked.current + validity - Date.now()))
    return () => clearTimeout(timer)
  }, [report])
  const recent = !!report && !expired && online && !busy && !problem
  const verified = providers.filter((name) => report?.[name].state === 'verified')
  const issues = providers.filter((name) => report && !['verified', 'skipped'].includes(report[name].state))
  const summary = !online
    ? 'Offline · verifiche sospese'
    : busy
      ? 'Verifica in corso…'
      : problem ||
        (expired
          ? 'Verifica scaduta'
          : `${verified.length}/3 verificati${issues.length ? ` · controlla ${issues.join(', ')}` : report?.Eulerpool.state === 'skipped' ? ' · Eulerpool da verificare' : ''}`)
  const liveIssue = feed.live.error || Object.values(feed.live.status).some((s) => s !== 'Connesso')
  return (
    <details className="sub-monitor">
      <summary>
        <Radio size={15} />
        <b>Abbonamenti</b>
        <span className={recent && verified.length === 3 && !liveIssue ? 'green' : 'amber'} role="status">
          {summary}
          {recent && feed.active && liveIssue ? ' · problema con la diretta' : ''}
        </span>
        <ChevronDown size={15} />
      </summary>
      {report && (
        <>
          {!recent && <small>Ultimo controllo · risultati precedenti, non attuali</small>}
          <div className="sub-results">
            {providers.map((name) => {
              const { state, at, remaining, limit } = report[name]
              return (
                <div key={name}>
                  <b>{name}</b>
                  <small>{checks[name]}</small>
                  <strong className={!recent ? '' : state === 'verified' ? 'green' : 'amber'}>
                    {outcomes[state]}
                  </strong>
                  {state !== 'skipped' && (
                    <small>{new Date(at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} · Roma</small>
                  )}
                  {remaining !== undefined && (
                    <small>
                      {name === 'EODHD' ? 'Quota giornaliera inclusa' : 'Quota della finestra'}:{' '}
                      {remaining.toLocaleString('it-IT')}
                      {limit !== undefined ? ` su ${limit.toLocaleString('it-IT')}` : ''} residue
                    </small>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
      <p>
        Un controllo riuscito vale solo per la funzione indicata. Non verifica tutti i listini, lo streaming o
        il credito per generare analisi IA.
      </p>
      <button className="text-button" onClick={prices}>
        {feed.active
          ? `Prezzi entro 15 min: ${feed.freshCount}/${size}${liveIssue ? ' · controlla la diretta' : ''}`
          : 'Diretta non attiva'}{' '}
        · Apri Quotazioni →
      </button>
      {feed.active && <small>{feed.live.error || feed.message || feed.label}</small>}
      {report && providers.some((name) => ['missing', 'unauthorized'].includes(report[name].state)) && (
        <a
          className="text-button"
          target="_blank"
          rel="noreferrer"
          href="https://cursor.com/dashboard/apps/security/secrets"
        >
          Verifica le chiavi in App Secrets ↗
        </a>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={auto}
          disabled={busy}
          onChange={(event) => {
            try {
              const next = event.target.checked
              saveEulerCheck(localStorage, next)
              setAuto(next)
              warn(false)
              if (next && (!recent || report?.Eulerpool.state === 'skipped')) void run(true)
            } catch {
              warn(true)
            }
          }}
        />
        Verifica anche Eulerpool ora e a ogni apertura su questo dispositivo
      </label>
      {storageIssue && <small role="alert">Preferenza non salvata. Controlla la memoria del browser.</small>}
      <small>
        Ogni verifica con Eulerpool usa fino a una richiesta del piano, con possibili costi oltre quota.
        Nessuna posizione inviata, nessuna generazione IA.
      </small>
      <div className="sub-actions">
        <button className="secondary" disabled={busy || !online} onClick={() => run(true)}>
          <RefreshCw size={15} />
          Verifica tutti ora
        </button>
        <button className="text-button" disabled={busy || !online} onClick={() => run(false)}>
          Solo EODHD e OpenAI
        </button>
      </div>
    </details>
  )
}
