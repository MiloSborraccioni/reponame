import { useState } from 'react'
import { dateLabel, fmt, type Book } from './book'
import { listing, intradayQuote, validCode, type Quote } from './market'
import { marketData } from './marketData'
import type { Services } from './procurement'

const channels = {
  minute: 'EODHD · minuto',
  eulerTrade: 'Eulerpool · scambio',
  probeEod: 'EODHD · differito',
  probeEuler: 'Eulerpool · chiusura',
}
type Channel = keyof typeof channels

function observation(code: string, q: Quote | null) {
  if (!q || q.code !== code)
    return 'Risposta senza prezzo identificabile. Verifica il ticker su questo listino o prova l’altra fonte.'
  const date = q.closeDate
    ? dateLabel(q.closeDate)
    : new Date(q.timestamp).toLocaleString('it-IT', { timeZone: 'Europe/Rome' }) + ' Roma'
  const age = q.closeDate
    ? 'Storico · '
    : q.session === 'extended-hours'
      ? 'Fuori seduta · '
      : intradayQuote(q, Date.now())
        ? 'Entro 15 min alla verifica · '
        : 'Oltre soglia o non valido · '
  return `${age}${fmt(q.price, 3)} ${code.endsWith('.US') ? 'USD' : 'EUR'} · ${date}${q.isin ? ' · ' + q.isin : ''}`
}

export function ProviderCheck({ book, services }: { book: Book; services: Services }) {
  const codes = book.demo ? [] : book.stocks.map((s) => listing(s)).filter(Boolean)
  const [code, choose] = useState(codes[0] || 'PRY.MI')
  const [result, set] = useState<Partial<Record<Channel, string>>>({})
  const [busy, wait] = useState<Channel>()
  async function check(action: Channel) {
    wait(action)
    try {
      if (action === 'minute') {
        const response = await fetch('/api/minutes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ codes: [code] }),
        })
        const data = await response.json()
        set((prev) => ({
          ...prev,
          minute:
            data.issue ||
            data.error ||
            (data.quotes?.length
              ? observation(code, data.quotes[0])
              : 'Nessun minuto recente. Verifica seduta e copertura Cboe.'),
        }))
        return
      }
      const quote = await marketData<Quote | null>({ action, code })
      set((prev) => ({ ...prev, [action]: observation(code, quote) }))
    } catch (e) {
      set((prev) => ({ ...prev, [action]: (e as Error).message }))
    } finally {
      wait(undefined)
    }
  }
  return (
    <section className="panel pad provider-check">
      <h2>Prova le fonti su un titolo</h2>
      <p>
        Ogni pulsante verifica direttamente una fonte, senza sostituzioni: solo il codice, fino a una
        richiesta a consumo. Il risultato non modifica il portafoglio. Per verificare la diretta usa
        Quotazioni.
      </p>
      <label>
        Ticker e listino
        <input
          disabled={!!busy}
          list="provider-codes"
          value={code}
          placeholder="PRY.MI"
          maxLength={22}
          onChange={(e) => {
            choose(e.target.value.toUpperCase().trim())
            set({})
          }}
        />
      </label>
      <datalist id="provider-codes">
        {[...new Set([...codes, 'PRY.MI', 'ASML.AS', 'AAPL.US'])].map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="print-grid">
        {(Object.keys(channels) as Channel[]).map((action) => {
          const enabled = action === 'probeEod' || action === 'minute' ? services.market : services.eulerpool
          return (
            <div key={action}>
              <button
                disabled={!!busy || !validCode(code) || !enabled}
                className="secondary"
                onClick={() => check(action)}
              >
                {channels[action]}
              </button>
              <small role="status">
                {!enabled
                  ? 'Non configurato'
                  : busy === action
                    ? 'Interrogazione…'
                    : (result[action] ?? 'Non verificato')}
              </small>
            </div>
          )
        })}
      </div>
      <small>
        Il prezzo differito e la chiusura rettificata per frazionamenti possono riferirsi a momenti diversi.
        La prova non certifica l’accesso ai bilanci.
      </small>
    </section>
  )
}
