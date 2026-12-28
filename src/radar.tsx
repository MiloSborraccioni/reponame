import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ArrowUpRight, Bookmark, ChevronLeft, ChevronRight, Radar } from 'lucide-react'
import { dateLabel, fmt, pct, signed, today, tone } from './book'
import { validCode, validLookup, venues, type ListingMatch } from './market'
import { trace, type Bar } from './priceHistory'
import { marketData } from './marketData'
import { CatalystsPanel } from './catalysts'
import { TickerField } from './tickerField'
import { AnalystNote } from './analystNote'
import { priceNote } from './marketNotes'
import { Intraday } from './intraday'
import './radar.css'

type Series = { code: string; history: Bar[] }
const ranges = [1, 3, 6, 12, 36, 60]

function simulated(code: string): Bar[] {
  const seed = ([...code].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 57) + 32
  const end = Date.parse(today())
  return Array.from({ length: 1860 }, (_, i) => {
    const date = new Date(end - (1859 - i) * 86400000)
    if ([0, 6].includes(date.getUTCDay())) return []
    const close = 64 + i * 0.036 + 12 * Math.sin(i / seed) + 3 * Math.cos(i / 9 + seed) + Math.sin(i * seed)
    return [
      {
        date: date.toISOString().slice(0, 10),
        adjusted: close,
        close,
        volume: Math.round(900000 + Math.cos(i / 4) * 340000 + (i % 41 === 0 ? 2200000 : 0)),
      },
    ]
  }).flat()
}

type Points = ReturnType<typeof trace>
function shape(points: Points, underwater: boolean) {
  const values = points.map((p) => (underwater ? p.drawdown : p.change))
  const peer = underwater ? [] : points.flatMap((p) => p.comparison ?? [])
  const low = Math.min(0, ...values, ...peer)
  const high = Math.max(0, ...values, ...peer)
  const x = (i: number) => (100 * i) / (points.length - 1)
  const y = (n: number) => (high === low ? 40 : 6 + (70 * (high - n)) / (high - low))
  const path = (series: number[]) =>
    series.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(3)} ${y(p).toFixed(2)}`).join('')
  const maxVolume = Math.max(1, ...points.map((p) => p.volume ?? 0))
  const volume = points
    .map((p, i) => (p.volume ? `M${x(i).toFixed(3)} 100v-${((16 * p.volume) / maxVolume).toFixed(2)}` : ''))
    .join('')
  return { x, y, low, high, values, peer, path: path(values), other: path(peer), volume }
}

function Plot({
  points,
  code,
  peer,
  underwater,
  risk,
}: {
  points: Points
  code: string
  peer?: string
  underwater: boolean
  risk: (on: boolean) => void
}) {
  const id = useId()
  const last = points.length - 1
  const [index, seek] = useState(last)
  const current = points[index]
  const chart = useMemo(() => shape(points, underwater), [points, underwater])
  const left = `${chart.x(index)}%`
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    seek(Math.min(last, Math.max(0, Math.round(((e.clientX - left) / width) * last))))
  }
  const difference = current.comparison === null ? null : current.change - current.comparison
  const color = underwater ? 'var(--red)' : 'var(--cyan)'
  return (
    <>
      <div className="radar-row">
        <div className="tabs">
          <button
            aria-pressed={!underwater}
            className={!underwater ? 'selected' : ''}
            onClick={() => risk(false)}
          >
            Rendimento
          </button>
          <button
            aria-pressed={underwater}
            className={underwater ? 'selected' : ''}
            onClick={() => risk(true)}
          >
            Calo dal massimo
          </button>
        </div>
        <div className="radar-date">
          <button disabled={!index} aria-label="Seduta precedente" onClick={() => seek(index - 1)}>
            <ChevronLeft />
          </button>
          {dateLabel(current.date)}
          <button disabled={index === last} aria-label="Seduta successiva" onClick={() => seek(index + 1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="radar-legend">
        <div style={{ color }}>
          {code}
          <strong>{pct(chart.values[index])}</strong>
        </div>
        {!underwater && current.comparison !== null && difference !== null && (
          <>
            <div className="amber">
              {peer}
              <strong>{pct(current.comparison)}</strong>
            </div>
            <div>
              Scarto<strong className={tone(difference)}>{signed(difference)} pp</strong>
            </div>
          </>
        )}
        {underwater && (
          <div>
            Peggior calo fin qui<strong>{pct(current.loss)}</strong>
          </div>
        )}
      </div>
      <div
        className="radar-plot"
        role="slider"
        tabIndex={0}
        aria-label={`Seduta di ${code}`}
        aria-valuemin={1}
        aria-valuemax={last + 1}
        aria-valuenow={index + 1}
        aria-valuetext={`${dateLabel(current.date)} · ${pct(chart.values[index])}`}
        onPointerDown={(e) => {
          if (e.isPrimary && e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId)
            if (e.pointerType !== 'touch') move(e)
          }
        }}
        onPointerMove={(e) => {
          if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId)) move(e)
        }}
        onPointerUp={(e) => {
          if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId)) move(e)
        }}
        onKeyDown={(e) => {
          const next: Record<string, number> = {
            ArrowLeft: index - 1,
            ArrowDown: index - 1,
            ArrowUp: index + 1,
            ArrowRight: index + 1,
            Home: 0,
            End: last,
            PageUp: index + 20,
            PageDown: index - 20,
          }
          if (!Object.hasOwn(next, e.key)) return
          e.preventDefault()
          seek(Math.max(0, Math.min(last, next[e.key])))
        }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id} x2="0" y2="1">
              <stop stopColor={color} stopOpacity=".28" />
              <stop offset="1" stopColor={color} stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path
            d={`M0 ${chart.y(0)}H100`}
            stroke="#72879b"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
          <path d={`${chart.path}V80H0Z`} fill={`url(#${id})`} />
          {chart.other && (
            <path d={chart.other} stroke="#f4ba6b" vectorEffect="non-scaling-stroke" fill="none" />
          )}
          <path d={chart.path} stroke={color} vectorEffect="non-scaling-stroke" fill="none" />
          <path d={chart.volume} stroke="#4287aa" strokeWidth={Math.min(2, 75 / points.length)} />
        </svg>
        <span>{pct(chart.high)}</span>
        {chart.low !== chart.high && <span className="radar-low">{pct(chart.low)}</span>}
        <i style={{ left }} />
        <b style={{ left, top: `${chart.y(chart.values[index])}%`, background: color }} />
        {chart.peer.length > 0 && (
          <b style={{ left, top: `${chart.y(chart.peer[index])}%`, background: '#f4ba6b' }} />
        )}
      </div>
      <div className="radar-row">
        <small>{dateLabel(points[0].date)}</small>
        <button className="text-button" onClick={() => seek(last)}>
          Ultima · {dateLabel(points[last].date)}
        </button>
      </div>
      <div className="radar-numbers">
        <div>
          <small>Chiusura locale</small>
          <b>{current.close === null ? '—' : fmt(current.close, 3)}</b>
        </div>
        <div>
          <small>Dal massimo</small>
          <b className={tone(current.drawdown)}>{pct(current.drawdown)}</b>
        </div>
        <div>
          <small>Volume</small>
          <b>{current.volume === null ? '—' : fmt(current.volume, 0)}</b>
        </div>
        <div>
          <small>Vol. / media 20</small>
          <b className={(current.relativeVolume ?? 0) >= 2 ? 'amber' : ''}>
            {current.relativeVolume === null ? '—' : fmt(current.relativeVolume) + '×'}
          </b>
        </div>
      </div>
      <small>
        Scorri sul grafico · {points.length} sedute{peer ? ' comuni' : ''}. Barre: volumi di {code}.
      </small>
      <AnalystNote {...priceNote(code, points, index, peer)} />
    </>
  )
}

function History({ main, peer }: { main: Series; peer?: Series }) {
  const [months, range] = useState(6)
  const [underwater, risk] = useState(false)
  const points = useMemo(() => trace(main.history, peer?.history, months), [main, peer, months])
  const last = points.at(-1)
  return (
    <section className="panel pad radar-chart">
      <div className="radar-row">
        <h2>
          {main.code}
          {peer && ` / ${peer.code}`}
        </h2>
        <div className="tabs">
          {ranges.map((n) => (
            <button
              key={n}
              className={months === n ? 'selected' : ''}
              aria-pressed={months === n}
              onClick={() => range(n)}
            >
              {n < 12 ? `${n}M` : `${n / 12}A`}
            </button>
          ))}
        </div>
      </div>
      {points.length > 1 ? (
        <Plot
          key={months}
          points={points}
          code={main.code}
          peer={peer?.code}
          underwater={underwater}
          risk={risk}
        />
      ) : (
        <p role="status">
          Meno di due sedute{peer && ' comuni'} nel periodo. Prova un intervallo più ampio o un altro listino.
        </p>
      )}
      {last && Date.parse(today()) - Date.parse(last.date) > 5 * 86400000 && (
        <small className="amber">
          Ultima seduta disponibile oltre cinque giorni fa. Controlla la copertura.
        </small>
      )}
      <details>
        <summary>Come leggere il grafico</summary>
        Rendimenti da chiusure rettificate per dividendi e frazionamenti, dal primo punto visibile alla seduta
        selezionata. Confronto solo sulle date comuni, in valuta locale, senza effetto cambio. Lo scarto è in
        punti percentuali. Il calo si misura dal massimo raggiunto nel periodo fino a quella data. La chiusura
        mostrata è quella non rettificata. Il volume relativo usa le 20 sedute precedenti del titolo. Nessuna
        ricostruzione del portafoglio.
      </details>
    </section>
  )
}

function Lookup({ pick, disabled }: { pick: (code: string, peer: boolean) => void; disabled: boolean }) {
  const [query, set] = useState('')
  const [items, show] = useState<ListingMatch[]>()
  const [loading, wait] = useState(false)
  const [error, warn] = useState('')
  async function search() {
    wait(true)
    warn('')
    show(undefined)
    try {
      show(await marketData<ListingMatch[]>({ action: 'lookup', query: query.trim() }))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <details className="radar-search">
      <summary>Altra ricerca sul catalogo EODHD</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <input
          aria-label="Nome, ticker o ISIN"
          type="search"
          placeholder="Es. Apple"
          value={query}
          disabled={loading}
          maxLength={60}
          onChange={(e) => {
            set(e.target.value)
            show(undefined)
            warn('')
          }}
        />
        <button
          type="submit"
          className="secondary"
          disabled={disabled || loading || !validLookup(query.trim())}
        >
          {loading ? 'Cerco…' : 'Cerca su EODHD'}
        </button>
      </form>
      <small>
        Solo la ricerca digitata viene inviata. Fino a 100 risultati, filtrati per listini supportati in EUR o
        USD.
      </small>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {items &&
        (items.length ? (
          <div className="radar-matches">
            {items.map((item) => (
              <div key={item.code}>
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.code} · {item.currency} · {item.isin ?? 'ISIN n.d.'}
                  </small>
                </span>
                <button
                  className="secondary"
                  aria-label={`Titolo ${item.code}`}
                  disabled={disabled}
                  onClick={() => pick(item.code, false)}
                >
                  Titolo
                </button>
                <button
                  className="secondary"
                  aria-label={`Confronta ${item.code}`}
                  disabled={disabled}
                  onClick={() => pick(item.code, true)}
                >
                  Confronta
                </button>
              </div>
            ))}
          </div>
        ) : (
          <small role="status">Nessun listino compatibile. Prova il nome completo o l’ISIN.</small>
        ))}
    </details>
  )
}

type RadarProps = {
  demo: boolean
  codes: string[]
  initial?: string[]
  saved: string[]
  toggle: (code: string) => void
  report: (code: string) => void
}

export function MarketRadar({ demo, codes, initial, saved, toggle, report }: RadarProps) {
  const [code, setCode] = useState(initial?.[0] ?? codes[0] ?? '')
  const [other, setOther] = useState(initial?.[1] ?? '')
  const [result, setResult] = useState<{ main: Series; peer?: Series } | undefined>(() =>
    demo
      ? {
          main: { code, history: simulated(code) },
          peer: other ? { code: other, history: simulated(other) } : undefined,
        }
      : undefined,
  )
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function load() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setResult(undefined)
    wait(true)
    warn('')
    const query = async (ticker: string) => ({
      code: ticker,
      history: demo
        ? simulated(ticker)
        : await marketData<Bar[]>({ action: 'history', code: ticker }, controller.signal),
    })
    try {
      const main = await query(code)
      if (controller.signal.aborted) return
      if (!main.history.length) return warn(`Nessuna chiusura rettificata per ${code}. Verifica il listino.`)
      if (!other) return setResult({ main })
      try {
        const peer = await query(other)
        if (peer.history.length) return setResult({ main, peer })
        warn(`Nessun dato per ${other}. Mostro solo ${code}.`)
      } catch (e) {
        warn(`Confronto ${other} non disponibile. ${(e as Error).message}`)
      }
      setResult({ main })
    } catch (e) {
      warn((e as Error).message)
    } finally {
      request.current = null
      wait(false)
    }
  }
  function field(label: string, value: string, set: (s: string) => void, optional = false) {
    function edit(v: string) {
      set(v)
      setResult(undefined)
      warn('')
    }
    if (!demo)
      return <TickerField label={label} value={value} list="radar-symbols" disabled={busy} change={edit} />
    return (
      <label>
        {label}
        <select value={value} onChange={(e) => edit(e.target.value)} disabled={busy}>
          {optional && <option value="">Nessuno</option>}
          {codes.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
    )
  }
  const selected = result?.main.code
  return (
    <>
      <section className="panel pad radar-form">
        <div className="radar-row">
          <h2>
            <Radar size={18} /> Radar azionario
          </h2>
          <small>{demo ? 'Simulazione · dati fittizi' : 'EODHD · chiusure giornaliere'}</small>
        </div>
        {!demo && (
          <Lookup
            disabled={busy}
            pick={(value, peer) => {
              if (peer) setOther(value)
              else setCode(value)
              setResult(undefined)
              warn('')
            }}
          />
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (validCode(code) && (!other || validCode(other)) && code !== other) void load()
          }}
        >
          {field('Titolo', code, setCode)}
          {field('Confronta con', other, setOther, true)}
          <datalist id="radar-symbols">
            {codes.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <button
            type="submit"
            className="primary"
            disabled={busy || !validCode(code) || (!!other && !validCode(other)) || code === other}
          >
            {busy ? 'Caricamento…' : 'Analizza'}
          </button>
        </form>
        {!demo && <Intraday code={code} />}
        {!demo && other !== code && <Intraday code={other} />}
        {code && other === code && (
          <small className="amber">Scegli due titoli diversi o cancella il secondo.</small>
        )}
        {!demo && (
          <small>
            Cerca per nome, ticker o ISIN. Controlla il listino: {Object.keys(venues).join(', ')}. Analizza
            invia solo i codici scelti a EODHD, una chiamata per storico. Uso personale per capitale proprio.
          </small>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
      {result && selected && (
        <>
          <History {...result} />
          <div className="radar-actions">
            <button
              className="secondary"
              onClick={() => toggle(selected)}
              aria-pressed={saved.includes(selected)}
            >
              <Bookmark size={16} fill={saved.includes(selected) ? 'currentColor' : 'none'} />
              {saved.includes(selected) ? 'Seguito' : 'Segui'} {selected}
            </button>
            <button className="secondary" onClick={() => report(selected)}>
              Bilancio <ArrowUpRight size={16} />
            </button>
          </div>
          <CatalystsPanel key={selected} code={selected} demo={demo} />
        </>
      )}
    </>
  )
}
