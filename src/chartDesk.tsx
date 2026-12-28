import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChartCandlestick, Maximize2, Minimize2, Sparkles } from 'lucide-react'
import { dateLabel, fmt, type Position } from './book'
import { validCode, type QuoteMap } from './market'
import {
  chartSymbol,
  study,
  validSymbol,
  widgetUrl,
  readStudyAnswer,
  studyLevels,
  type StudyLevel,
} from './chartStudy'
import { marketData } from './marketData'
import type { Bar } from './priceHistory'
import { askOnline } from './askOnline'
import { analystModel } from './analystModel'

type Props = {
  rows: Position[]
  mapping: QuoteMap
  id: string
  select: (id: string) => void
  market: boolean
  ai: boolean
}
type Study = NonNullable<ReturnType<typeof study>>
const format = (v: number | null) => (v === null ? 'n.d.' : fmt(v, 2))

function StudyGraph({ data, levels }: { data: Study; levels: StudyLevel[] }) {
  const [range, setRange] = useState(60)
  const [cursor, seek] = useState<number>()
  const [selected, highlight] = useState<StudyLevel>()
  const focus = levels.find((k) => k === selected) ?? levels[0]
  const { metrics: m } = data
  const points = data.series.slice(-range)
  const index = Math.min(cursor ?? points.length - 1, points.length - 1)
  const point = points[index]
  const values = points.flatMap((p) => [p.price, p.fast ?? p.price, p.slow ?? p.price])
  const min = Math.min(m.low20, ...values),
    max = Math.max(m.high20, ...values)
  const x = (i: number) => (i / (points.length - 1)) * 600
  const y = (v: number) => (max === min ? 110 : 200 - ((v - min) / (max - min)) * 180)
  return (
    <div className="study-graph">
      <div className="study-tabs">
        {[60, 120, 250].map((n) => (
          <button
            key={n}
            aria-pressed={range === n}
            onClick={() => {
              setRange(n)
              seek(undefined)
            }}
          >
            {n} sedute
          </button>
        ))}
      </div>
      {focus && (
        <div className="study-tabs" role="group" aria-label="Livelli segnalati dall’AI">
          {levels.map((key) => (
            <button key={key} aria-pressed={focus === key} onClick={() => highlight(key)}>
              {studyLevels[key]}
              <br />
              {format(m[key])}
            </button>
          ))}
        </div>
      )}
      <div className="study-legend">
        {dateLabel(point.date)} · {format(point.price)} <span>MM20 {format(point.fast)}</span>
        <span>MM50 {format(point.slow)}</span>
      </div>
      <svg
        viewBox="0 0 600 220"
        preserveAspectRatio="none"
        aria-label="Chiusure rettificate e medie mobili, con estremi delle 20 sedute precedenti"
        role="img"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse' && !e.currentTarget.hasPointerCapture(e.pointerId)) return
          const box = e.currentTarget.getBoundingClientRect()
          seek(Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (points.length - 1))))
        }}
      >
        {[m.low20, m.high20].map((v, i) => (
          <path key={i} d={`M0 ${y(v)}H600`} stroke={i ? '#f8a39c' : '#70e4ba'} strokeDasharray="6 5" />
        ))}
        {(['slow', 'fast', 'price'] as const).map((key, i) => (
          <polyline
            key={key}
            fill="none"
            stroke={['#ae9dfd', '#ffcf88', '#74eadb'][i]}
            strokeWidth={i === 2 ? 2.6 : 1.6}
            vectorEffect="non-scaling-stroke"
            points={points.map((p, j) => (p[key] === null ? '' : `${x(j)},${y(p[key])}`)).join(' ')}
          />
        ))}
        <path d={`M${x(index)} 0v220`} stroke="white" opacity=".6" />
        <circle cx={x(index)} cy={y(point.price)} r={5} fill="white" />
        {focus && (
          <g>
            <path
              d={`M0 ${y(m[focus])}H600`}
              stroke="#ffd193"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx="588" cy={y(m[focus])} r="8" fill="#ffd193" />
          </g>
        )}
      </svg>
      <input
        aria-label="Esplora le chiusure"
        type="range"
        min="0"
        max={points.length - 1}
        value={index}
        onChange={(e) => seek(Number(e.target.value))}
      />
      <small>
        {points.length} osservazioni · dati giornalieri rettificati EODHD, non quotazioni correnti.
      </small>
    </div>
  )
}

function StudyPanel({ data, code, ai }: { data: Study; code: string; ai: boolean }) {
  const { metrics: m } = data
  const [question, ask] = useState(
    'Analizza trend, livelli, forza relativa RSI e volumi. Quali segnali contraddicono la lettura?',
  )
  const [answer, setAnswer] = useState('')
  const [levels, setLevels] = useState<StudyLevel[]>([])
  const graph = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  const context = `[EODHD] ${code} · serie giornaliera rettificata, non intraday. Ultima seduta attesa ${data.through}. Estremi e volume relativo sulle 20 chiusure precedenti, RSI di Wilder. [Indicatori] ${JSON.stringify(m)}\n[Serie] ${JSON.stringify(data.series.slice(-60).map((p) => [p.date, p.price]))}`
  async function send() {
    if (current.current || !ai) return
    const controller = new AbortController()
    current.current = controller
    setBusy(true)
    setAnswer('')
    setLevels([])
    try {
      const result = await askOnline(question, context, controller.signal, 'technical')
      if (!controller.signal.aborted) {
        const parsed = readStudyAnswer(result)
        setAnswer(parsed.analysis)
        setLevels(parsed.levels)
      }
    } catch (e) {
      setAnswer(controller.signal.aborted ? 'Invio interrotto.' : (e as Error).message)
    } finally {
      current.current = null
      setBusy(false)
    }
  }
  return (
    <>
      <div ref={graph}>
        {levels.length > 0 && <p>Livelli segnalati dall’AI · tocca per evidenziare</p>}
        <StudyGraph data={data} levels={levels} />
      </div>
      <b>
        {dateLabel(m.date)} ·{' '}
        {m.close > m.high20
          ? 'Sopra il massimo precedente'
          : m.close < m.low20
            ? 'Sotto il minimo precedente'
            : 'Nel range delle 20 chiusure precedenti'}
      </b>
      {data.stale && (
        <small className="amber">
          Serie non aggiornata all’ultima seduta attesa ({dateLabel(data.through)}). Solo lettura storica.
        </small>
      )}
      <div className="study-values">
        {Object.entries({
          'Min 20': m.low20,
          'Max 20': m.high20,
          'RSI 14': m.rsi14,
          'Volume ×': m.volumeRatio,
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            {format(v)}
          </div>
        ))}
      </div>
      <details>
        <summary>Analisi con {analystModel.name}</summary>
        <p>
          Solo serie e indicatori EODHD, non i disegni o le impostazioni di TradingView. L’AI può sbagliare:
          verifica i livelli sul grafico.
        </p>
        <textarea
          aria-label="Domanda tecnica"
          rows={3}
          maxLength={600}
          value={question}
          disabled={busy}
          onChange={(e) => {
            ask(e.target.value)
            setAnswer('')
            setLevels([])
          }}
        />
        <details>
          <summary>Dati da inviare · nessuna posizione o quantità</summary>
          <p>{context}</p>
        </details>
        {ai ? (
          <>
            <small>
              Confermo i diritti di condivisione. Un invio a OpenAI a pagamento, incluse fino a 60 chiusure e
              la domanda.
            </small>
            <button
              className="primary"
              disabled={!question.trim()}
              onClick={() => (busy ? current.current?.abort() : send())}
            >
              {busy ? 'Interrompi' : 'Invia e analizza'}
            </button>
          </>
        ) : (
          <small>Verifica accesso a Meridian e configurazione OpenAI.</small>
        )}
      </details>
      {levels.length > 0 && (
        <button className="secondary" onClick={() => graph.current?.scrollIntoView({ block: 'center' })}>
          Mostra i livelli AI sul grafico
        </button>
      )}
      {answer && <article aria-live="polite">{answer}</article>}
    </>
  )
}

function Technical({ code, market, ai }: { code: string; market: boolean; ai: boolean }) {
  const [data, update] = useState<Study | null>(null)
  const [message, report] = useState('')
  const [busy, setBusy] = useState(false)
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  async function load() {
    if (current.current || !market || !validCode(code)) return
    const controller = new AbortController()
    current.current = controller
    setBusy(true)
    report('')
    try {
      const history = await marketData<Bar[]>({ action: 'history', code }, controller.signal)
      const result = study(history, code, Date.now())
      if (!result) throw Error('Serie insufficiente o incoerente: servono almeno 51 chiusure valide.')
      update(result)
    } catch (e) {
      if (!controller.signal.aborted) report((e as Error).message)
    } finally {
      setBusy(false)
      current.current = null
    }
  }
  return (
    <section className="panel chart-lab">
      <h2>
        <Sparkles size={17} />
        Analisi tecnica · {code}
      </h2>
      {!data && (
        <>
          <small>
            Studio indipendente dal widget. Il periodo è giornaliero, anche se cambi intervallo su
            TradingView.
          </small>
          {market && validCode(code) ? (
            <button className="secondary" disabled={busy} onClick={load}>
              {busy ? 'Caricamento…' : 'Calcola indicatori · 1 richiesta EODHD'}
            </button>
          ) : (
            <small>Verifica il codice e l’accesso privato a EODHD. Nessun dato simulato.</small>
          )}
        </>
      )}
      {message && <p role="alert">{message}</p>}
      {data && <StudyPanel {...{ data, code, ai }} />}
    </section>
  )
}

export function ChartDesk({ rows, mapping, id, select, market, ai }: Props) {
  const [custom, setCustom] = useState('')
  const [interval, period] = useState('D')
  const [connected, connect] = useState('')
  const [wide, expand] = useState(false)
  const row = rows.find((r) => r.id === id)
  const code = row ? mapping[row.id] : ''
  const symbol = row ? chartSymbol(row, code) : custom
  const usable = validSymbol(symbol)
  const url = widgetUrl(symbol, interval)
  const external = `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}&interval=${interval}`
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') expand(false)
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [])
  return (
    <div className="chart-desk">
      <section className={'panel tv-panel' + (wide ? ' expanded' : '')}>
        <div className="tv-select">
          <ChartCandlestick />
          <select
            aria-label="Titolo del grafico"
            value={id}
            onChange={(e) => {
              select(e.target.value)
              connect('')
              setCustom('')
            }}
          >
            {rows.map((s) => (
              <option key={s.id} value={s.id}>
                {s.symbol} · {s.exchange} · {s.name}
              </option>
            ))}
            <option value="">Altro simbolo TradingView</option>
          </select>
          <button
            aria-label={wide ? 'Riduci grafico' : 'Espandi grafico'}
            className="icon"
            onClick={() => expand(!wide)}
          >
            {wide ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
        {!row && (
          <input
            aria-label="Simbolo TradingView"
            value={custom}
            placeholder="Es. XETR:SAP"
            onChange={(e) => {
              setCustom(e.target.value.toUpperCase().trim())
              connect('')
            }}
            maxLength={25}
          />
        )}
        <div className="study-tabs">
          {['15', '60', 'D', 'W'].map((value, i) => (
            <button key={value} aria-pressed={interval === value} onClick={() => period(value)}>
              {['15 min', '1 ora', '1 giorno', '1 sett.'][i]}
            </button>
          ))}
        </div>
        {usable ? (
          <>
            {connected === symbol ? (
              <iframe
                key={url}
                src={url}
                referrerPolicy="no-referrer"
                title={`TradingView · ${symbol}`}
                allowFullScreen
              />
            ) : (
              <div className="tv-launch">
                <ChartCandlestick size={38} />
                <strong>{symbol}</strong>
                <p>
                  TradingView riceve il simbolo e l’IP. Controlla la piazza prima di aprire il grafico. Dati
                  del widget anche ritardati o limitati.
                </p>
                <button className="primary" onClick={() => connect(symbol)}>
                  Apri grafico interattivo
                </button>
              </div>
            )}
            <a href={external} target="_blank" rel="noopener noreferrer">
              {symbol} su TradingView <ArrowUpRight size={15} />
            </a>
            <small>
              Per il tuo profilo Ultimate, layout e Pine apri il sito. Il widget non eredita l’abbonamento.
              Cambiando intervallo qui ricarichi il grafico e perdi i disegni temporanei.
            </small>
          </>
        ) : (
          <p>
            Specifica la piazza e il simbolo in «Altro simbolo TradingView»: MIL, XETR, FWB, EURONEXT, BME,
            NASDAQ o NYSE.
          </p>
        )}
      </section>
      {row && <Technical key={row.id + code} code={code} market={market} ai={ai} />}
    </div>
  )
}
