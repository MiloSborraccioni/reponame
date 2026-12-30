import { createContext, useContext } from 'react'
import { offline, type Services } from './procurement.ts'

type Phase = 'checking' | 'verified' | 'temporary' | 'session' | 'preview' | 'offline' | 'local'
export type ServiceStatus = {
  phase: Phase
  access: Services
  privateOpening: boolean
  hadPrivateAccess: boolean
  // Evidence for labels only. A missing field is not a negative answer.
  last: Partial<Services>
}

export function initialStatus(phase: Phase = 'checking'): ServiceStatus {
  return { phase, access: offline, privateOpening: false, hadPrivateAccess: false, last: {} }
}

// A single in-memory snapshot for the app, analyst and market sources.
// Opening a panel never starts another check or restores a previous session.
export const ServiceContext = createContext(initialStatus())
export function useServiceStatus() {
  return useContext(ServiceContext)
}

export const serviceMessages: Record<Phase, string> = {
  checking: 'Verifica dei servizi in corso…',
  verified: '',
  temporary: 'Verifica dei servizi non riuscita. Controlla la connessione e riprova.',
  session: 'Accesso privato non verificato. Riapri Meridian dal sito pubblicato e accedi di nuovo.',
  preview: 'Sei in anteprima. Apri la versione privata pubblicata per verificare i servizi.',
  offline: 'Sei offline. Riconnettiti per verificare i servizi.',
  local: 'Per i servizi online apri la versione web privata di Meridian.',
}

export function keyLabel(status: ServiceStatus, key: keyof Services) {
  if (status.phase === 'verified') {
    if (status.last[key] === true) return 'Chiave configurata'
    if (status.last[key] === false) return 'Chiave non configurata'
    return 'Stato non comunicato'
  }
  if (status.last[key]) return 'Configurata all’ultima verifica'
  if (status.phase === 'checking') return 'Verifica in corso…'
  if (status.phase === 'session') return 'Accesso da verificare'
  if (status.phase === 'preview') return 'Anteprima'
  if (status.phase === 'offline') return 'Offline'
  return 'Stato non verificato'
}

export function analystNotice(status: ServiceStatus) {
  if (status.phase === 'verified') {
    if (status.access.ai) return ''
    return status.last.ai === false
      ? 'La chiave API OpenAI non è configurata nella versione privata.'
      : 'Stato di OpenAI non comunicato dal server.'
  }
  const previous = status.last.ai ? 'OpenAI era configurato all’ultima verifica. ' : ''
  return previous + serviceMessages[status.phase]
}

const keys = Object.keys(offline) as (keyof Services)[]
async function readStatus(signal: AbortSignal) {
  const response = await fetch('/api/market', {
    method: 'GET',
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'manual',
    signal,
  })
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (
    response.redirected ||
    response.type === 'opaqueredirect' ||
    (response.status >= 300 && response.status < 400) ||
    [401, 403].includes(response.status) ||
    (response.ok && mime === 'text/html')
  )
    return initialStatus('session')
  if (response.status >= 400 && response.status < 500 && response.status !== 408)
    return initialStatus('temporary') // Do not retry client errors or rate limits automatically.
  if (!response.ok || mime !== 'application/json') throw Error()
  const data = await response.json()
  // The local API marks its simulated identity as preview even when development
  // subscriptions are configured. Never grant it the private portfolio opening.
  const local =
    data?.preview === true &&
    typeof location !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(location.hostname) &&
    keys.some((key) => data[key] === true)
  if (data?.preview === true && !local) return initialStatus('preview')
  if (typeof data?.market !== 'boolean') throw Error()
  if (!local && data.privateOpening !== true) return initialStatus('session')
  const status = initialStatus('verified')
  status.privateOpening = status.hadPrivateAccess = !local
  status.access = { ...offline }
  for (const key of keys) {
    if (typeof data[key] !== 'boolean') continue
    status.last[key] = status.access[key] = data[key]
  }
  return status
}

const validity = 15 * 60_000
const timeout = 9000
const backoff = [3000, 10000, 30000]

export function watchServiceStatus(
  report: (status: ServiceStatus) => void,
  refresh: () => void,
  page: EventTarget & { hidden: boolean } = document,
  events: EventTarget = window,
  connection: { onLine: boolean } = navigator,
) {
  let status = initialStatus()
  let current: AbortController | undefined
  let deadline: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let expiry: ReturnType<typeof setTimeout> | undefined
  let requestExpires = 0
  let expires = 0
  let nextRefresh = 0
  let failures = 0
  let manualOnly = false
  function publish(next: ServiceStatus) {
    status = next
    report(next)
  }
  function suspend(phase: Phase) {
    clearTimeout(expiry)
    publish({ ...initialStatus(phase), last: status.last, hadPrivateAccess: status.hadPrivateAccess })
  }
  function interrupt() {
    clearTimeout(deadline)
    clearTimeout(retry)
    current?.abort()
    current = undefined
  }
  function failed() {
    interrupt()
    suspend(connection.onLine ? 'temporary' : 'offline')
    if (connection.onLine && failures < backoff.length) retry = setTimeout(update, backoff[failures++])
  }
  function refreshIfDue() {
    if (!page.hidden && connection.onLine && Date.now() >= nextRefresh) {
      nextRefresh = Date.now() + validity
      refresh()
    }
  }
  function update() {
    if (manualOnly || page.hidden) return
    if (!connection.onLine) return disconnect()
    const now = Date.now()
    if (current && now < requestExpires) return
    interrupt()
    if (status.phase !== 'verified' || now >= expires) suspend('checking')
    const controller = (current = new AbortController())
    // WebKit may leave a request unresolved even after abort. Release the slot
    // ourselves and never let a late response clear a newer request.
    requestExpires = now + timeout
    deadline = setTimeout(failed, timeout)
    void readStatus(controller.signal).then(
      (result) => {
        if (current !== controller) return
        if (result.phase === 'verified' && Date.now() >= requestExpires) return failed()
        interrupt()
        clearTimeout(expiry)
        failures = 0
        manualOnly = result.phase === 'session' || result.phase === 'temporary'
        if (result.phase === 'temporary') return suspend('temporary')
        publish(result)
        if (result.phase === 'verified') {
          expires = Date.now() + validity
          retry = setTimeout(update, validity - 60_000)
          expiry = setTimeout(() => suspend(current ? 'checking' : 'temporary'), validity)
        }
      },
      () => {
        if (current === controller) failed()
      },
    )
    refreshIfDue()
  }
  function disconnect() {
    interrupt()
    if (!manualOnly) suspend('offline')
  }
  function resume() {
    if (!page.hidden) update()
    else interrupt()
  }
  update()
  const timer = setInterval(() => {
    refreshIfDue()
    if (status.phase !== 'verified') update()
  }, validity)
  events.addEventListener('online', update)
  events.addEventListener('offline', disconnect)
  events.addEventListener('pageshow', resume)
  events.addEventListener('pagehide', interrupt)
  events.addEventListener('focus', resume)
  page.addEventListener('visibilitychange', resume)
  return {
    retry() {
      manualOnly = false
      failures = 0
      update()
    },
    dispose() {
      interrupt()
      clearTimeout(expiry)
      clearInterval(timer)
      events.removeEventListener('online', update)
      events.removeEventListener('offline', disconnect)
      events.removeEventListener('pageshow', resume)
      events.removeEventListener('pagehide', interrupt)
      events.removeEventListener('focus', resume)
      page.removeEventListener('visibilitychange', resume)
    },
  }
}
