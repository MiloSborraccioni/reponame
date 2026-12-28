import { useState } from 'react'
import { Activity, ChartNoAxesCombined } from 'lucide-react'
import { fmt, pct } from './book'
import { measuredFetch } from './meter'
import { History } from './radar'
import type { CapitalIqData } from './capitalIqData'
import {
  recentSixTrade,
  sixCurrency,
  sixVenues,
  type SixListing,
  type SixMic,
  type SixHistory,
  type SixSnapshot,
} from './sixData'

type Results = { snapshot: SixSnapshot; history: SixHistory; capitalIq: CapitalIqData }
type Query = ({ action: 'snapshot' | 'history' } & SixListing) | { action: 'capitalIq'; isin: string }
const rome = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  dateStyle: 'short',
  timeStyle: 'medium',
})

// The parent keys each panel by instrument, and SIX separately by venue.
function useResearch<Q extends Query>(query: Q) {
  const [data, show] = useState<Results[Q['action']]>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  async function load() {
    wait(true)
    warn('')
    show(undefined)
    try {
      const response = await measuredFetch(
        query.action === 'capitalIq' ? 'Capital IQ' : 'SIX',
        '/api/research',
        {
          method: 'POST',
          mode: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(query),
          signal: AbortSignal.timeout(22000),
        },
      )
      const value = await response.json()
      if (!response.ok) {
        warn(typeof value?.error === 'string' ? value.error : 'Accesso non disponibile.')
        return
      }
      if (
        value?.isin !== query.isin ||
        !Number.isFinite(value.retrieved) ||
        (query.action === 'capitalIq'
          ? value.currency !== 'EUR' || !Array.isArray(value.rows)
          : value.mic !== query.mic ||
            value.currency !== query.currency ||
            (query.action === 'history' ? !value.bars?.length : !value.quality))
      ) {
        warn('Risposta non coerente con il titolo richiesto.')
        return
      }
      show(value)
    } catch {
      warn('Nessuna risposta valida. Verifica la connessione e riprova.')
    } finally {
      wait(false)
    }
  }
  return { data, error, busy, load }
}

const quality: Record<string, string> = {
  REAL_TIME: 'Tempo reale',
  DELAYED: 'Differito',
  END_OF_DAY: 'Fine giornata',
  PREVIOUS_DAY: 'Giorno precedente',
  HISTORICAL: 'Storico',
  UNKNOWN: 'Non dichiarato',
}
function Snapshot({ data }: { data: SixSnapshot }) {
  const recent = recentSixTrade(data, data.retrieved)
  return (
    <div className="research-result">
      <small>
        Flusso: {quality[data.quality]} · rilevazione {rome.format(data.retrieved)} · ora di Roma
      </small>
      <div className="research-prices">
        {(
          [
            ['Ultimo scambio', data.last],
            ['Denaro', data.bid],
            ['Lettera', data.ask],
          ] as const
        ).map(([label, price]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{price ? price.value.toLocaleString('it-IT', { maximumFractionDigits: 8 }) : '—'}</strong>
            <small>{price ? rome.format(price.timestamp) : 'Non disponibile'}</small>
          </div>
        ))}
      </div>
      <small className={recent ? 'green' : 'amber'}>
        {data.partial && 'Dati parziali. '}
        {recent
          ? 'Scambio entro 15 minuti al momento della richiesta.'
          : 'Nessuno scambio verificato entro 15 minuti in seduta.'}{' '}
        Istantanea senza aggiornamento automatico.
      </small>
    </div>
  )
}

function SixPanel({ listing }: { listing: SixListing }) {
  const quote = useResearch({ action: 'snapshot', ...listing })
  const history = useResearch({ action: 'history', ...listing })
  const series = history.data
  return (
    <>
      <div className="instrument-actions">
        <button className="primary" disabled={quote.busy} onClick={quote.load}>
          {quote.busy ? 'Lettura…' : `Prezzi · ${listing.currency}`}
        </button>
        <button className="secondary" disabled={history.busy} onClick={history.load}>
          {history.busy ? 'Lettura storico…' : 'Storico · fino a 5 anni'}
        </button>
      </div>
      <small>
        Una richiesta SIX per pulsante · {listing.isin} · {listing.mic} · {listing.currency}
      </small>
      {quote.error && <small role="alert">Prezzi · {quote.error}</small>}
      {quote.data && <Snapshot data={quote.data} />}
      {history.error && <small role="alert">Storico · {history.error}</small>}
      {series && (
        <History
          key={series.retrieved}
          main={{
            code: `${series.mic} · ${series.currency}`,
            source: 'SIX',
            history: series.bars,
            basis: 'close',
            note: series.partial ? 'Serie parziale: verifica le date disponibili.' : undefined,
          }}
        />
      )}
    </>
  )
}

function Accounts({ isin }: { isin: string }) {
  const { data, error, busy, load } = useResearch({ action: 'capitalIq', isin })
  const current = data?.rows.find((r) => r.period === 'FY')?.revenue
  const prior = data?.rows.find((r) => r.period === 'FY-1')?.revenue
  const count = data?.rows.reduce(
    (sum, r) => sum + [r.revenue, r.ebitda, r.netIncome].filter((n) => n !== null).length,
    0,
  )
  return (
    <>
      <div className="instrument-actions">
        <button className="primary" disabled={busy} onClick={load}>
          {busy ? 'Lettura…' : 'Bilanci · 5 esercizi'}
        </button>
        <small>{isin} · 15 dati in una richiesta a S&amp;P</small>
      </div>
      {error && <small role="alert">{error}</small>}
      {data && (
        <div className="research-result">
          <small className={data.partial ? 'amber' : 'green'}>
            {count}/15 dati · {data.partial ? 'Copertura parziale' : 'Tutte le voci presenti'} ·{' '}
            {rome.format(data.retrieved)} Roma
          </small>
          {current != null && prior != null && prior > 0 && (
            <strong>Ricavi FY rispetto a FY-1 · {pct((current / prior - 1) * 100)}</strong>
          )}
          {data.rows.length ? (
            <>
              <small>{data.unit} · cambio storico</small>
              <div className="table-wrap">
                <table aria-label="Bilanci Capital IQ">
                  <thead>
                    <tr>
                      <th>Esercizio</th>
                      <th>Ricavi</th>
                      <th>EBITDA</th>
                      <th>Margine EBITDA</th>
                      <th>Utile netto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map(({ period, revenue, ebitda, netIncome }) => (
                      <tr key={period}>
                        <th scope="row">{period}</th>
                        <td>{revenue === null ? '—' : fmt(revenue)}</td>
                        <td>{ebitda === null ? '—' : fmt(ebitda)}</td>
                        <td>
                          {ebitda !== null && revenue !== null && revenue > 0
                            ? `${fmt((100 * ebitda) / revenue)}%`
                            : '—'}
                        </td>
                        <td>{netIncome === null ? '—' : fmt(netIncome)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <small>
                FY = ultimo esercizio completo richiesto. Trattino = dato assente o non calcolabile. Gli
                esercizi senza dati sono omessi.
              </small>
            </>
          ) : (
            <small>Nessun valore restituito per questo ISIN.</small>
          )}
        </div>
      )}
    </>
  )
}

type Props = { isin: string; initialMic: SixMic | ''; six: boolean; capitalIq: boolean }
export function ResearchDesk({ isin, initialMic, six, capitalIq }: Props) {
  const [mic, choose] = useState(initialMic)
  const status = (configured: boolean) =>
    !configured ? 'Da configurare' : !isin ? 'Serve ISIN' : 'Su richiesta'
  return (
    <section className="panel pad instrument-panel research-desk" aria-label="Ricerca professionale">
      <div className="panel-title">
        <h2>Prezzi e fondamentali</h2>
        <small>{isin || 'Inserisci un ISIN valido'}</small>
      </div>
      <details>
        <summary>
          <Activity size={17} /> SIX Web API <small>{status(six)}</small>
        </summary>
        <div className="research-result">
          <small>
            Ultimo scambio, denaro, lettera e storico del listino. Verifica il segmento prima di interrogare
            SIX.
          </small>
          {six && isin && (
            <>
              <label>
                Sede SIX
                <select value={mic} onChange={(e) => choose(e.target.value as SixMic | '')}>
                  <option value="">Seleziona il mercato</option>
                  {Object.entries(sixVenues).map(([id, label]) => (
                    <option key={id} value={id}>
                      {id} · {label}
                    </option>
                  ))}
                </select>
              </label>
              {mic && <SixPanel key={mic} listing={{ isin, mic, currency: sixCurrency(mic) }} />}
            </>
          )}
        </div>
      </details>
      <details>
        <summary>
          <ChartNoAxesCombined size={17} /> S&amp;P Capital IQ <small>{status(capitalIq)}</small>
        </summary>
        <div className="research-result">
          <small>
            Ricavi, EBITDA, margine e utile dell’emittente in EUR. La sede SIX non cambia il bilancio.
          </small>
          {capitalIq && isin && <Accounts isin={isin} />}
        </div>
      </details>
      <small>
        {(!six || !capitalIq) && 'Prove e credenziali in Mercati → Fonti. '}Solo consultazione: nessuna
        modifica al portafoglio e nessun invio all’AI.
      </small>
    </section>
  )
}
