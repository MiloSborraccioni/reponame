import { useEffect, useState } from 'react'
import { Landmark, ListFilter } from 'lucide-react'
import type { issuers, listings, quote } from '../server/instruments'
import type { estimates } from '../server/estimates'
import type { liquidity } from '../server/liquidity'
import { analyze, dateLabel, fmt, stockKey, type Book, type Position } from './book'
import { Consensus } from './consensus'
import { Liquidity } from './liquidity'
import { Lseg } from './lseg'
import { Consob } from './consob'
import { validIsin } from './isin'
import { checkBook, type Listing, type Snapshot } from './topBook'
import './instruments.css'

type Queries = {
  issuers: typeof issuers
  listings: typeof listings
  quote: typeof quote
  estimates: typeof estimates
  liquidity: typeof liquidity
}

// Each result belongs to a component keyed by the selected instrument and listing.
function useQuery<A extends keyof Queries>(action: A, id: string) {
  const [data, setData] = useState<Awaited<ReturnType<Queries[A]>>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function load() {
    setData(undefined)
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/instruments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ action, id }),
        signal: AbortSignal.timeout(16000),
      })
      const result = await response.json()
      if (response.ok) setData(result)
      else setError(result.error || 'Dati non disponibili.')
    } catch {
      setError('Servizio non raggiungibile. Riapri Meridian online e riprova.')
    } finally {
      setBusy(false)
    }
  }
  return { data, busy, load, error }
}

const clock = (timestamp: number) =>
  new Date(timestamp).toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
function TopBook({ q, listing }: { q: Snapshot; listing: Listing }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const result = checkBook(q, listing, now)
  if (result.mismatch)
    return (
      <p className="amber" role="alert">
        {result.reason}
      </p>
    )
  const quality = { RLT: 'Tempo reale', DLY: 'Differito', EOD: 'Fine giornata', unknown: 'Qualità n.d.' }
  return (
    <section className="panel pad instrument-panel">
      <div className="panel-title">
        <h2>Primo livello · {listing.currency}</h2>
        <small>
          FactSet · {listing.symbol} · rilevato il {clock(q.retrieved)} (Roma)
        </small>
      </div>
      <div className="market-stats">
        {(['last', 'bid', 'ask'] as const).map((key, i) => {
          const point = q[key]
          return (
            <div key={key}>
              <small>{['Ultimo', 'Denaro', 'Lettera'][i]}</small>
              <strong>{point ? fmt(point.price, 4) : '—'}</strong>
              {point && (
                <>
                  <small>{quality[key === 'last' ? q.tradeQuality : q.bookQuality]}</small>
                  <small>{clock(point.timestamp)}</small>
                </>
              )}
            </div>
          )
        })}
        <div>
          <small>Spread</small>
          <strong>{result.mid ? `${fmt(result.basisPoints)} pb` : '—'}</strong>
          {result.mid && <small>Medio {fmt(result.mid, 4)}</small>}
        </div>
      </div>
      {result.reason && <small className="amber">Spread non calcolato. {result.reason}</small>}
      <small>
        Fotografia, non streaming. Orari di Roma. La qualità indica il flusso autorizzato, non l’età dello
        scambio. Prezzi esclusi dal valore di portafoglio.
      </small>
    </section>
  )
}

function Research({ listing, position }: { listing: Listing; position: Position }) {
  const price = useQuery('quote', listing.id)
  const consensus = useQuery('estimates', listing.region ?? '')
  const history = useQuery('liquidity', listing.region ?? '')
  return (
    <>
      <section className="panel pad instrument-panel">
        <h2>
          {listing.symbol} · {listing.market}
        </h2>
        <small>
          Listino {listing.id} · {listing.currency} · Serie regionale {listing.region ?? 'non disponibile'}
        </small>
        <div className="instrument-actions">
          {[price, consensus, history].map((query, i) => {
            const label = ['Primo livello', 'Consenso', 'Liquidità'][i]
            return (
              <div key={label}>
                <button
                  className="secondary"
                  disabled={query.busy || (i !== 0 && !listing.region)}
                  onClick={query.load}
                >
                  {query.busy ? 'Richiesta…' : `${query.data ? 'Aggiorna ' : ''}${label}`}
                </button>
                {query.error && (
                  <small role="alert" className="amber">
                    {label}: {query.error}
                  </small>
                )}
              </div>
            )
          })}
        </div>
        <small>
          Ogni pulsante interroga un solo servizio FactSet a consumo. Consenso e liquidità richiedono l’ID
          regionale.
        </small>
      </section>
      {price.data && <TopBook q={price.data} listing={listing} />}
      {consensus.data && <Consensus data={consensus.data} />}
      {history.data && <Liquidity data={history.data} position={position} />}
    </>
  )
}

function Lookup({ isin, enabled, position }: { isin: string; enabled: boolean; position?: Position }) {
  const registry = useQuery('issuers', isin)
  const venues = useQuery('listings', isin)
  const [selection, select] = useState('')
  const listing = venues.data?.find((item) => item.id === selection && item.currency === position?.currency)
  const online = location.protocol !== 'file:'
  const valid = validIsin(isin)
  return (
    <>
      <section className="instrument-panel panel pad">
        <div className="panel-title">
          <h2>
            <Landmark size={18} />
            Identità e listino
          </h2>
          <small>{enabled ? 'FactSet configurato · diritti per servizio' : 'FactSet non configurato'}</small>
        </div>
        <small>
          Invio su richiesta del solo ISIN al servizio scelto. Per i dati successivi vengono inviati solo gli
          identificativi FactSet. Quantità e costi restano sul dispositivo.
        </small>
        <div className="instrument-actions">
          <button className="secondary" disabled={!online || !valid || registry.busy} onClick={registry.load}>
            {registry.busy ? 'Verifica…' : 'Verifica emittente · GLEIF'}
          </button>
          <button
            className="primary"
            disabled={!enabled || !valid || venues.busy || !position}
            onClick={() => {
              select('')
              void venues.load()
            }}
          >
            {venues.busy ? 'Ricerca…' : 'Cerca listini · FactSet'}
          </button>
        </div>
        {!online && <small>Apri la versione web privata per interrogare le fonti.</small>}
        {registry.error && (
          <small role="alert" className="amber">
            {registry.error}
          </small>
        )}
        {registry.data?.map((r) => (
          <div className="issuer" key={r.lei}>
            <strong>
              {r.name} · {r.jurisdiction}
            </strong>
            <small>
              GLEIF · LEI {r.lei} · {r.registration} · Entità {r.status}
            </small>
            <small>
              Aggiornamento {dateLabel(r.updated)} · Il LEI identifica la società, non il listino.
            </small>
          </div>
        ))}
        {registry.data?.length === 0 && (
          <small>Nessuna corrispondenza ISIN–LEI disponibile in GLEIF. La copertura non è universale.</small>
        )}
        {venues.error && (
          <small role="alert" className="amber">
            {venues.error}
          </small>
        )}
        {venues.data &&
          position &&
          (venues.data.length ? (
            <>
              <label>
                Verifica titolo, sede e valuta rispetto a {position.id} · {position.currency}
                <select value={selection} onChange={(e) => select(e.target.value)}>
                  <option value="">Scegli il listino autorizzato</option>
                  {venues.data.map((item) => (
                    <option key={item.id} value={item.id} disabled={item.currency !== position.currency}>
                      {item.symbol} · {item.market} · {item.currency} · {item.id}
                    </option>
                  ))}
                </select>
              </label>
              {!venues.data.some((item) => item.currency === position.currency) && (
                <small className="amber">Nessun listino nella valuta della posizione.</small>
              )}
            </>
          ) : (
            <small>Nessun listino attivo e autorizzato in unità EUR o USD.</small>
          ))}
        {!enabled && (
          <details>
            <summary>Alternativa FactSet · quotazioni, consenso e liquidità</summary>
            <p>
              Richiedi FactSet Real-Time Quotes con diritti sulle borse interessate, Estimates e Prices.
              Configura le credenziali nei segreti dell’app privata. Il registro GLEIF è indipendente.
            </p>
          </details>
        )}
      </section>
      {listing && position && <Research key={listing.id} listing={listing} position={position} />}
    </>
  )
}

export function Instruments({
  book,
  enabled,
  lseg,
  commit,
}: {
  book: Book
  enabled: boolean
  lseg: boolean
  commit: (b: Book) => void
}) {
  const rows = book.demo ? [] : analyze(book).rows
  const [selected, select] = useState(rows[0]?.id)
  const position = rows.find((r) => r.id === selected) ?? rows[0]
  const [input, setInput] = useState('')
  const isin = position?.isin || input
  const valid = validIsin(isin)
  return (
    <>
      <section className="panel pad instrument-panel">
        <div className="panel-title">
          <h2>
            <ListFilter size={18} />
            Analisi per titolo
          </h2>
          {rows.length > 0 && (
            <small>
              {rows.filter((r) => r.isin).length} di {rows.length} posizioni con ISIN
            </small>
          )}
        </div>
        {position ? (
          <label>
            Posizione
            <select
              value={position.id}
              onChange={(e) => {
                select(e.target.value)
                setInput('')
              }}
            >
              {rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} · {row.id} · {row.currency}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <small>
            Verifica un ISIN reale nel registro pubblico. Per l’analisi FactSet importa le posizioni da Dati:
            i titoli dimostrativi sono fittizi.
          </small>
        )}
        <div className="instrument-actions">
          <label>
            ISIN dello strumento
            <input
              placeholder="Es. IT0003128367"
              maxLength={12}
              value={isin}
              readOnly={!!position?.isin}
              onChange={(e) => setInput(e.target.value.trim().toUpperCase())}
            />
          </label>
          {position && (
            <button
              className="secondary"
              disabled={!valid && !position.isin}
              onClick={() => {
                const next = position.isin ? undefined : isin
                commit({
                  ...book,
                  stocks: book.stocks.map((s) => (stockKey(s) === position.id ? { ...s, isin: next } : s)),
                })
                setInput('')
              }}
            >
              {position.isin ? 'Scollega ISIN' : 'Salva ISIN sul dispositivo'}
            </button>
          )}
        </div>
        {isin && !valid && (
          <small className="amber">Verifica le 12 cifre e lettere, inclusa la cifra di controllo.</small>
        )}
        {position && !position.isin && (
          <small>
            Usa l’ISIN del dossier titoli. Il controllo formale non verifica che il titolo sia quello
            detenuto.
          </small>
        )}
      </section>
      <Lookup key={`${position?.id}:${isin}`} isin={isin} enabled={enabled} position={position} />
      <Lseg isin={isin} enabled={lseg} />
      <Consob isin={isin} />
    </>
  )
}
