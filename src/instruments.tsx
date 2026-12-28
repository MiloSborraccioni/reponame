import { useEffect, useState } from 'react'
import { Landmark, ListFilter, Search, Globe2 } from 'lucide-react'
import { SaveListing } from './finder'
import { directoryCode } from './listingSearch'
import { listing } from './market'
import { AnalystNote } from './analystNote'
import type { Equity } from '../server/directory'
import type { issuers, listings, quote } from '../server/instruments'
import type { estimates } from '../server/estimates'
import type { liquidity } from '../server/liquidity'
import { analyze, dateLabel, fmt, stockKey, type Book, type Position } from './book'
import { Consensus } from './consensus'
import { Liquidity } from './liquidity'
import { Lseg } from './lseg'
import { ResearchDesk } from './researchDesk'
import { suggestedMic } from './sixData'
import type { Services } from './procurement'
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
      {result.mid && (
        <AnalystNote
          context={`${listing.symbol} · ${listing.market} · primo livello`}
          title={
            result.basisPoints === 0
              ? 'Denaro e lettera coincidono nella rilevazione.'
              : `Comprare alla lettera e rivendere al denaro costerebbe ${fmt(result.basisPoints)} punti base sul prezzo medio.`
          }
          positives={[]}
          risks={[
            'Il primo livello non indica quante azioni siano eseguibili a quel prezzo. Commissioni e impatto dell’ordine sono esclusi.',
          ]}
          watch="Confronta lo spread con altre rilevazioni sulla stessa sede prima di giudicare il costo di esecuzione."
        />
      )}
    </section>
  )
}

function Research({ listing, position }: { listing: Listing; position?: Position }) {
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
  const listing = venues.data?.find(
    (item) => item.id === selection && (!position || item.currency === position.currency),
  )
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
          <small>{enabled ? 'GLEIF · FactSet' : 'GLEIF'}</small>
        </div>
        <small>Invia solo l’identificativo alla fonte scelta.</small>
        <div className="instrument-actions">
          <button className="secondary" disabled={!online || !valid || registry.busy} onClick={registry.load}>
            {registry.busy ? 'Verifica…' : 'Verifica emittente · GLEIF'}
          </button>
          {enabled && (
            <button
              className="primary"
              disabled={!valid || venues.busy}
              onClick={() => {
                select('')
                void venues.load()
              }}
            >
              {venues.busy ? 'Ricerca…' : 'Cerca listini · FactSet'}
            </button>
          )}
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
          (venues.data.length ? (
            <>
              <label>
                Verifica titolo, sede e valuta{' '}
                {position && `rispetto a ${position.id} · ${position.currency}`}
                <select value={selection} onChange={(e) => select(e.target.value)}>
                  <option value="">Scegli il listino autorizzato</option>
                  {venues.data.map((item) => (
                    <option
                      key={item.id}
                      value={item.id}
                      disabled={!!position && item.currency !== position.currency}
                    >
                      {item.symbol} · {item.market} · {item.currency} · {item.id}
                    </option>
                  ))}
                </select>
              </label>
              {position && !venues.data.some((item) => item.currency === position.currency) && (
                <small className="amber">Nessun listino nella valuta della posizione.</small>
              )}
            </>
          ) : (
            <small>Nessun listino attivo e autorizzato in unità EUR o USD.</small>
          ))}
      </section>
      {listing && <Research key={listing.id} listing={listing} position={position} />}
    </>
  )
}

export type ExploreProps = {
  focus?: { item: Equity; link?: string }
  search: (position?: Position) => void
  clear: () => void
}
export function Instruments({
  book,
  enabled,
  lseg,
  commit,
  focus,
  search,
  clear,
  analyzeListing,
  sources,
  returnLabel = 'Torna ai tuoi titoli',
}: ExploreProps & {
  returnLabel?: string
  sources?: Pick<Services, 'market' | 'eulerpool' | 'six' | 'capitalIq'>
  analyzeListing?: (code: string, target: 'Radar' | 'Bilanci') => void
  book: Book
  enabled: boolean
  lseg: boolean
  commit: (b: Book) => void
}) {
  const rows = book.demo ? [] : analyze(book).rows
  const [selected, select] = useState(focus?.link ?? rows[0]?.id)
  const position = focus
    ? rows.find((r) => r.id === focus.link)
    : (rows.find((r) => r.id === selected) ?? rows[0])
  const [input, setInput] = useState('')
  const item = focus?.item
  const code = item ? directoryCode(item) : position ? listing(position) : ''
  const isin = item ? item.isin || input : position?.isin || input
  const valid = validIsin(isin)
  const associated = position?.isin === isin && valid
  const mismatch = !!(position && item && item.currency && position.currency !== item.currency)
  return (
    <>
      <button className="explore-search" onClick={() => search()}>
        <Search size={18} />
        Cerca società, ticker o ISIN
        <Globe2 size={18} />
      </button>
      <section className="panel pad instrument-panel">
        {item ? (
          <>
            <div className="panel-title">
              <span className="code">{item.symbol}</span>
              {item.mic && <SaveListing item={item} />}
            </div>
            <h2>{item.name}</h2>
            {item.market && (
              <div className="identity-grid">
                <span>
                  Listino
                  <b>
                    {item.mic === 'XMIL' ? 'Euronext Milano' : item.market} · {item.mic}
                  </b>
                </span>
                <span>
                  Valuta<b>{item.currency || '—'}</b>
                </span>
                <span>
                  Settore<b>{item.sector || '—'}</b>
                </span>
                <span>
                  Paese società<b>{item.country || '—'}</b>
                </span>
              </div>
            )}
            <small>
              {item.market === 'Euronext GEM' ? 'Borsa Italiana' : 'FinanceDatabase'} · verifica classe e
              sede. Non è un prezzo in tempo reale.
            </small>
            {position && (
              <small>
                Confronta con {position.name} · {position.id} · {position.currency}
              </small>
            )}
            {mismatch && (
              <small className="amber">Valuta diversa dalla posizione: collegamento non disponibile.</small>
            )}
            <button className="text-button" onClick={clear}>
              {returnLabel}
            </button>
          </>
        ) : (
          <>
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
              <small>Cerca anche fuori dal portafoglio. Puoi salvare i listini con «Segui».</small>
            )}
            {position && (
              <button className="secondary" onClick={() => search(position)}>
                Trova {position.symbol} per nome
              </button>
            )}
          </>
        )}
        {analyzeListing && sources && code && (
          <div className="instrument-actions">
            <button className="primary" onClick={() => analyzeListing(code, 'Bilanci')}>
              Bilancio · {code}
            </button>
            {sources.market && (
              <button className="secondary" onClick={() => analyzeListing(code, 'Radar')}>
                Radar · {code}
              </button>
            )}
            <small>
              Bilancio · {sources.market && '1 richiesta EODHD. '}
              {sources.eulerpool &&
                (sources.market
                  ? 'Se necessario, fino a 4 richieste aggiuntive a Eulerpool. '
                  : 'Fino a 4 richieste a Eulerpool. ')}
              La presenza in catalogo non garantisce la copertura.
            </small>
          </div>
        )}
        <div className="instrument-actions">
          {item && item.isin ? (
            <small>ISIN · {isin}</small>
          ) : (
            <label>
              {item ? 'ISIN non disponibile nel catalogo · facoltativo' : 'ISIN · facoltativo'}
              <input
                placeholder="Es. IT0003128367"
                maxLength={12}
                value={isin}
                readOnly={!item && !!position?.isin}
                onChange={(e) => setInput(e.target.value.trim().toUpperCase())}
              />
            </label>
          )}
          {position && (
            <button
              className="secondary"
              disabled={!valid || mismatch || (!!position.isin && !associated)}
              onClick={() => {
                const next = position.isin ? undefined : isin
                commit({
                  ...book,
                  stocks: book.stocks.map((s) => (stockKey(s) === position.id ? { ...s, isin: next } : s)),
                })
                setInput('')
              }}
            >
              {associated
                ? 'Scollega ISIN'
                : position.isin
                  ? 'ISIN diverso già collegato'
                  : item
                    ? `Conferma ISIN per ${position.id}`
                    : 'Salva ISIN sul dispositivo'}
            </button>
          )}
        </div>
        {isin && !valid && (
          <small className="amber">Verifica le 12 cifre e lettere, inclusa la cifra di controllo.</small>
        )}
      </section>
      {sources && (
        <ResearchDesk
          key={`${position?.id}:${code}:${isin}:${sources.six}:${sources.capitalIq}`}
          isin={valid ? isin : ''}
          initialMic={suggestedMic(code, item ? item.mic || '' : (position?.exchange ?? ''), item?.market)}
          six={sources.six}
          capitalIq={sources.capitalIq}
        />
      )}
      {valid && (
        <Lookup
          key={`${position?.id}:${isin}:${associated}`}
          isin={isin}
          enabled={enabled}
          position={associated ? position : undefined}
        />
      )}
      {valid && lseg && <Lseg isin={isin} enabled={lseg} />}
      <details className="regulator">
        <summary>Posizioni nette corte · CONSOB</summary>
        <Consob isin={isin} />
      </details>
      {(!lseg || !enabled) && <small>Per i moduli professionali consulta Mercati → Fonti.</small>}
    </>
  )
}
