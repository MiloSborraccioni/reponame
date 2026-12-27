import { createRoot } from 'react-dom/client'
import { useEffect, useEffectEvent, useState } from 'react'
import {
  Bell,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  Database,
  FileText,
  Globe2,
  LayoutDashboard,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  BookOpen,
  ArrowUpRight,
  Radar,
  Sparkles,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'
import './mobile.css'
import {
  type Book,
  type Position,
  analyze,
  makeBook,
  readCSV,
  dateLabel,
  fmt,
  signed,
  tone,
  eur,
  pct,
} from './book'
import ecb from './ecb.json'
import releases from './news.json'
import { Research } from './research'
import { Analyst } from './analyst'
import { Markets } from './markets'
import { useQuotes } from './quotes'
import { device, deviceRefresh } from './ios'
import { sample, exchange } from './sample'
import { Allocation, PortfolioChart } from './visuals'
import { Modal, TradeForm, Dossier, DataForm } from './forms'
import {
  Drivers,
  Positions,
  ThesisList,
  Journal,
  Macro,
  Risk,
  Instrument,
  Alerts,
  Metric,
  flag,
} from './panels'

const pages = [
  'Panoramica',
  'Portafoglio',
  'Tesi',
  'Rischio',
  'Macro',
  'Diario',
  'Valutazioni',
  'Mercati',
  'Analista',
]
const icons = [
  LayoutDashboard,
  BriefcaseBusiness,
  FileText,
  ShieldCheck,
  Globe2,
  BookOpen,
  ChartNoAxesCombined,
  Radar,
  Sparkles,
]
type Dialog = 'Cerca' | 'Dati' | 'Dossier' | 'Operazione' | 'Avvisi' | 'Metodo' | 'Menu' | null
const localSource = document.querySelector('meta[name="local-import"]')?.getAttribute('content')
const storageKey = localSource ? 'meridian.private.v1' : 'meridian.v1'
let failed = false
function initial(): Book {
  try {
    if (window.meridianArchive)
      return JSON.parse(
        new TextDecoder().decode(Uint8Array.from(atob(window.meridianArchive), (c) => c.charCodeAt(0))),
      )
    const raw = localStorage.getItem(storageKey)
    if (raw) return JSON.parse(raw)
  } catch {
    failed = true
  }
  if (localSource) {
    const text = new TextDecoder().decode(Uint8Array.from(atob(localSource), (c) => c.charCodeAt(0)))
    return makeBook(readCSV(text), exchange.value, exchange.date)
  }
  return sample()
}

function Tape({ series, go }: { series: typeof ecb; go: () => void }) {
  return (
    <div className="tape">
      <div className="wrap">
        <button className="source" onClick={go}>
          <i /> BCE
        </button>
        {series.map((s) => {
          const { value, date } = s.points.at(-1)!,
            prev = s.points.at(-2)!.value
          const rate = s.unit === '%',
            delta = rate ? (value - prev) * 100 : (value / prev - 1) * 100
          return (
            <button key={s.key} onClick={go} title={`${date} · variazione dalla rilevazione precedente`}>
              <span>{s.name}</span>
              <b>
                {fmt(value, rate ? 2 : 4)}
                {rate ? '%' : ''}
              </b>
              <small className={tone(delta)}>
                {delta !== 0 && <i className={delta < 0 ? 'down' : ''} />}
                {rate ? signed(delta) + ' pb' : pct(delta)}
              </small>
            </button>
          )
        })}
      </div>
    </div>
  )
}
function App() {
  const [book, setBook] = useState(initial),
    [page, setPage] = useState(0)
  const [dialog, show] = useState<Dialog>(null),
    [symbol, setSymbol] = useState(''),
    [term, setTerm] = useState('')
  const [hidden, setHidden] = useState(false),
    [problem, setProblem] = useState(failed)
  const [period, setPeriod] = useState('6M')
  const [series, setSeries] = useState(ecb),
    [status, setStatus] = useState('Archivio locale')
  const [news, setNews] = useState(releases)
  const [access, setAccess] = useState({ market: false, ai: false, institutional: false })
  const feed = useQuotes(book, access.market)
  const stats = analyze(feed.marked ?? book)
  const chosen = stats.rows.find((s) => s.id === symbol)
  function go(i: number) {
    setPage(i)
    show(null)
    window.scrollTo(0, 0)
  }
  function open(s: Position) {
    setSymbol(s.id)
    show('Dossier')
  }
  function trade() {
    setSymbol('')
    show('Operazione')
  }
  function search() {
    setTerm('')
    show('Cerca')
  }
  function commit(next: Book) {
    if (dialog === 'Dati' && (next.demo || next.trades !== book.trades)) feed.configure()
    if (device)
      device
        .postMessage({ action: 'save', text: JSON.stringify(next) })
        .then(() => setProblem(false))
        .catch(() => setProblem(true))
    else
      try {
        localStorage.setItem(storageKey, JSON.stringify(next))
        setProblem(false)
      } catch {
        setProblem(true)
      }
    setBook(next)
    show(null)
    if (dialog === 'Dati') go(0)
    if (dialog === 'Operazione') go(5)
  }
  async function refresh() {
    setStatus('Aggiornamento…')
    try {
      const data = device
        ? await deviceRefresh()
        : await fetch('/api/macro', { signal: AbortSignal.timeout(25000) }).then((res) => res.json())
      const valid =
        Array.isArray(data.series) &&
        ecb.every((s, i) => s.key === data.series[i]?.key && data.series[i].points?.length > 1)
      if (valid) setSeries(data.series)
      if (data.news?.length) setNews(data.news)
      const time = new Date().toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })
      const changed =
        JSON.stringify(series) !== JSON.stringify(data.series) ||
        JSON.stringify(news) !== JSON.stringify(data.news)
      setStatus(
        valid && data.news?.length
          ? `Controllo ${time} (Roma) · ${changed ? 'dati aggiornati' : 'nessuna variazione'}${device ? '' : ' · cache 15 min'}`
          : 'Aggiornamento parziale · verifica le date',
      )
    } catch {
      setStatus('Fonti non raggiungibili · mantenuti i dati già disponibili')
    }
  }
  const backgroundRefresh = useEffectEvent(() => {
    if (status !== 'Aggiornamento…') void refresh()
  })
  useEffect(() => {
    if (location.protocol === 'file:') return
    let checked = 0
    const update = () => {
      if (document.hidden || !navigator.onLine) return
      void fetch('/api/market', { cache: 'no-store' })
        .then((r) => r.json())
        .then((a) =>
          setAccess({
            market: a.market === true,
            ai: a.ai === true,
            institutional: a.institutional === true,
          }),
        )
        .catch(() => setAccess({ market: false, ai: false, institutional: false }))
      if (Date.now() - checked >= 900000) {
        checked = Date.now()
        backgroundRefresh()
      }
    }
    update()
    const timer = setInterval(update, 900000)
    window.addEventListener('online', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector('dialog[open]')) search()
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  const count = stats.rows.filter((s) => flag(s, book.theses[s.id])).length
  const view = { book, stats, open },
    props = { book, commit }
  const matches = (q: string) => q.toLowerCase().includes(term.trim().toLowerCase())
  const results = stats.rows.filter((s) => matches(`${s.id} ${s.name} ${s.sector}`))
  return (
    <>
      <header>
        <div className="wrap top">
          <button className="brand" onClick={() => go(0)}>
            <svg viewBox="0 0 34 30">
              <path
                fill="currentColor"
                d="M0 27 10 3h6L6 27zm10 0L20 3h6L16 27zm10 0 7-17 6 17h-6l-1-4-2 4z"
              />
            </svg>
            Meridian
          </button>
          <nav>
            {pages.map((name, i) => {
              const Icon = icons[i]
              return (
                <button key={i} className={page === i ? 'active' : ''} onClick={() => go(i)}>
                  <Icon size={16} />
                  {name}
                </button>
              )
            })}
            <button className={'more ' + (page >= 4 ? 'active' : '')} onClick={() => show('Menu')}>
              <LayoutDashboard />
              Altro
            </button>
          </nav>
          <div className="tools">
            <button className="search" onClick={search} aria-label="Cerca">
              <Search size={16} />
              <span>Cerca</span>
              <kbd>⌘ K</kbd>
            </button>
            <button className="icon" aria-label="Avvisi" onClick={() => show('Avvisi')}>
              <Bell size={18} />
              {count > 0 && <i />}
            </button>
            <button className="icon" aria-label="Impostazioni e fonti" onClick={() => show('Metodo')}>
              <Settings2 size={18} />
            </button>
          </div>
        </div>
      </header>
      <Tape series={series} go={() => go(4)} />
      <main className="wrap">
        <div className="page-heading">
          <div className="title">
            <h1>{pages[page]}</h1>
            <button className={'book ' + (book.demo ? 'demo' : '')} onClick={() => show('Dati')}>
              <span />
              {book.demo ? 'Portafoglio demo' : 'Portafoglio locale'}
              <ChevronDown size={13} />
            </button>
          </div>
          <div className="actions">
            <button className="secondary" onClick={() => show('Dati')}>
              <Database />
              Dati
            </button>
            <button className="primary" onClick={trade}>
              <Plus /> Operazione
            </button>
          </div>
        </div>
        {problem && (
          <p className="error">Archivio locale non disponibile. Esporta i dati prima di chiudere.</p>
        )}
        {feed.active && (
          <button className="feed-note" onClick={() => go(7)}>
            <Radar size={15} />
            {feed.label}
            {!feed.marked && !feed.busy
              ? ' · Feed incompleto o non valido: controlla Mercati → Quotazioni'
              : ''}
          </button>
        )}
        {page === 0 && (
          <>
            <div className="dashboard">
              <PortfolioChart
                key={book.demo ? 'demo' : 'own'}
                book={book}
                stats={stats}
                period={period}
                setPeriod={setPeriod}
                hidden={hidden}
                toggle={() => setHidden(!hidden)}
              />
              <Allocation rows={stats.rows} />
            </div>
            <div className="dashboard lower">
              <Positions {...view} more={() => go(1)} />
              <Drivers {...view} />
            </div>
          </>
        )}
        {page === 1 && (
          <>
            <div className="panel metrics">
              <Metric name="Controvalore" value={eur(stats.nav)} />
              <Metric name="Carico a cambi costanti" value={eur(stats.basis)} />
              <Metric
                name="P/L dal carico"
                value={<span className={tone(stats.pl)}>{signed(stats.pl)} €</span>}
              />
              <Metric
                name="Seduta riportata"
                value={
                  stats.day == null ? '—' : <span className={tone(stats.day)}>{signed(stats.day)} €</span>
                }
              />
            </div>
            <Positions {...view} />
          </>
        )}
        {page === 2 && <ThesisList {...view} />}
        {page === 3 && <Risk {...view} />}
        {page === 4 && <Macro {...{ series, refresh, status, stats, news }} economic={access.market} />}
        {page === 5 && <Journal book={book} trade={trade} />}
        {page === 6 && <Research {...props} rows={stats.rows} />}
        {page === 7 && (
          <Markets
            book={book}
            feed={feed}
            enabled={access.market}
            institutional={access.institutional}
            commit={commit}
          />
        )}
        {page === 8 && <Analyst {...{ book, stats, series, news }} enabled={access.ai} />}
        <footer>
          <button onClick={() => show('Metodo')}>
            <ShieldCheck size={14} /> {book.demo ? 'Demo · azioni simulate' : feed.label} · Archivio locale
          </button>
          <button onClick={() => show('Dati')}>
            EUR/USD {fmt(book.fx, 4)} · {dateLabel(book.fxDate)} <ArrowUpRight size={13} />
          </button>
        </footer>
      </main>
      {dialog && (
        <Modal
          key={dialog}
          title={
            dialog === 'Dossier'
              ? 'Dossier titolo'
              : dialog === 'Dati'
                ? 'Gestione dati'
                : dialog === 'Operazione'
                  ? 'Nuova operazione'
                  : dialog === 'Metodo'
                    ? 'Fonti e impostazioni'
                    : dialog
          }
          onClose={() => show(null)}
        >
          {dialog === 'Dossier' && chosen && (
            <Dossier {...props} s={chosen} trade={() => show('Operazione')} />
          )}
          {dialog === 'Dati' && <DataForm {...props} fx={series[0].points.at(-1)!} />}
          {dialog === 'Operazione' && <TradeForm {...props} initial={chosen?.id} />}
          {dialog === 'Avvisi' && <Alerts {...view} />}
          {dialog === 'Menu' && (
            <div className="results">
              {pages.map((p, i) => {
                const Icon = icons[i]
                return (
                  <button key={p} onClick={() => go(i)}>
                    <Icon size={18} />
                    {p}
                    <ChevronRight size={16} />
                  </button>
                )
              })}
            </div>
          )}
          {dialog === 'Cerca' && (
            <>
              <input
                autoFocus
                value={term}
                placeholder="Titolo, ticker, settore o pagina…"
                aria-label="Cerca nel terminale"
                onChange={(e) => setTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (results[0]) open(results[0])
                    else if (pages.some(matches)) go(pages.findIndex(matches))
                  }
                }}
              />
              <div className="results">
                {pages.map(
                  (p, i) =>
                    matches(p) && (
                      <button key={p} onClick={() => go(i)}>
                        <ChartNoAxesCombined size={16} />
                        {p}
                        <ChevronRight size={15} />
                      </button>
                    ),
                )}
                {results.map((s) => (
                  <button key={s.id} onClick={() => open(s)}>
                    <Instrument s={s} />
                    <ChevronRight size={15} />
                  </button>
                ))}
                {!results.length && !pages.some(matches) && <p>Nessun risultato.</p>}
              </div>
            </>
          )}
          {dialog === 'Metodo' && (
            <div className="method">
              <p>
                <b>Portafoglio.</b>{' '}
                {book.demo
                  ? 'Esempio simulato: dati, grafici, indice e tesi sono illustrativi.'
                  : 'Prezzi inseriti o differiti, non in tempo reale. Controlla data, valuta e codici.'}{' '}
                Il valore comprende i soli titoli aperti, non la liquidità. Le variazioni di seduta sono
                distinte dal risultato rispetto al costo medio.
              </p>
              <p>
                <b>Cambio.</b> 1 EUR = {fmt(book.fx, 4)} USD · {dateLabel(book.fxDate)}. Carico e quotazione
                convertiti allo stesso cambio. Il risultato non include la variazione del dollaro dalla data
                di acquisto.
              </p>
              <p>
                <b>Macro.</b> Serie BCE, ciascuna con una data propria, e comunicati BCE e Fed. Le variazioni
                sono calcolate sulla rilevazione precedente, non necessariamente ieri. Sul web le fonti
                pubbliche si aggiornano all’apertura e ogni 15 minuti in primo piano senza inviare il
                portafoglio. Il pacchetto offline include un archivio statico.
              </p>
              <p>
                <b>Archivio.</b>{' '}
                {device
                  ? 'I dati restano nel contenitore dell’app, protetti dal blocco del dispositivo. Aggiorna contatta soltanto le fonti pubbliche BCE e Fed.'
                  : 'I dati sono salvati senza cifratura in questo profilo del browser. Non usare un dispositivo condiviso. Il file offline personalizzato conserva anche le posizioni iniziali.'}{' '}
                Le registrazioni non vengono inviate a intermediari.
              </p>
              {location.protocol !== 'file:' && (
                <>
                  <p>
                    <b>Servizi online.</b> FactSet: {access.institutional ? 'configurato' : 'non configurato'}{' '}
                    · EODHD: {access.market ? 'configurato' : 'non configurato'} · OpenAI:{' '}
                    {access.ai ? 'configurato' : 'non configurato'}. In Mercati puoi attivare il flusso
                    differito dei ticker. L’analista esterno riceve solo quanto approvi prima dell’invio. I
                    servizi possono avere costi.
                  </p>
                  <p>
                    <b>iPhone.</b> In Safari scegli Condividi → Aggiungi alla schermata Home → Apri come app
                    web. Importa i dati dall’icona di Meridian: Safari e l’app possono avere archivi separati.
                  </p>
                </>
              )}
              <button className="secondary" onClick={() => show('Dati')}>
                Gestisci dati e cambio <ChevronRight />
              </button>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && !localSource && location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}
