import { useEffect, useState } from 'react'
import type { Monitor, Reading } from './intelligenceData.ts'

export const interval = 15 * 60_000

export function nextCheck(now: number, previous?: number) {
  return previous && previous <= now ? Math.max(now, previous + interval) : now
}

// Deliberately tab-scoped. A reload, a portfolio switch or leaving the private
// session cannot silently renew consent to premium requests.
export function useForeground(available: boolean) {
  const [selection, select] = useState<string[]>()
  const [due, schedule] = useState(0)
  const [latest, update] = useState<Monitor>()
  const [message, report] = useState('')
  const [running, run] = useState(false)
  function stop() {
    select(undefined)
    update(undefined)
    schedule(0)
    report('')
    run(false)
  }
  function start(monitor: Monitor) {
    if (!available || !monitor.codes.length) return
    schedule(nextCheck(Date.now(), monitor.latest?.at))
    select([...monitor.codes])
    report('')
  }
  useEffect(() => {
    if (!available) {
      stop()
      return
    }
    if (!selection || !due) return
    const controller = new AbortController()
    let pending = false
    const tick = async () => {
      if (document.hidden || !navigator.onLine || pending || Date.now() < due) return
      pending = true
      run(true)
      try {
        const response = await fetch('/api/intelligence', {
          method: 'POST',
          redirect: 'error',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
          body: JSON.stringify({ action: 'foreground', codes: selection }),
        })
        const data = await response.json()
        if (controller.signal.aborted) return
        if (!response.ok || !data?.latest || JSON.stringify(data.codes) !== JSON.stringify(selection)) {
          stop()
          report(
            response.status === 429
              ? 'Pausa: controllo recente o lista modificata. Rileggi lo stato prima di ripartire.'
              : 'Controlli sospesi. Verifica autorizzazione e fonti.',
          )
          return
        }
        update(data)
        report(
          data.latest.readings.some((r: Reading) => r.quote || r.news || r.earnings)
            ? 'Ultimo controllo completato.'
            : 'Nessuna fonte ha restituito dati al controllo.',
        )
        schedule(Date.now() + interval)
      } catch {
        if (controller.signal.aborted) return
        stop()
        report('Controlli sospesi: esito non ricevuto. Verifica lo stato prima di ripartire.')
      } finally {
        if (!controller.signal.aborted) run(false)
      }
    }
    void tick()
    const timer = window.setInterval(tick, 15000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('online', tick)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('online', tick)
    }
  }, [available, selection, due])
  return { selection, due, latest, message, running, start, stop }
}
export type Foreground = ReturnType<typeof useForeground>
