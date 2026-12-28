import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'

async function api(body: object) {
  const res = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    mode: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Error()
  return res.json()
}
export function PushDesk() {
  const supported = !!(
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
  const [ready, setReady] = useState<ServiceWorkerRegistration>()
  const [active, toggle] = useState(false)
  const [message, tell] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!supported) return
    let mounted = true
    void navigator.serviceWorker.ready
      .then(async (reg) => {
        const device = await reg.pushManager.getSubscription()
        if (mounted) {
          setReady(reg)
          toggle(!!device)
        }
      })
      .catch(() => {
        if (mounted) tell('Servizio push non disponibile.')
      })
    return () => {
      mounted = false
    }
  }, [supported])
  async function configure() {
    if (!ready || busy) return
    setBusy(true)
    tell('')
    try {
      if (active) {
        const device = await ready.pushManager.getSubscription()
        if (device) {
          await api({ action: 'remove', endpoint: device.endpoint })
          await device.unsubscribe()
        }
        toggle(false)
        tell('Notifiche disattivate qui.')
      } else {
        if ((await Notification.requestPermission()) !== 'granted') {
          tell('Consenso non concesso. Controlla le impostazioni del dispositivo.')
          return
        }
        const { publicKey } = await api({ action: 'publicKey' })
        const device = await ready.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: publicKey,
        })
        try {
          await api({ action: 'add', device: device.toJSON() })
        } catch (e) {
          await device.unsubscribe()
          throw e
        }
        toggle(true)
        tell('Dispositivo registrato. Verifica anche il monitoraggio programmato.')
      }
    } catch {
      tell('Impossibile aggiornare le notifiche. Verifica rete e permessi.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel pad vault-desk">
      <h2>
        <BellRing /> Avvisi a schermo bloccato
      </h2>
      <p>
        Solo un richiamo a Intelligence, senza importi né nomi dei titoli. Per riceverlo ad app chiusa,
        autorizza il monitor e programma i controlli dal Mac. Su iPhone apri la web app dalla schermata Home.
      </p>
      {supported ? (
        <button className="secondary" disabled={!ready || busy} onClick={configure}>
          {active ? 'Disattiva su questo dispositivo' : 'Abilita su questo dispositivo'}
        </button>
      ) : (
        <p>Web Push non disponibile in questo browser.</p>
      )}
      <p role="status">{message}</p>
    </section>
  )
}
