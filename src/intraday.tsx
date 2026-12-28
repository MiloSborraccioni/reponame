import { createContext, useContext, useEffect, useState } from 'react'
import { fmt } from './book'
import { intradayLimit, intradayQuote, priceSource, validCode, type Quote } from './market'
import { marketData, minutes } from './marketData'

export const IntradayContext = createContext<{ market: boolean; eulerpool: boolean; quotes: Quote[] }>({
  market: false,
  eulerpool: false,
  quotes: [],
})

export function Intraday({ code, isin }: { code: string; isin?: string | null }) {
  const { market, eulerpool, quotes } = useContext(IntradayContext)
  if (!validCode(code) || (!market && !eulerpool)) return null
  return (
    <PriceCheck
      key={`${code}:${isin}`}
      code={code}
      isin={isin}
      market={market}
      eulerpool={eulerpool}
      feed={quotes.find((q) => q.code === code && (!isin || !q.isin || q.isin === isin))}
    />
  )
}

function PriceCheck({
  code,
  isin,
  market,
  eulerpool,
  feed,
}: {
  code: string
  isin?: string | null
  market: boolean
  eulerpool: boolean
  feed?: Quote
}) {
  const [local, set] = useState<Quote>()
  const [busy, wait] = useState(false)
  const [notice, note] = useState('')
  useEffect(() => {
    if (!local) return
    let timer: ReturnType<typeof setTimeout>
    function recheck() {
      const now = Date.now()
      if (!local || !intradayQuote(local, now)) {
        set(undefined)
        note('Prezzo scaduto o seduta conclusa.')
        return
      }
      clearTimeout(timer)
      timer = setTimeout(recheck, Math.min(60000 - (now % 60000), local.timestamp + intradayLimit + 1 - now))
    }
    recheck()
    document.addEventListener('visibilitychange', recheck)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [local])
  const q = [local, feed]
    .filter((x): x is Quote => !!x && intradayQuote(x, Date.now()))
    .sort((a, b) => b.timestamp - a.timestamp)[0]
  async function check(useEuler: boolean) {
    wait(true)
    note('')
    try {
      const { quotes, issue } = useEuler
        ? { quotes: [await marketData<Quote>({ action: 'eulerTrade', code })], issue: '' }
        : await minutes([code])
      const price = quotes.find((x) => x.code === code && intradayQuote(x, Date.now()))
      if (price && useEuler && isin && price.isin !== isin) note('ISIN non confermato. Prezzo non applicato.')
      else if (price) set((prev) => (prev && prev.timestamp > price.timestamp ? prev : price))
      else note(issue || 'Nessuno scambio di seduta entro 15 minuti.')
    } catch (e) {
      note((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="intraday-check">
      {q && (
        <small className="green">
          {code} · {fmt(q.price, 3)} {code.endsWith('.US') ? 'USD' : 'EUR'} · {priceSource(q, Date.now())} ·{' '}
          {new Date(q.timestamp).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })} Roma
        </small>
      )}
      {(!q || q === local) && (
        <details>
          <summary>Prezzo intraday · {code}</summary>
          <small>Una richiesta per clic. Non cambia lo storico o la valutazione.</small>
          {market && (
            <button type="button" className="text-button" disabled={busy} onClick={() => check(false)}>
              EODHD · minuto
            </button>
          )}
          {eulerpool && (
            <button type="button" className="text-button" disabled={busy} onClick={() => check(true)}>
              Eulerpool · scambio
            </button>
          )}
        </details>
      )}
      {(busy || (notice && !feed)) && <small role="status">{busy ? 'Verifica…' : notice}</small>}
    </div>
  )
}
