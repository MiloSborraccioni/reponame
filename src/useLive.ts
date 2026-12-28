import { useEffect, useRef, useState } from 'react'
import { channelOf, freshFx, recentTicks, type FxTick, type LiveEvent, type Channel } from './liveData'
import { intradayLimit, type Feed, type Quote } from './market'

type State = { ticks: Quote[]; fx?: FxTick; status: Partial<Record<Channel, string>>; error?: string }
const empty: State = { ticks: [], status: {} }
const unavailable = 'Diretta interrotta. Controlla la rete e riprova.'
class Refused extends Error {}

async function listen(codes: string[], signal: AbortSignal, receive: (event: LiveEvent) => void) {
  const response = await fetch('/api/live', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codes }),
    signal,
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const message = typeof data?.error === 'string' ? data.error : unavailable
    if (response.status < 500 && response.status !== 408) throw new Refused(message)
    throw Error(message)
  }
  if (!response.body || !response.headers.get('content-type')?.includes('application/x-ndjson'))
    throw Error('Diretta non disponibile. Riapri la versione web privata.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) return
      const lines = (pending + decoder.decode(value, { stream: true })).split('\n')
      pending = lines.pop()!
      for (const line of lines) if (line) receive(JSON.parse(line))
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// A tab may resume the same subscription when visible. It can never extend
// consent to a changed mapping, reconnect a refused market, or run in background.
export function useLive(active: Feed | null, readConsent: () => Feed | null) {
  const [state, set] = useState<State>(empty)
  const retry = useRef<(() => void) | null>(null)
  const running = active?.intraday === true
  useEffect(() => {
    if (!active || !running) {
      set(empty)
      return
    }
    const codes = Object.values(active.mapping)
    if (active.forex === true) codes.push('EURUSD')
    set(empty)
    let rejected: State['status'] = {}
    let refused = false
    let current: AbortController | undefined
    let heartbeat = 0
    let reconnect: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    function pause() {
      clearTimeout(reconnect)
      current?.abort()
      current = undefined
    }
    function recover() {
      if (refused || attempts >= 2 || !codes.some((c) => !rejected[channelOf(c)])) return
      reconnect = setTimeout(run, [3000, 12000][attempts++])
    }
    async function run() {
      pause()
      if (refused) return
      if (document.hidden || !navigator.onLine) {
        set((s) => ({
          ...s,
          ticks: recentTicks(codes, s.ticks, Date.now()),
          status: { ...rejected },
          error: 'In pausa · torna in primo piano con la rete attiva.',
        }))
        return
      }
      const controller = (current = new AbortController())
      const healthy = new Set<Channel>()
      set((s) => ({ ...s, status: { ...rejected }, error: undefined }))
      try {
        while (!controller.signal.aborted) {
          if (JSON.stringify(readConsent()) !== JSON.stringify(active)) {
            set({ ...empty, error: 'Consenso non disponibile. Riconferma i ticker.' })
            return
          }
          const selected = codes.filter((c) => !rejected[channelOf(c)])
          if (!selected.length) return
          healthy.clear()
          let renew = false
          heartbeat = Date.now()
          await listen(selected, controller.signal, (event) => {
            if (controller.signal.aborted) return
            heartbeat = Date.now()
            if (event.kind === 'renew') renew = true
            if (event.kind === 'ready' || event.kind === 'error') {
              const { region } = event
              if (event.kind === 'error') rejected[region] = event.message
              else healthy.add(region)
              set((s) => ({
                ...s,
                status: { ...s.status, [region]: event.kind === 'ready' ? 'Connesso' : event.message },
                ticks: s.ticks.filter((q) => !rejected[channelOf(q.code)]),
                fx: rejected.forex ? undefined : s.fx,
              }))
            }
            if (
              event.kind === 'fx' &&
              !rejected.forex &&
              selected.includes('EURUSD') &&
              freshFx(event.tick, Date.now())
            ) {
              healthy.add('forex')
              set((s) => (s.fx && s.fx.timestamp > event.tick.timestamp ? s : { ...s, fx: event.tick }))
            }
            if (event.kind === 'ticks') {
              const now = Date.now()
              const ticks = recentTicks(selected, event.quotes, now).filter(
                (q) => !rejected[channelOf(q.code)],
              )
              for (const q of ticks) healthy.add(channelOf(q.code))
              if (ticks.length)
                set((s) => ({ ...s, ticks: recentTicks(selected, [...s.ticks, ...ticks], now) }))
            }
          })
          if (controller.signal.aborted || selected.every((c) => rejected[channelOf(c)])) return
          if (!renew || !selected.some((c) => healthy.has(channelOf(c)) && !rejected[channelOf(c)]))
            throw Error(unavailable)
          // A complete healthy stream cycle restores the retry budget, not
          // merely opening a connection which immediately drops again.
          attempts = 0
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          pause()
          refused = err instanceof Refused
          set((s) => ({
            ...s,
            status: { ...rejected },
            error: err instanceof Error && !(err instanceof TypeError) ? err.message : unavailable,
          }))
          recover()
        }
      }
    }
    // Only a deliberate refresh can retry refused channels. Keep each last
    // valid observation until its own expiry during a transport interruption.
    retry.current = () => {
      if (current && !Object.keys(rejected).length) return
      refused = false
      attempts = 0
      rejected = {}
      void run()
    }
    const timer = setInterval(() => {
      const now = Date.now()
      if (current && now - heartbeat > 16000 && codes.some((c) => !rejected[channelOf(c)])) {
        pause()
        set((s) => ({
          ...s,
          status: { ...rejected },
          error: 'Nessun segnale dal server. Verifica rete e supporto dello streaming.',
        }))
        recover()
      } else
        set((s) =>
          s.ticks.some((q) => now - q.timestamp > intradayLimit)
            ? { ...s, ticks: recentTicks(codes, s.ticks, now) }
            : s,
        )
    }, 1000)
    const events = ['online', 'offline', 'pageshow']
    for (const event of events) window.addEventListener(event, run)
    document.addEventListener('visibilitychange', run)
    window.addEventListener('pagehide', pause)
    void run()
    return () => {
      retry.current = null
      pause()
      clearInterval(timer)
      for (const event of events) window.removeEventListener(event, run)
      document.removeEventListener('visibilitychange', run)
      window.removeEventListener('pagehide', pause)
    }
  }, [active, running, readConsent])
  const visible = running ? state : empty
  const fx = active?.forex && visible.fx && freshFx(visible.fx, Date.now()) ? visible.fx : undefined
  return { ...visible, fx, fxExpired: !!visible.fx && !fx, running, retry: () => retry.current?.() }
}
