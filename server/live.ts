import WebSocket from 'ws'
import {
  channelOf,
  euroDollar,
  tradeFor,
  wireSymbol,
  type FxTick,
  type LiveEvent,
  type Channel,
} from '../src/liveData.ts'
import type { Quote } from '../src/market.ts'

function failure(status: number) {
  if ([401, 403].includes(status))
    return 'Accesso negato. Verifica chiave e abilitazione WebSocket EODHD per questo mercato.'
  if (status === 402) return 'Piano o quota insufficienti.'
  if (status === 422) return 'Abbonamento ai simboli rifiutato. Controlla codici, piano e limite simultaneo.'
  if (status === 429) return 'Troppe connessioni. Chiudi le altre dirette e riprova più tardi.'
  return 'Flusso interrotto. Verifica connessione e disponibilità del servizio.'
}

// Each POST is a bounded streaming response, not a WebSocket upgrade on the
// hosting platform. Only sanitized trades and status events leave the server.
export function liveResponse(
  codes: string[],
  token: string,
  signal: AbortSignal,
  connect = (url: URL) =>
    new WebSocket(url, {
      handshakeTimeout: 8000,
      followRedirects: false,
      perMessageDeflate: false,
      maxPayload: 32768,
    }),
) {
  const sockets = new Map<Channel, WebSocket>()
  let fx: FxTick | undefined
  const latest = new Map<string, Quote>()
  const encoder = new TextEncoder()
  let stop: () => void
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let ended = false
      function send(event: LiveEvent) {
        if (!ended) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
      }
      let idle = 0
      const flush = setInterval(() => {
        if ((controller.desiredSize ?? 0) <= 0) return
        if (latest.size || fx) {
          if (latest.size) send({ kind: 'ticks', quotes: [...latest.values()] })
          if (fx) send({ kind: 'fx', tick: fx })
          fx = undefined
          latest.clear()
          idle = 0
        } else if (++idle >= 5) {
          send({ kind: 'pulse' })
          idle = 0
        }
      }, 1000)
      const timeout = setTimeout(() => {
        send({ kind: 'renew' })
        finish()
      }, 50000)
      function finish(cancelled = false) {
        if (ended) return
        ended = true
        clearTimeout(timeout)
        clearInterval(flush)
        signal.removeEventListener('abort', abort)
        for (const socket of sockets.values()) socket.terminate()
        sockets.clear()
        if (!cancelled) controller.close()
      }
      const abort = () => finish()
      stop = () => finish(true)
      if (signal.aborted) return finish()
      signal.addEventListener('abort', abort, { once: true })
      send({ kind: 'pulse' })
      for (const region of ['eu', 'us', 'forex'] as const) {
        const symbols = new Map(codes.filter((c) => channelOf(c) === region).map((c) => [wireSymbol(c), c]))
        if (!symbols.size) continue
        // The upstream requires its token in the WSS handshake. Never forward
        // its URL, headers, error text or close reason to the browser or logs.
        const url = new URL(`wss://ws.eodhistoricaldata.com/ws/${region}`)
        url.searchParams.set('api_token', token)
        let socket: WebSocket
        try {
          socket = connect(url)
        } catch {
          send({ kind: 'error', region, message: failure(0) })
          continue
        }
        sockets.set(region, socket)
        function fail(status = 0) {
          if (ended || !sockets.delete(region)) return
          if (region === 'forex') fx = undefined
          for (const code of symbols.values()) latest.delete(code)
          send({ kind: 'error', region, message: failure(status) })
          socket.terminate()
          if (!sockets.size) finish()
        }
        socket.on('unexpected-response', (_, res) => {
          res.destroy()
          fail(res.statusCode)
        })
        socket.on('error', () => fail())
        socket.on('close', () => fail())
        socket.on('open', () => {
          if (!ended)
            socket.send(JSON.stringify({ action: 'subscribe', symbols: [...symbols.keys()].join(',') }))
        })
        socket.on('message', (data) => {
          if (ended || !sockets.has(region)) return
          try {
            const row = JSON.parse(data.toString())
            const status = Number(row.status_code ?? row.status)
            if (status >= 400) return fail(status)
            if (status === 200) return send({ kind: 'ready', region })
            if (region === 'forex') {
              const tick = euroDollar(row, Date.now())
              if (tick && (!fx || tick.timestamp >= fx.timestamp)) fx = tick
              return
            }
            const trade = tradeFor(symbols, row, Date.now())
            if (trade && trade.timestamp >= (latest.get(trade.code)?.timestamp ?? 0))
              latest.set(trade.code, trade)
          } catch {
            fail()
          }
        })
      }
      if (!sockets.size) finish()
    },
    cancel() {
      stop()
    },
  })
  return new Response(body, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
