import { useEffect, useRef, useState } from 'react'
import type { Equity } from '../server/directory'
import { localMatches } from './listingSearch'
import { marketData, MarketError } from './marketData'
import type { Candidate, Report } from './market'
import type { MilanBoard } from './milan'
import './eulerTrial.css'

export type Trial = {
  rows: Candidate[]
  errors: Record<string, string>
  checks: Record<string, Report | string>
}
export const emptyTrial: Trial = { rows: [], errors: {}, checks: {} }

type Props = {
  configured: boolean
  busy: boolean
  checking: (busy: boolean) => void
  trial: Trial
  update: React.Dispatch<React.SetStateAction<Trial>>
  query: string
  search: (q: string) => void
}

export function EulerTrial({ configured, busy, checking, trial, update, query, search }: Props) {
  const [catalog, setCatalog] = useState<Equity[]>()
  const [retry, refresh] = useState(0)
  const [failed, fail] = useState(false)
  const [progress, setProgress] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!configured) return
    const request = new AbortController()
    fail(false)
    // Catalog only. Never call a data provider on tab open or keystroke.
    marketData<MilanBoard>({ action: 'milan', prices: false }, request.signal)
      .then(({ items }) => {
        if (!items?.length) throw Error()
        if (!request.signal.aborted) setCatalog(items)
      })
      .catch(() => {
        if (!request.signal.aborted) fail(true)
      })
    return () => {
      request.abort()
      controller.current?.abort()
    }
  }, [configured, retry])

  async function scan(items: Equity[]) {
    if (!items.length || controller.current || busy) return
    const queue = new AbortController()
    controller.current = queue
    checking(true)
    try {
      for (const [i, item] of items.entries()) {
        if (queue.signal.aborted) break
        const code = item.symbol
        setProgress(`${i + 1} di ${items.length} · ${code}`)
        try {
          const candidate = await marketData<Candidate>({ action: 'eulerScreen', code }, queue.signal)
          if (queue.signal.aborted) break
          if (candidate?.code !== code) throw Error('Risposta non riconducibile al titolo.')
          update((old) => {
            const errors = { ...old.errors }
            delete errors[code]
            return { ...old, errors, rows: [...old.rows, candidate] }
          })
        } catch (e) {
          if (queue.signal.aborted) break
          update((old) => ({ ...old, errors: { ...old.errors, [code]: (e as Error).message } }))
          // A local coverage gap is not a reason to discard the other listings.
          if (!(e instanceof MarketError && e.status === 422)) break
        }
      }
    } finally {
      setProgress('')
      controller.current = null
      checking(false)
    }
  }

  if (!configured)
    return (
      <div className="euler-trial">
        <strong>Collega Eulerpool per la prova su Milano</strong>
        <p>
          Salva la chiave di prova come EULERPOOL_API_TOKEN oppure EULERPOOL_API_KEY. Basta una sola chiave.
          Al ritorno riapri Meridian se la connessione non si aggiorna.
        </p>
        <div className="euler-actions">
          <a href="https://eulerpool.com/developers/quickstart" target="_blank" rel="noreferrer">
            Ottieni chiave
          </a>
          <a href="https://cursor.com/dashboard/apps/security/secrets" target="_blank" rel="noreferrer">
            App Secrets
          </a>
        </div>
      </div>
    )
  if (failed)
    return (
      <button className="secondary" onClick={() => refresh(retry + 1)}>
        Listino non disponibile · Riprova
      </button>
    )
  if (!catalog) return <p role="status">Caricamento del catalogo di Milano…</p>

  const found = localMatches(catalog, query)
  const scanned = new Set([...trial.rows.map((r) => r.code), ...Object.keys(trial.errors)])
  const next = found.filter((item) => !scanned.has(item.symbol)).slice(0, 6)
  return (
    <div className="euler-trial">
      <strong>Prova dal listino · {catalog.length} titoli</strong>
      <p>
        Prezzi e fondamentali da{' '}
        <a href="https://eulerpool.com" target="_blank" rel="noreferrer">
          Eulerpool
        </a>
        , senza passare da EODHD. Cerca un titolo o un settore. Per confrontare i multipli sopra 16× servono
        almeno altri cinque titoli validi dello stesso settore e della stessa data.
      </p>
      <label>
        Nome, ticker, ISIN o settore
        <input
          type="search"
          value={query}
          maxLength={200}
          disabled={busy}
          placeholder="Es. Prysmian, ENEL.MI o Industria"
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="euler-actions">
        {['PRY.MI', 'Industria', 'Energia', 'Tecnologia', ''].map((q) => (
          <button
            key={q}
            className="secondary"
            aria-pressed={query === q}
            disabled={busy}
            onClick={() => search(q)}
          >
            {q || 'Tutti'}
          </button>
        ))}
      </div>
      {progress ? (
        <div className="euler-actions">
          <span role="status">{progress}</span>
          <button className="secondary" onClick={() => controller.current?.abort()}>
            Interrompi
          </button>
        </div>
      ) : next.length ? (
        <>
          <small>
            {found.length} corrispondenze · Prossimi: {next.map((i) => i.symbol).join(' · ')}
          </small>
          <div className="euler-actions">
            <button className="primary" disabled={busy} onClick={() => void scan(next)}>
              {next.length === 1 ? `Analizza ${next[0].symbol}` : `Analizza ${next.length} titoli`}
            </button>
            <small>Fino a {2 * next.length} richieste · solo ticker e ISIN</small>
          </div>
        </>
      ) : (
        <small>
          {found.length ? 'Hai già esaminato questi titoli.' : 'Nessun titolo corrispondente a Milano.'}
        </small>
      )}
      {scanned.size > 0 && (
        <div className="euler-actions">
          <small>
            Campione cumulativo · {trial.rows.length} con dati · {Object.keys(trial.errors).length} non
            disponibili. La ricerca cambia solo i prossimi titoli.
          </small>
          <button className="text-button" disabled={busy} onClick={() => update(emptyTrial)}>
            Azzera prova
          </button>
        </div>
      )}
      {Object.keys(trial.errors).length > 0 && (
        <ul aria-label="Dati Eulerpool non disponibili">
          {Object.entries(trial.errors).map(([code, error]) => (
            <li key={code}>
              <span>
                {code} · {error}
              </span>
              <button
                className="text-button"
                disabled={busy}
                onClick={() => void scan(catalog.filter((i) => i.symbol === code))}
              >
                Riprova
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
