import { useState } from 'react'
import { dateLabel, fmt, type Book } from './book'
import { listing, intradayQuote, validCode, type Quote } from './market'
import { marketData } from './marketData'
import type { Services } from './procurement'

const channels = {
  minute: 'EODHD · minuto',
  eulerTrade: 'Eulerpool · scambio',
  latest: 'Eulerpool · Latest',
  probeEod: 'EODHD · differito',
  probeEuler: 'Eulerpool · chiusura',
}
type Channel = keyof typeof channels

async function snapshot(code: string) {
  const response = await fetch('/api/subscriptions', {
    method: 'POST',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(16000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ latest: code }),
  })
  const data = await response.json()
  if (!response.ok) return data?.error || 'Quotazione non disponibile.'
  if (
    data?.code !== code ||
    data.source !== 'Eulerpool · Quotes Latest' ||
    data.currency !== (code.endsWith('.US') ? 'USD' : 'EUR') ||
    typeof data.currencyConfirmed !== 'boolean' ||
    !Number.isSafeInteger(data.checkedAt) ||
    data.checkedAt > Date.now() + 3000 ||
    !Number.isSafeInteger(data.timestamp) ||
    data.timestamp <= 0 ||
    data.timestamp > data.checkedAt ||
    !Number.isFinite(data.price) ||
    data.price <= 0 ||
    typeof data.delayed !== 'boolean'
  )
    return 'Risposta non verificabile.'
  const time = new Date(data.timestamp).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })
  const seconds = Math.floor((data.checkedAt - data.timestamp) / 1000)
  const age = `${Math.floor(seconds / 60)} min ${seconds % 60} s alla verifica`
  const delay = data.delayed || seconds >= 900 ? 'Differito o storico' : 'Latenza non certificata'
  const currency = data.currencyConfirmed
    ? `${data.currency} confermata da Eulerpool`
    : `${data.currency} da catalogo, valuta non confermata da Eulerpool`
  const price = data.price.toLocaleString('it-IT', { maximumSignificantDigits: 12 })
  return `${data.source} · ${data.ticker} · ${data.isin} · Prezzo indicativo: ${price} ${currency} · ${time} Roma · ${age} · ${delay} · Escluso da diretta e portafoglio`
}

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
      if (action === 'latest') {
        const latest = await snapshot(code)
        set((prev) => ({ ...prev, latest }))
        return
      }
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
        Quotazioni. Se il piano non include l’ultimo scambio, puoi richiedere Latest separatamente: è
        un’istantanea, anche differita di 15 minuti o più, mai usata in diretta.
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
