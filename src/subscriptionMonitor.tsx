import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Radio, RefreshCw } from 'lucide-react'
import {
  automaticPremiumCheck,
  savePremiumCheck,
  expiresAt,
  operations,
  results,
  checks,
  outcomes,
  providers,
  validReport,
  type Report,
} from './subscriptions'
import type { Quotes } from './quotes'
import './diagnostics.css'

const validity = 15 * 60_000
function automatic() {
  try {
    return automaticPremiumCheck(localStorage)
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
  const [history, record] = useState<Report[]>([])
  const report = history[0]
  const [busy, wait] = useState(false)
  const [problem, fail] = useState('')
  const [expired, expire] = useState(false)
  const [online, connect] = useState(navigator.onLine)
  const current = useRef<AbortController | null>(null)
  const deadline = useRef(0)

  async function run(operational: boolean) {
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
        body: JSON.stringify(operational ? { operational: true } : { eulerpool: false }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(operational ? 38000 : 13000)]),
      })
      if (controller.signal.aborted) return
      if (res.status === 429) return fail('Troppe verifiche. Riprova fra un minuto.')
      if (res.status === 401 || res.status === 403)
        return fail('Sessione non verificata. Riapri Meridian e accedi.')
      if (!res.ok) throw Error()
      const data = await res.json()
      if (
        !validReport(data, operational) ||
        providers.some((name) => Math.abs(Date.now() - data[name].at) > validity)
      )
        throw Error()
      if (controller.signal.aborted) return
      deadline.current = expiresAt(data)
      record((previous) => [data, ...previous].slice(0, 8))
      expire(deadline.current <= Date.now())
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
      if (deadline.current && (!navigator.onLine || Date.now() >= deadline.current)) expire(true)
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
    const timer = setTimeout(() => expire(true), Math.max(0, deadline.current - Date.now()))
    return () => clearTimeout(timer)
  }, [report])
  const recent = !!report && !expired && online && !busy && !problem
  const verified = providers.filter((name) => report?.[name].state === 'verified')
  const passed = providers.filter((name) => report?.[name].operation === 'passed')
  const issues = providers.filter((name) => {
    if (!report) return false
    const { state, operation } = report[name]
    return (
      !['verified', 'skipped'].includes(state) || (operation && !['passed', 'outside'].includes(operation))
    )
  })
  const outside = providers.some((name) => report?.[name].operation === 'outside')
  const counts = `${verified.length}/3 accessi · ${passed.length}/3 prove operative`
  const detail = issues.length
    ? ` · controlla ${issues.join(', ')}`
    : outside
      ? ' · fuori orario Milano'
      : report?.Eulerpool.state === 'skipped'
        ? ' · solo accesso'
        : ''
  const summary = !online
    ? 'Offline · verifiche sospese'
    : busy
      ? 'Verifica in corso…'
      : problem || (expired ? 'Verifica scaduta' : counts + detail)
  const liveIssue = feed.live.error || Object.values(feed.live.status).some((s) => s !== 'Connesso')
  return (
    <details className="sub-monitor">
      <summary>
        <Radio size={15} />
        <b>Abbonamenti</b>
        <span className={recent && passed.length === 3 && !liveIssue ? 'green' : 'amber'} role="status">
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
              const {
                state,
                at,
                remaining,
                limit,
                operation,
                observedAt,
                used,
                daily,
                inputTokens,
                outputTokens,
              } = report[name]
              return (
                <div
                  key={name}
                  data-health={
                    !recent ? 'old' : operation === 'passed' ? 'ok' : issues.includes(name) ? 'warn' : 'idle'
                  }
                >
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
                      {name === 'EODHD' ? 'Quota giornaliera inclusa' : 'Quota della finestra'} al controllo
                      di accesso: {remaining.toLocaleString('it-IT')}
                      {limit !== undefined ? ` su ${limit.toLocaleString('it-IT')}` : ''} residue
                    </small>
                  )}
                  {remaining !== undefined && !!limit && (
                    <meter min={0} max={limit} value={remaining} aria-label={`Quota residua ${name}`} />
                  )}
                  {daily !== undefined && (
                    <small>Residue oggi all’accesso: {daily.toLocaleString('it-IT')}</small>
                  )}
                  {used !== undefined && <small>Consumo giornaliero: {used.toLocaleString('it-IT')}</small>}
                  {name === 'EODHD' && state === 'verified' && remaining === undefined && (
                    <small>Contatore giornaliero non aggiornato</small>
                  )}
                  {operation ? (
                    <div className="sub-operation">
                      <small>{operations[name]}</small>
                      <strong className={!recent ? '' : operation === 'passed' ? 'green' : 'amber'}>
                        {results[operation]}
                      </strong>
                      {inputTokens !== undefined && (
                        <small>
                          Token della prova · {inputTokens} in ingresso / {outputTokens} in uscita
                        </small>
                      )}
                      {name === 'Eulerpool' && operation === 'forbidden' && (
                        <small>
                          Le metriche restano accessibili. In Fonti puoi provare Latest separatamente, senza
                          attivare la diretta.
                        </small>
                      )}
                      {observedAt && (
                        <small>
                          Dato delle{' '}
                          {new Date(observedAt).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })} ·
                          Roma
                        </small>
                      )}
                    </div>
                  ) : (
                    <div className="sub-operation">
                      <small>{operations[name]} · non verificato</small>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <details className="check-history">
            <summary>Cronologia e consumi · {history.length} controlli</summary>
            <p>
              Ultimi 8 controlli in questa scheda. I contatori sono istantanee del conto, non addebiti da
              sommare. Importi e tariffe non comunicati: consulta la fattura del fornitore.
            </p>
            {history.map(({ EODHD, Eulerpool, OpenAI }, index) => (
              <div key={index}>
                <b>{new Date(OpenAI.at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} Roma</b>
                <span>
                  EODHD ·{' '}
                  {EODHD.used === undefined ? outcomes[EODHD.state] : `${EODHD.used}/${EODHD.limit} usate`}
                </span>
                <span>
                  Eulerpool ·{' '}
                  {Eulerpool.remaining === undefined
                    ? outcomes[Eulerpool.state]
                    : `${Eulerpool.remaining} residue`}
                  {Eulerpool.operation && ` · Scambio: ${results[Eulerpool.operation]}`}
                </span>
                <span>
                  OpenAI · {OpenAI.operation ? results[OpenAI.operation] : outcomes[OpenAI.state]}
                  {OpenAI.inputTokens !== undefined &&
                    ` · ${OpenAI.inputTokens + OpenAI.outputTokens!} token`}
                </span>
              </div>
            ))}
          </details>
        </>
      )}
      <p>
        Le prove riguardano Prysmian a Milano e una risposta breve del modello. Per gli altri titoli e la
        diretta verifica la copertura del portafoglio.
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
              savePremiumCheck(localStorage, next)
              setAuto(next)
              warn(false)
            } catch {
              warn(true)
            }
          }}
        />
        Autorizzo le prove a consumo dalle prossime aperture su questo dispositivo
      </label>
      {storageIssue && <small role="alert">Preferenza non salvata. Controlla la memoria del browser.</small>}
      <small>
        Ogni prova completa può consumare quota o credito: fino a una barra EODHD, due richieste Eulerpool e
        una risposta OpenAI di massimo 256 token. Nessuna posizione inviata.
      </small>
      <div className="sub-actions">
        <button className="secondary" disabled={busy || !online} onClick={() => run(true)}>
          <RefreshCw size={15} />
          Verifica tutti ora
        </button>
        <button className="text-button" disabled={busy || !online} onClick={() => run(false)}>
          Solo accesso EODHD e OpenAI
        </button>
      </div>
    </details>
  )
}
