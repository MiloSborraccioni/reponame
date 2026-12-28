import { regionOf, wireSymbol, type Region } from '../src/liveData.ts'
import { intradayLimit, intradayQuote, type Quote } from '../src/market.ts'

// /history returns closed one-minute bars from the same venue as the trade
// stream. Use the start of the minute, never the time the response arrived.
const zoneClock = (timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
const clocks = { us: zoneClock('America/New_York'), eu: zoneClock('Europe/Rome') }

export function regularTime(code: string, t: number) {
  const region = regionOf(code)
  const text = clocks[region].format(t)
  if (/Sat|Sun/.test(text)) return false
  const hm = text.slice(-5)
  return region === 'us' ? hm >= '09:30' && hm < '16:00' : hm >= '09:00' && hm < '17:30'
}

export function minuteQuote(data: unknown, code: string, now: number): Quote | undefined {
  if (!Array.isArray(data)) return
  const symbol = wireSymbol(code)
  let best: Quote | undefined
  for (const bar of data) {
    if (
      bar?.s !== symbol ||
      bar.i !== '1m' ||
      !Number.isSafeInteger(bar.t) ||
      bar.t % 60000 !== 0 ||
      bar.t + 60000 > now ||
      now - bar.t > intradayLimit ||
      bar.t <= (best?.timestamp ?? 0) ||
      !Number.isFinite(bar.v) ||
      bar.v <= 0 ||
      !regularTime(code, bar.t)
    )
      continue
    const q: Quote = {
      code,
      price: bar.c,
      timestamp: bar.t,
      source: 'Cboe 1m',
      previous: null,
      session: 'open',
    }
    if (intradayQuote(q, now)) best = q
  }
  return best
}

export async function minuteBatch(codes: string[], token: string, signal: AbortSignal) {
  const quotes: Quote[] = []
  const pending = codes.filter((code) => regularTime(code, Date.now()))
  const denied = new Set<Region>()
  let paused = false
  let issue = ''
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(14_000)])
  async function worker() {
    while (pending.length && !deadline.aborted) {
      const code = pending.shift()!
      if (denied.has(regionOf(code))) continue
      const url = new URL('https://ws.eodhistoricaldata.com/history')
      url.search = new URLSearchParams({
        market: regionOf(code),
        symbol: wireSymbol(code),
        api_token: token,
      }).toString()
      try {
        const res = await fetch(url, { redirect: 'error', cache: 'no-store', signal: deadline })
        if (!res.ok) {
          await res.body?.cancel()
          if (res.status === 403) {
            denied.add(regionOf(code))
          } else if ([401, 402, 429].includes(res.status)) {
            pending.length = 0
            paused = true
            issue =
              res.status === 429
                ? 'Limite del servizio raggiunto.'
                : 'Accesso alle barre al minuto negato. Verifica il piano e la chiave.'
          } else issue ||= 'Copertura al minuto incompleta.'
          continue
        }
        const quote = minuteQuote(await res.json(), code, Date.now())
        if (quote) quotes.push(quote)
      } catch {
        issue ||= 'Servizio al minuto non raggiungibile.'
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(pending.length, 4) }, worker))
  const blocked = paused ? codes : codes.filter((code) => denied.has(regionOf(code)))
  if (!paused && denied.size)
    issue = `Accesso al minuto negato: ${[...denied].map((r) => (r === 'us' ? 'USA' : 'Europa')).join(', ')}.`
  return { quotes, issue, blocked }
}
