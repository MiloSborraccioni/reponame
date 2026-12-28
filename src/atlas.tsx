import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Globe2,
  Minus,
  Pause,
  Play,
  Plus,
  Search,
} from 'lucide-react'
import type { Equity, searchDirectory } from '../server/directory'
import { areas, byMic, inArea, listingPlace, places } from './geography'
import { analyze, fmt, type Book } from './book'
import { planet } from './planet'
import './atlas.css'

type Directory = ReturnType<typeof searchDirectory>
const regions = [...new Set(places.map((p) => p.region))].filter((region) => !areas.some((a) => a === region))
const countries = [...places].sort((a, b) => a.name.localeCompare(b.name, 'it'))
const format = (n: number) => n.toLocaleString('it-IT')

function Board({
  scope,
  unavailable,
  inspect,
  back,
}: {
  scope: string
  unavailable: string
  inspect: (s: Equity) => void
  back: () => void
}) {
  const [filter, search] = useState('')
  const [mic, venue] = useState('')
  const [offset, page] = useState(0)
  const [data, setData] = useState<Directory>()
  const [error, warn] = useState('')
  const [retry, again] = useState(0)
  const [busy, wait] = useState(true)
  const rows = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (unavailable) return
    const controller = new AbortController()
    wait(true)
    warn('')
    const timer = setTimeout(
      async () => {
        try {
          const response = await fetch('/api/directory', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ q: filter.trim(), scope, mic: mic || undefined, offset }),
            cache: 'no-store',
            signal: controller.signal,
          })
          const result = await response.json()
          if (!response.ok || !Array.isArray(result.exchanges))
            throw Error(result.error || 'Catalogo non disponibile.')
          if (!controller.signal.aborted) {
            setData(result)
            rows.current?.scrollTo(0, 0)
          }
        } catch (e) {
          if (!controller.signal.aborted)
            warn(
              e instanceof TypeError || e instanceof SyntaxError
                ? 'Catalogo non raggiungibile. Verifica la connessione.'
                : (e as Error).message,
            )
        } finally {
          clearTimeout(timeout)
          if (!controller.signal.aborted) wait(false)
        }
      },
      filter ? 180 : 0,
    )
    const timeout = setTimeout(() => {
      controller.abort()
      warn('Tempo di attesa scaduto.')
      wait(false)
    }, 15000)
    return () => {
      controller.abort()
      clearTimeout(timer)
      clearTimeout(timeout)
    }
  }, [filter, mic, scope, offset, retry, unavailable])
  const place = places.find((p) => p.id === scope)
  const label = unavailable || place?.name || scope
  const venues = data?.exchanges ?? []
  return (
    <section className="atlas-board" aria-label="Listino">
      <div className="board-heading">
        <div>
          <small>
            {unavailable
              ? 'Fuori catalogo'
              : place
                ? place.region
                : `${inArea(scope).length} mercati nazionali`}
          </small>
          <h2>{label}</h2>
        </div>
        <button onClick={back}>
          <Globe2 size={16} /> Globo
        </button>
      </div>
      {unavailable ? (
        <p>Nessun listino censito per quest’area. Scegli una piazza illuminata o un altro Paese.</p>
      ) : (
        <>
          <div className="board-controls">
            <select
              aria-label="Listino di negoziazione"
              value={mic}
              onChange={(e) => {
                venue(e.target.value)
                page(0)
              }}
            >
              <option value="">Tutte le sedi {venues.length ? `(${venues.length})` : ''}</option>
              {venues.map((v) => (
                <option key={v.code} value={v.code}>
                  {v.name} · {v.code}
                </option>
              ))}
            </select>
            <label>
              <Search size={15} />
              <input
                type="search"
                maxLength={200}
                aria-label="Filtra il listino"
                placeholder="Nome, ticker o ISIN"
                value={filter}
                onChange={(e) => {
                  search(e.target.value)
                  page(0)
                }}
              />
            </label>
          </div>
          <div className="board-meta">
            <b aria-live="polite">
              {busy ? 'Ricerca…' : error ? '—' : `${format(data?.total ?? 0)} titoli in elenco`}
            </b>
            <small>Anagrafica · senza prezzi</small>
          </div>
          {error ? (
            <p role="alert">
              {error}{' '}
              <button className="text-button" onClick={() => again(retry + 1)}>
                Riprova
              </button>
            </p>
          ) : (
            <div className="board-rows" ref={rows} aria-busy={busy}>
              {!busy &&
                data?.items.map((item) => (
                  <button className="match" key={`${item.mic}:${item.symbol}`} onClick={() => inspect(item)}>
                    <span className="code">{item.symbol}</span>
                    <span>
                      <b>{item.name}</b>
                      <small>
                        {byMic.get(item.mic)?.name} · {item.mic} · {item.currency || '—'}
                      </small>
                    </span>
                    <ArrowUpRight size={16} />
                  </button>
                ))}
              {!busy && !data?.total && <p>Nessun risultato in questo listino. Cambia sede o ricerca.</p>}
            </div>
          )}
          {data && data.total > 24 && (
            <div className="board-pages">
              <button
                disabled={busy || offset === 0}
                aria-label="Pagina precedente"
                onClick={() => page(offset - 24)}
              >
                <ChevronLeft size={18} />
              </button>
              <small>
                {offset + 1}–{Math.min(data.total, offset + 24)} di {format(data.total)}
              </small>
              <button
                disabled={busy || offset + 24 >= data.total}
                aria-label="Pagina successiva"
                onClick={() => page(offset + 24)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export function Atlas({ inspect, book }: { inspect: (s: Equity) => void; book: Book }) {
  const [scope, setScope] = useState('380')
  const [unavailable, missing] = useState('')
  const [spinning, spin] = useState(false)
  const [overlay, showWeights] = useState(false)
  const exposure = useMemo(() => {
    const weights = new Map<string, number>()
    let unknown = 0
    for (const row of analyze(book).rows) {
      const id = listingPlace(row.exchange)?.id
      if (id) weights.set(id, (weights.get(id) ?? 0) + row.weight)
      else unknown += row.weight
    }
    return { weights: new Map([...weights].sort((a, b) => b[1] - a[1])), unknown }
  }, [book])
  const canvas = useRef<HTMLCanvasElement>(null)
  const globe = useRef<ReturnType<typeof planet>>(null)
  const results = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const selected = inArea(scope)
  const continent = selected[0].continent
  const place = places.find((p) => p.id === scope)
  function showList() {
    if (matchMedia('(max-width: 850px)').matches)
      results.current?.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
  }
  function select(id: string) {
    spin(false)
    missing('')
    setScope(id)
    globe.current?.fly(id)
  }
  useEffect(() => {
    const el = canvas.current!
    const engine = planet(
      el,
      '380',
      (id) => {
        select(id)
        showList()
      },
      (name) => {
        missing(name)
        showList()
      },
    )
    globe.current = engine
    return () => {
      engine.dispose()
      globe.current = null
    }
  }, [])
  useEffect(() => globe.current?.spin(spinning), [spinning])
  useEffect(() => globe.current?.overlay(overlay ? exposure.weights : undefined), [overlay, exposure])
  return (
    <div className="atlas" ref={top}>
      <section className="planet-panel" aria-label="Borse mondiali">
        <div className="atlas-locations">
          <select
            aria-label="Regione geografica"
            value={regions.includes(scope) ? scope : ''}
            onChange={(e) => select(e.target.value)}
          >
            <option value="" disabled>
              Regione
            </option>
            {regions.map((region) => (
              <option key={region}>{region}</option>
            ))}
          </select>
          <select
            aria-label="Paese o territorio"
            value={unavailable ? '' : (place?.id ?? '')}
            onChange={(e) => select(e.target.value)}
          >
            <option value="" disabled>
              Paese o territorio
            </option>
            {countries.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="planet-stage">
          <div className="planet-orbit" aria-hidden="true" />
          <canvas
            ref={canvas}
            aria-label="Globo dei mercati: trascina per ruotare, pizzica per ingrandire o tocca un Paese. Puoi anche usare gli elenchi."
            onPointerDown={() => spin(false)}
          />
          <div className="globe-buttons">
            <button aria-label="Ingrandisci" onClick={() => globe.current?.zoom(1.5)}>
              <Plus />
            </button>
            <button aria-label="Riduci" onClick={() => globe.current?.zoom(1 / 1.5)}>
              <Minus />
            </button>
            <button
              aria-label="Vista globale"
              onClick={() => {
                spin(false)
                globe.current?.reset()
              }}
            >
              <Crosshair />
            </button>
            <button
              aria-label={spinning ? 'Ferma rotazione' : 'Ruota automaticamente'}
              onClick={() => spin(!spinning)}
            >
              {spinning ? <Pause /> : <Play />}
            </button>
          </div>
          <button
            className="planet-legend"
            aria-pressed={overlay}
            onClick={() => {
              showWeights(!overlay)
              spin(false)
              globe.current?.reset()
            }}
          >
            <Globe2 size={15} />
            {overlay ? 'Tutte le borse' : book.demo ? 'Pesi demo' : 'I miei pesi'}
          </button>
        </div>
        {overlay && (
          <div className="atlas-exposure">
            <small>{book.demo ? 'Demo · ' : ''}Peso per Paese di quotazione · non per ricavi</small>
            <div>
              {[...exposure.weights].map(([id, value]) => (
                <button key={id} onClick={() => select(id)}>
                  {places.find((p) => p.id === id)?.name} <b>{fmt(value, 1)}%</b>
                </button>
              ))}
              {!!exposure.unknown && <small>Non assegnato: {fmt(exposure.unknown, 1)}%</small>}
              {!book.stocks.length && <small>Nessuna posizione aperta</small>}
            </div>
          </div>
        )}
        <div className="atlas-areas" aria-label="Continenti">
          {areas.map((a) => (
            <button key={a} aria-pressed={!unavailable && continent === a} onClick={() => select(a)}>
              {a}
            </button>
          ))}
        </div>
        <button className="go-board" onClick={showList}>
          Apri listino · {unavailable || place?.name || scope}
          <ChevronRight size={16} />
        </button>
        <small>Trascina per ruotare · tocca una piazza o un Paese · zoom con due dita o Alt + rotella</small>
      </section>
      <div ref={results} className="atlas-results">
        <Board
          key={unavailable || scope}
          scope={scope}
          unavailable={unavailable}
          inspect={inspect}
          back={() => top.current?.scrollIntoView({ block: 'start' })}
        />
      </div>
      <small>
        FinanceDatabase · sede di negoziazione, non domicilio dell’emittente. Confini indicativi Natural
        Earth. Gli archi collegano piazze, non rappresentano flussi di capitale.
      </small>
    </div>
  )
}
