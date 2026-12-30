import { createRoot } from 'react-dom/client'
import { Fragment, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import {
  Bell,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChartCandlestick,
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
  Orbit,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Cloud,
  RadioTower,
  Landmark,
  Library,
} from 'lucide-react'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'
import './mobile.css'
import {
  type Book,
  type Position,
  analyze,
  today,
  makeBook,
  readCSV,
  dateLabel,
  fmt,
  signed,
  tone,
  eur,
} from './book'
import ecb from './ecb.json'
import releases from './news.json'
import { loadNews, loadSeries, savedNews, savedSeries, type Check } from './macroRecovery'
import { Research } from './research'
import { Analyst } from './analyst'
import { Markets } from './markets'
import { Finder } from './finder'
import type { Equity } from '../server/directory'
import { offline } from './procurement'
import { addPhotoHistory, readArchive, startPortfolio, storageKey as webKey } from './opening'
import { needsPhotoUpdate, PhotoConflict } from './photoUpdate'
import { useQuotes } from './quotes'
import { feedIdentity } from './market'
import { SubscriptionMonitor } from './subscriptionMonitor'
import { device, deviceRefresh } from './ios'
import { sample, exchange } from './sample'
import { Allocation, PortfolioChart } from './visuals'
import { MacroStrip } from './macroStrip'
import { Modal, TradeForm, Dossier, DataForm, saveFile } from './forms'
import { Drivers, Positions, ThesisList, Journal, Macro, Risk, Metric } from './panels'
import './cockpit.css'
import { Desk } from './desk'
import { Pulse, ReviewQueue } from './pulse'
import { agenda } from './priorities'
import { PositionsMap } from './positionsMap'
import './navigation.css'
import './analystNote.css'
import { DataHealth, RomeClock } from './workspace'
import { saveIfCurrent, withArchiveLock } from './archiveWrite'
import { PeerDesk } from './peerDesk'
import './studio.css'
import './statementMap.css'
import { useVault, VaultDesk } from './vaultDesk'
import './vault.css'
import { AccountingDesk } from './accountingDesk'
import { FilingsDesk } from './filingsDesk'
import { Intelligence } from './intelligence'
import { PushDesk } from './pushDesk'
import { RiskLab } from './riskLab'
import { RiskProfiles } from './riskProfiles'
import { ControlDeck } from './controlDeck'
import { Bridge } from './bridge'
import { DeskLinks } from './deskLinks'
import { useForeground } from './foreground'
import { SessionPanel, SessionSummary, useSession } from './sessionDesk'
import { priceSummary } from './portfolioPrices'
import './meridian.css'
import { ChartDesk } from './chartDesk'
import { Navigator } from './navigator'
import { InvestmentDesk } from './investmentDesk'
import type { Brief } from './assistant'
import type { Destination } from './navigationIntent'
import './studio03.css'
import './macroStrip.css'
import './console.css'

const sections = [
  { name: 'Panoramica', icon: LayoutDashboard, hint: 'Patrimonio e priorità' },
  {
    name: 'Portafoglio',
    icon: BriefcaseBusiness,
    hint: 'Posizioni e confronti',
  },
  { name: 'Tesi', icon: FileText, hint: 'Dossier e revisioni' },
  { name: 'Rischio', icon: ShieldCheck, hint: 'Esposizioni e stress test' },
  { name: 'Macro', icon: Globe2, hint: 'Indicatori e calendario' },
  { name: 'Diario', icon: BookOpen, hint: 'Operazioni e risultati' },
  { name: 'Valutazioni', icon: ChartNoAxesCombined, hint: 'Modelli e scenari' },
  { name: 'Mercati', icon: Orbit, hint: 'Listini e opportunità' },
  { name: 'Analista', icon: Sparkles, hint: 'Comitato di analisi' },
  {
    name: 'Intelligence',
    icon: RadioTower,
    hint: 'Briefing, eventi e monitor',
  },
  { name: 'Contabilità', icon: Landmark, hint: 'Rendimenti e riconciliazione' },
  { name: 'Documenti', icon: Library, hint: 'Fonti primarie e note' },
  {
    name: 'Grafici',
    icon: ChartCandlestick,
    hint: 'TradingView e analisi tecnica',
  },
]
const pages = sections.map((s) => s.name)
const navigation = [0, 1, 10, 5, 7, 12, 9, 4, 11, 8, 2, 6, 3]
const groups: Record<number, string> = {
  0: 'Gestione',
  7: 'Ricerca',
  8: 'Strategia',
}
const mobilePages = [0, 1, 7, 8]
type Dialog =
  | 'Chiedi a Meridian'
  | 'Imprese e fossati'
  | 'Rotazioni'
  | 'Seduta'
  | 'Cerca'
  | 'Dati'
  | 'Dossier'
  | 'Operazione'
  | 'Avvisi'
  | 'Metodo'
  | 'Menu'
  | 'Qualità dei dati'
  | 'Sincronizzazione'
  | null
const localSource = document.querySelector('meta[name="local-import"]')?.getAttribute('content')
const storageKey = localSource ? 'meridian.private.v1' : webKey
let uninitialized = false
function initial(): Book {
  if (window.meridianArchive !== undefined)
    return readArchive(
      new TextDecoder().decode(Uint8Array.from(atob(window.meridianArchive), (c) => c.charCodeAt(0))),
    )
  const raw = localStorage.getItem(storageKey)
  if (raw !== null) return readArchive(raw)
  uninitialized = true
  if (localSource) {
    const text = new TextDecoder().decode(Uint8Array.from(atob(localSource), (c) => c.charCodeAt(0)))
    return makeBook(readCSV(text), exchange.value, exchange.date)
  }
  return sample()
}

function Launch() {
  const local = !!device || !!localSource || location.protocol === 'file:'
  const [book, ready] = useState<Book>()
  const [error, fail] = useState('')
  const [damaged, preserve] = useState<string>()
  const [attempt, retry] = useState(0)
  const [importing, edit] = useState(false)
  useEffect(() => {
    if (book) return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    let active = true
    fail('')
    preserve(undefined)
    void Promise.resolve()
      .then(() => (local ? initial() : startPortfolio(localStorage, controller.signal)))
      .then((next) => {
        if (active) ready(next ?? initial())
      })
      .catch((e) => {
        if (active) {
          let raw: string | null = null
          try {
            raw = localStorage.getItem(storageKey)
            if (raw !== null) readArchive(raw)
          } catch {
            if (raw !== null) preserve(raw)
          }
          fail(
            e instanceof SyntaxError || (e instanceof DOMException && !controller.signal.aborted)
              ? 'Archivio non leggibile o memoria piena. Non cancellare i dati del dispositivo.'
              : controller.signal.aborted || e instanceof TypeError
                ? 'Connessione non disponibile. Riapri Meridian online e riprova.'
                : e.message,
          )
        }
      })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [attempt, book, local])
  if (book) return <App first={book} />
  return (
    <main className="wrap launch">
      <Radar size={38} />
      <h1>Meridian</h1>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button className="primary" onClick={() => retry(attempt + 1)}>
            Riprova
          </button>
          {damaged !== undefined ? (
            <button className="secondary" onClick={() => saveFile('meridian-recupero.json', damaged)}>
              Esporta copia per il recupero
            </button>
          ) : (
            !local && (
              <button className="secondary" onClick={() => edit(true)}>
                Importa CSV
              </button>
            )
          )}
          {importing && (
            <Modal title="Importa CSV" onClose={() => edit(false)}>
              <DataForm
                importOnly
                fx={exchange}
                book={makeBook([], exchange.value, exchange.date, '', true)}
                commit={(next) => {
                  if (next.demo || !next.stocks.length) return
                  try {
                    const raw = localStorage.getItem(webKey)
                    if (raw !== null) {
                      if (!readArchive(raw).demo) throw Error()
                      localStorage.setItem('meridian.demo.backup', raw)
                    }
                    localStorage.setItem(webKey, JSON.stringify(next))
                    ready(next)
                  } catch {
                    edit(false)
                    fail('Importazione sospesa: archivio già presente o memoria non disponibile.')
                  }
                }}
              />
            </Modal>
          )}
        </>
      ) : (
        <p role="status">Apertura del portafoglio…</p>
      )}
    </main>
  )
}

function App({ first }: { first: Book }) {
  const [book, setBook] = useState(first),
    [page, setPage] = useState(location.hash === '#intelligence' ? 9 : 0)
  const [dialog, show] = useState<Dialog>(null),
    [symbol, setSymbol] = useState(''),
    [focus, setFocus] = useState<{ item: Equity; link?: string }>(),
    [link, setLink] = useState<string>()
  const [hidden, setHidden] = useState(false)
  const [problem, setProblem] = useState('')
  const saving = useRef(false)
  const dirtyThesis = useRef(false)
  const [lastBrief, rememberBrief] = useState<Brief>()
  useEffect(() => rememberBrief(undefined), [book])
  const [period, setPeriod] = useState('6M')
  const [charts, setCharts] = useState(true)
  const [chartId, selectChart] = useState<string>()
  const [compact, setCompact] = useState(false)
  const [marketTab, setMarketTab] = useState('Titoli')
  const [thesisRequest, requestTheses] = useState(0)
  const [marketVisit, setMarketVisit] = useState(0)
  const [manualJournal, setManualJournal] = useState(false)
  const [radarCodes, setRadarCodes] = useState<string[]>()
  const [shock, setShock] = useState<{ sector: string; move: number }>()
  const [valuation, setValuation] = useState<string>()
  const [macroKey, setMacroKey] = useState<string>()
  const [series, setSeries] = useState(() =>
      device || location.protocol === 'file:' ? ecb : savedSeries(ecb),
    ),
    [status, setStatus] = useState('Archivio locale')
  const [news, setNews] = useState(() =>
    device || location.protocol === 'file:' ? releases : savedNews(releases),
  )
  const [seriesChecks, setSeriesChecks] = useState<Check[]>([])
  const [pressChecks, setPressChecks] = useState<Check[]>([])
  const refreshing = useRef(false)
  const [access, setAccess] = useState(offline)
  const [privateOpening, allowOpening] = useState(false)
  const [accessIssue, setAccessIssue] = useState(false)
  const [accessAttempt, retryAccess] = useState(0)
  const [historyFailed, setHistoryFailed] = useState('')
  const [historyAttempt, retryHistory] = useState(0)
  const pendingPhotos = book.fromPhoto && !book.demo && (!book.activity || needsPhotoUpdate(book))
  useEffect(() => {
    if (!privateOpening || device || localSource || !pendingPhotos || dialog) return
    const controller = new AbortController()
    setHistoryFailed('')
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    addPhotoHistory(book, localStorage, signal)
      .then((next) => {
        if (!controller.signal.aborted) setBook(next)
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setHistoryFailed(
            error instanceof PhotoConflict
              ? error.message
              : 'Aggiornamento delle foto non riuscito. Archivio locale invariato.',
          )
      })
    return () => controller.abort()
  }, [book, privateOpening, historyAttempt, pendingPhotos, dialog])
  const feed = useQuotes(book, access.market)
  const radar = useForeground(
    privateOpening && !accessIssue && access.market && !device && !localSource && !book.demo,
  )
  const vault = useVault(
    book,
    !device && !localSource && (privateOpening || ['127.0.0.1', 'localhost'].includes(location.hostname)),
    !dialog && page === 0 && !saving.current,
    (next) => {
      if (feedIdentity(book.stocks) !== feedIdentity(next.stocks) || book.demo !== next.demo) feed.configure()
      setBook(next)
    },
  )
  const baseBook = useMemo(() => {
    if (feed.marked) return feed.marked
    if (book.demo) return book
    // The archive is still useful without any recent trades, but its daily
    // change is not a measurement of the current session.
    return {
      ...book,
      stocks: book.stocks.map((s) => ({
        ...s,
        change: undefined,
        dayEUR: undefined,
      })),
    }
  }, [feed.marked, book])
  const baseStats = useMemo(
    () => analyze(baseBook, feed.marked?.marks ?? (book.demo ? undefined : new Map())),
    [baseBook, feed.marked, book.demo],
  )
  const dollar = series.find((s) => s.key === 'EXR/D.USD.EUR.SP00.A' && s.unit === 'USD')?.points.at(-1)
  const verifiedDollar = seriesChecks.some(
    (c) => c.label === 'EUR/USD' && c.via !== 'Archivio' && c.date === dollar?.date,
  )
  const session = useSession(
    book,
    baseStats,
    feed,
    access.market && !accessIssue,
    access.eulerpool && !accessIssue,
    !accessIssue && (privateOpening || ['127.0.0.1', 'localhost'].includes(location.hostname)),
    access.six && !accessIssue,
    verifiedDollar ? dollar : undefined,
  )
  const visibleBook = session.valuation?.book ?? baseBook
  const stats = session.valuation?.stats ?? baseStats
  const prices = priceSummary(stats.rows)
  const partial =
    feed.requested && !session.valuation && !session.toggleMixed && feed.freshCount < stats.rows.length
  const marketFx = session.valuation ? session.valuation.usesFx && session.conversion : feed.marked && feed.fx
  const autoPrices = !book.demo && session.canActivate && !session.automatic && (
    <button className="auto-prices" onClick={session.activate}>
      <Radar size={15} />
      {feed.active ? 'Attiva chiusure automatiche' : 'Attiva prezzi automatici'}
    </button>
  )
  function chart(id: string) {
    selectChart(id || undefined)
    go(12)
  }
  function research(code?: string, tab = 'Radar') {
    go(7, tab)
    setRadarCodes(code === undefined ? undefined : [code])
  }
  function visit(dest: Destination, row?: Position) {
    if (dest === 'nessuna') return
    if (dest === 'seduta') return show('Seduta')
    if (dest === 'avvisi') return show('Avvisi')
    if (dest === 'quotazioni') return go(7, 'Quotazioni')
    if (dest === 'grafico') return chart(row?.id ?? '')
    if (dest === 'fondamentali' || dest === 'bilanci')
      return research(
        row ? (session.codes[row.id] ?? '') : undefined,
        dest === 'bilanci' ? 'Bilanci' : 'Radar',
      )
    if (dest === 'dossier' || dest === 'tesi') return row ? open(row) : go(2)
    if (dest === 'valutazione') return row ? estimate(row) : go(6)
    if (dest === 'documenti') setSymbol(row?.id ?? '')
    if (dest === 'orbite' || dest === 'panoramica') setCharts(dest === 'panoramica')
    go(
      {
        orbite: 0,
        panoramica: 0,
        portafoglio: 1,
        rischio: 3,
        macro: 4,
        diario: 5,
        comitato: 8,
        intelligence: 9,
        contabilita: 10,
        documenti: 11,
      }[dest],
    )
  }
  const chosen = stats.rows.find((s) => s.id === symbol)
  function go(i: number, tab = 'Mondo') {
    setPage(i)
    if (i !== 8) requestTheses(0)
    setManualJournal(false)
    setShock(undefined)
    setValuation(undefined)
    setMacroKey(undefined)
    setRadarCodes(undefined)
    if (i === 7) {
      setMarketTab(tab)
      setMarketVisit((v) => v + 1)
    }
    show(null)
    // Wait for the dialog to restore focus before positioning the new page on iOS.
    requestAnimationFrame(() => {
      const main = document.querySelector<HTMLElement>(`main[data-section="${i}"]`)
      if (!main || document.querySelector('dialog[open]')) return
      main.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    })
  }
  function open(s: Position) {
    setSymbol(s.id)
    show('Dossier')
  }
  function trade() {
    setSymbol('')
    show('Operazione')
  }
  function estimate(s: Position) {
    go(6)
    setValuation(s.id)
  }
  function search(position?: Position) {
    setLink(position?.id)
    show('Cerca')
  }
  function leaveDossier() {
    if (
      dirtyThesis.current &&
      !window.confirm('Uscire senza salvare la tesi? Annulla per tornare alla bozza.')
    )
      return false
    dirtyThesis.current = false
    return true
  }
  async function commit(next: Book) {
    if (saving.current) return
    saving.current = true
    let message = ''
    try {
      if (device)
        await device.postMessage({
          action: 'save',
          text: JSON.stringify(next),
        })
      else if (
        !(await withArchiveLock(storageKey, () =>
          saveIfCurrent(localStorage, storageKey, book, next, uninitialized && first === book),
        ))
      )
        message =
          'Archivio modificato in un’altra scheda. Salvataggio bloccato: copia le modifiche in corso e ricarica Meridian prima di riprovare.'
    } catch {
      message = 'Salvataggio non riuscito. Controlla la memoria del dispositivo prima di riprovare.'
    } finally {
      saving.current = false
    }
    setProblem(message)
    if (message) {
      window.alert(message)
      return
    }
    dirtyThesis.current = false
    if (dialog === 'Dati' && (next.demo || next.trades !== book.trades)) {
      radar.stop()
      feed.configure()
      if (vault.linked) vault.pause()
    }
    setBook(next)
    show(null)
    if (dialog === 'Dati') go(0)
    if (dialog === 'Operazione') {
      go(5)
      setManualJournal(true)
    }
  }
  async function refresh() {
    if (refreshing.current) return
    refreshing.current = true
    setStatus('Aggiornamento…')
    try {
      if (!device) {
        const results = await Promise.all([
          loadNews(news).then(({ data, checks }) => {
            setNews(data)
            setPressChecks(checks)
            return checks
          }),
          loadSeries(series, ({ data, checks }) => {
            setSeries(data)
            setSeriesChecks(checks)
          }).then(({ checks }) => checks),
        ])
        const archived = results.flat().filter((c) => c.via === 'Archivio').length
        const time = new Date().toLocaleTimeString('it-IT', {
          timeZone: 'Europe/Rome',
        })
        setStatus(
          `${time} Roma · ${8 - archived}/8 fonti verificate${archived ? ` · ${archived} in archivio` : ''}`,
        )
        return
      }
      const data = await deviceRefresh()
      const incoming: typeof ecb = Array.isArray(data.series) ? data.series : []
      const headlines: typeof releases = Array.isArray(data.news) ? data.news : []
      const updates = new Map(
        incoming.filter((item) => item?.points?.length > 1).map((item) => [item.key, item]),
      )
      const next = series.map((s) => updates.get(s.key) ?? s)
      const sources = new Set(headlines.map((n) => n.source))
      const nextNews = [...headlines, ...news.filter((n) => !sources.has(n.source))].sort((a, b) =>
        b.date.localeCompare(a.date),
      )
      const valid = series.every((s) => updates.has(s.key)) && sources.has('BCE') && sources.has('Fed')
      if (incoming.length) setSeries(next)
      setSeriesChecks(
        next.map((s) => ({
          label: s.name,
          date: s.points.at(-1)!.date,
          via: updates.has(s.key) ? 'Diretta' : 'Archivio',
        })),
      )
      if (headlines.length) setNews(nextNews)
      const time = new Date().toLocaleTimeString('it-IT', {
        timeZone: 'Europe/Rome',
      })
      const changed =
        JSON.stringify(series) !== JSON.stringify(next) || JSON.stringify(news) !== JSON.stringify(nextNews)
      setStatus(
        valid
          ? `Controllo ${time} (Roma) · ${changed ? 'dati aggiornati' : 'nessuna variazione'}`
          : 'Aggiornamento parziale · verifica le date',
      )
    } catch {
      setStatus('Fonti non raggiungibili · mantenuti i dati già disponibili')
    } finally {
      refreshing.current = false
    }
  }
  const backgroundRefresh = useEffectEvent(() => {
    if (status !== 'Aggiornamento…') void refresh()
  })
  useEffect(() => {
    if (location.protocol === 'file:') return
    let checked = 0
    let current: AbortController | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let failures = 0
    const update = () => {
      if (document.hidden || !navigator.onLine || current) return
      clearTimeout(retry)
      const controller = (current = new AbortController())
      void fetch('/api/market', {
        cache: 'no-store',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
      })
        .then((r) => {
          if (controller.signal.aborted) return
          if (r.status >= 400 && r.status < 500 && r.status !== 408) failures = 3
          if ([401, 403].includes(r.status) || r.redirected) {
            allowOpening(false)
            setAccess(offline)
            failures = 3
            throw Error()
          }
          if (!r.ok || !r.headers.get('content-type')?.includes('application/json')) throw Error()
          return r.json()
        })
        .then((a) => {
          if (controller.signal.aborted) return
          if (typeof a?.market !== 'boolean') throw Error()
          failures = 0
          setAccessIssue(false)
          allowOpening(a.privateOpening === true && a.preview !== true)
          setAccess({
            market: a.market === true,
            eulerpool: a.eulerpool === true,
            ai: a.ai === true,
            institutional: a.institutional === true,
            lseg: a.lseg === true,
            six: a.six === true,
            capitalIq: a.capitalIq === true,
            calendar: a.calendar === true,
          })
        })
        .catch(() => {
          if (controller.signal.aborted) return
          // A failed status refresh is not evidence of credential revocation.
          // Do not tear down working price streams during a transient outage.
          setAccessIssue(true)
          if (failures < 3) retry = setTimeout(update, [3000, 10000, 30000][failures++])
        })
        .finally(() => {
          current = undefined
        })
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
      current?.abort()
      clearTimeout(retry)
      clearInterval(timer)
      window.removeEventListener('online', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [accessAttempt])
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
  const day = today()
  const openBriefing = useEffectEvent((event: MessageEvent) => {
    if (event.data === 'open-intelligence' && !dialog && page === 0) go(9)
  })
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.addEventListener('message', openBriefing)
    return () => navigator.serviceWorker.removeEventListener('message', openBriefing)
  }, [])
  const plan = useMemo(() => agenda(stats.rows, book.theses, day), [stats, book.theses, day])
  const count = plan.active
  const view = { book: visibleBook, stats, open },
    props = { book, commit }
  const overview = page === 0 && charts
  const links = (
    <DeskLinks page={page} go={go} web={!device && location.protocol !== 'file:'} holdings={!!stats.nav} />
  )
  const indicators = (
    <MacroStrip
      series={series}
      checks={seriesChecks}
      go={(key) => {
        go(4)
        setMacroKey(key)
      }}
    />
  )
  return (
    <div className={`studio${compact ? ' rail-closed' : ''}`} data-desk={page}>
      <header>
        <div className="wrap top">
          <div className="studio-nav">
            <button className="brand" onClick={() => go(0)} aria-label="Meridian">
              <svg viewBox="0 0 40 36" aria-hidden="true">
                <defs>
                  <linearGradient id="crest" x2="0.9" y2="1">
                    <stop stopColor="#96ffec" />
                    <stop offset=".55" stopColor="#53e8db" />
                    <stop offset="1" stopColor="#428fff" />
                  </linearGradient>
                </defs>
                <path
                  fill="url(#crest)"
                  d="M0 31 11 5H18L7 31ZM11 31 22 5H29L18 31ZM22 31l9-21 9 21h-7l-2-5-2 5Z"
                />
              </svg>
              <span>Meridian</span>
            </button>
            <nav aria-label="Sezioni principali">
              {navigation.map((i) => {
                const Icon = sections[i].icon
                return (
                  <Fragment key={i}>
                    {groups[i] && <span className="nav-group">{groups[i]}</span>}
                    <button
                      aria-label={pages[i]}
                      title={pages[i]}
                      data-mobile={mobilePages.includes(i)}
                      aria-current={page === i ? 'page' : undefined}
                      className={page === i ? 'active' : ''}
                      onClick={() => go(i)}
                    >
                      <Icon size={18} />
                      <span>{pages[i]}</span>
                      {i === 2 && count > 0 && <b>{count}</b>}
                    </button>
                  </Fragment>
                )
              })}
              <button
                className={'more ' + (!mobilePages.includes(page) ? 'active' : '')}
                onClick={() => show('Menu')}
              >
                <LayoutDashboard />
                Menu
              </button>
            </nav>
            <div className="studio-bottom">
              <button onClick={() => go(7, 'Fonti')} title="Fonti di mercato" aria-label="Fonti di mercato">
                <Database size={17} />
                <span>Fonti di mercato</span>
              </button>
              <button onClick={() => show('Dati')} title="Gestione archivio" aria-label="Gestione archivio">
                <BriefcaseBusiness size={18} />
                <span>
                  {book.demo ? 'Portafoglio demo' : 'Il mio portafoglio'}
                  <small>{stats.rows.length} titoli · EUR</small>
                </span>
                <ChevronDown size={15} />
              </button>
            </div>
          </div>
          <div className="tools">
            <button
              className="icon rail-toggle"
              onClick={() => setCompact(!compact)}
              aria-label={compact ? 'Espandi menu' : 'Riduci menu'}
            >
              {compact ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            </button>
            <button className="search" onClick={() => search()} aria-label="Cerca">
              <Search size={16} />
              <span>
                Cerca titoli<span>, pagine e strumenti</span>
              </span>
              <kbd>⌘ K</kbd>
            </button>
            <RomeClock />
            <button
              className="icon data-health"
              aria-label="Chiedi a Meridian"
              title="Chiedi a Meridian"
              onClick={() => show('Chiedi a Meridian')}
            >
              <Sparkles size={18} />
              <span>Chiedi</span>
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
      {!overview && page !== 1 && indicators}
      {accessIssue && (
        <div className="wrap sub-error" role="status">
          Stato dei servizi non verificato. Controlla rete e accesso all’app.
          <button className="text-button" onClick={() => retryAccess((n) => n + 1)}>
            Riprova
          </button>
        </div>
      )}
      {vault.active && vault.attention && (
        <div className="wrap sub-error" role="status">
          {vault.message}{' '}
          <button className="text-button" onClick={() => show('Sincronizzazione')}>
            Confronta le copie
          </button>
        </div>
      )}
      {(radar.selection || radar.message) && (
        <div className="wrap radar-status" role="status">
          <button onClick={() => go(9)}>
            <RadioTower size={16} />
            {radar.selection
              ? radar.running
                ? 'Radar · verifica in corso'
                : `Radar · ${radar.selection.length} titoli · in primo piano`
              : radar.message}
          </button>
          <button onClick={radar.stop}>{radar.selection ? 'Interrompi' : 'Chiudi'}</button>
        </div>
      )}
      {privateOpening && !device && !localSource && (
        <div className="wrap" hidden={accessIssue}>
          <SubscriptionMonitor feed={feed} size={book.stocks.length} prices={() => go(7, 'Quotazioni')} />
        </div>
      )}
      <main className="wrap" key={page} data-section={page} tabIndex={-1} aria-label={pages[page]}>
        <div className="page-heading">
          <div className="title">
            <h1>{pages[page]}</h1>
            <span className="section-hint">{sections[page].hint}</span>
            <button className={'book ' + (book.demo ? 'demo' : '')} onClick={() => show('Dati')}>
              <span />
              {book.demo ? 'Portafoglio demo' : 'Il mio portafoglio'}
              <ChevronDown size={13} />
            </button>
          </div>
          <div className="actions">
            {page === 0 && (
              <div className="view-toggle" role="group" aria-label="Vista panoramica">
                <button aria-pressed={charts} onClick={() => setCharts(true)}>
                  <ChartNoAxesCombined size={16} />
                  Sintesi
                </button>
                <button aria-pressed={!charts} onClick={() => setCharts(false)}>
                  <Orbit size={16} />
                  Orbite
                </button>
              </div>
            )}
            <button className="secondary" onClick={() => show('Dati')}>
              <Database />
              Dati
            </button>
            <button className="primary" onClick={trade} aria-label="Operazione">
              <Plus /> Operazione
            </button>
          </div>
        </div>
        {page !== 1 && links}
        {problem && (
          <p role="alert" className="error">
            {problem}
          </p>
        )}
        {historyFailed && pendingPhotos && (
          <p role="alert" className="amber">
            {historyFailed}{' '}
            <button className="text-button" onClick={() => retryHistory((n) => n + 1)}>
              Riprova
            </button>
          </p>
        )}
        {book.fromPhoto &&
          !book.quoteDate &&
          !session.valuation &&
          !feed.marked &&
          (page === 0 || page === 1) && (
            <details className="origin-note">
              <summary>Da foto · prezzi senza data, non in tempo reale</summary>
              Verifica sedi e valute: le due quotazioni in USD sono presunte. Cambio BCE del{' '}
              {dateLabel(book.fxDate)}. Usa Dati → Quotazioni per registrare una rilevazione datata.
            </details>
          )}
        {!book.demo &&
          access.market &&
          !feed.active &&
          ((page === 0 && !overview) || (page <= 1 && feed.blocked.length > 0) || feed.changed) && (
            <button className="feed-note" onClick={() => go(7, 'Quotazioni')}>
              <Radar size={15} />
              {feed.blocked.length
                ? `Flusso sospeso · verifica ISIN e valuta in Quotazioni: ${feed.blocked.join(', ')}`
                : feed.changed
                  ? 'Codici aggiornati · Riconferma le quotazioni'
                  : 'Attiva quotazioni e tempo reale · Verifica copertura EODHD'}
            </button>
          )}
        {session.valuation || session.automatic ? (
          <button className="feed-note" onClick={() => show('Seduta')}>
            <Radar size={15} />
            {session.busy
              ? 'Verifica prezzi…'
              : session.paused
                ? 'Recupero sospeso · controlla Seduta'
                : session.valuation
                  ? `${prices.label} · ${prices.detail}`
                  : feed.label}
            {session.valuation?.usesFx &&
              session.closingFx &&
              ` · EUR/USD ${session.closingFx.source} ${dateLabel(session.closingFx.date)}`}
          </button>
        ) : (
          feed.active && (
            <button className="feed-note" onClick={() => go(7, 'Quotazioni')}>
              <Radar size={15} />
              {feed.label}
              {feed.live.running
                ? feed.live.error
                  ? ' · Diretta sospesa'
                  : Object.values(feed.live.status).some((status) => status !== 'Connesso')
                    ? ' · Verifica canali'
                    : !feed.live.ticks.length
                      ? ' · In attesa di scambi'
                      : feed.live.ticks.every((q) => q.session !== 'open')
                        ? ' · Scambi fuori seduta'
                        : ''
                : ' · Attiva intraday automatico'}
              {feed.message ? ' · Verifica fonte' : ''}
              {!feed.marked && !feed.busy
                ? ' · Feed incompleto o non valido: controlla Mercati → Quotazioni'
                : ''}
            </button>
          )
        )}
        {(page === 1 || (page === 0 && !charts)) && autoPrices}
        {(page === 0 || page === 1) && (session.missingPrices.length > 0 || session.estimates.length > 0) && (
          <div className="price-gaps">
            <button onClick={() => show('Seduta')}>
              {session.toggleMixed &&
                !session.previewing &&
                `${stats.rows.length - session.missingPrices.length - session.estimates.length}/${stats.rows.length} prezzi verificati · `}
              {session.estimates.length > 0 && (
                <>
                  {prices.estimated ? 'Stima' : 'Stima disponibile'} da ultimo scambio Euronext:{' '}
                  {session.estimates
                    .slice(0, 2)
                    .map(
                      (s) =>
                        `${s.symbol} ${new Date(s.marketMark!.timestamp).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })}`,
                    )
                    .join(', ')}{' '}
                  Roma
                  {session.estimates.length > 2 && ` e altri ${session.estimates.length - 2}`} ·{' '}
                </>
              )}
              {session.missingPrices.length > 0 && (
                <>
                  Prezzi di archivio:{' '}
                  {session.missingPrices
                    .slice(0, 3)
                    .map((s) => session.codes[s.id] || s.id)
                    .join(', ')}
                  {session.missingPrices.length > 3 && ` e altri ${session.missingPrices.length - 3}`} ·{' '}
                </>
              )}
              Dettagli ↗
            </button>
            {session.toggleMixed && (
              <button onClick={session.toggleMixed}>
                {session.previewing
                  ? feed.active?.allowLocal
                    ? 'Escludi ultimi scambi'
                    : 'Torna all’archivio'
                  : 'Mostra stima mista per questa sessione'}
              </button>
            )}
          </div>
        )}
        {partial && (page === 0 || page === 1) && (
          <section className="panel pad fresh-summary">
            <div>
              <b>
                Valore coperto entro 15 min · {feed.freshCount}/{stats.rows.length}
                {feed.coverage && !hidden && ` · ${fmt(feed.coverage.weight, 1)}% del valore di archivio`}
              </b>
              <small>
                Controvalore parziale.{' '}
                {feed.marked
                  ? 'La stima mista include anche posizioni di archivio.'
                  : 'I valori sotto sono di archivio, non intraday.'}
              </small>
            </div>
            <strong>{hidden ? '••••' : feed.subtotal !== null ? eur(feed.subtotal) : '—'}</strong>
          </section>
        )}
        {page === 0 && (
          <>
            {charts && (
              <Bridge
                {...{ book, stats, feed, vault, hidden, go, open }}
                autoPrices={autoPrices}
                session={session}
                ask={() => show('Chiedi a Meridian')}
                showSession={() => show('Seduta')}
                chart={chart}
                alerts={count}
                services={access}
                toggle={() => setHidden(!hidden)}
                quality={() => show('Qualità dei dati')}
                sync={() => show('Sincronizzazione')}
                macro={status}
              />
            )}
            {charts && indicators}
            {charts && (
              <details className="bridge-coverage">
                <summary>Copertura per valore · prezzi, tesi e modelli</summary>
                <ControlDeck
                  book={book}
                  stats={stats}
                  feed={feed}
                  go={go}
                  showVault={() => show('Sincronizzazione')}
                  vault={vault}
                  hidden={hidden}
                />
              </details>
            )}
            {charts && (
              <details className="home-fold">
                <summary>Priorità e avvisi</summary>
                <Pulse
                  stats={session.stats}
                  plan={plan}
                  hidden={hidden}
                  open={open}
                  reviews={() => show('Avvisi')}
                  stress={(sector) => {
                    go(3)
                    setShock({ sector, move: -10 })
                  }}
                  source={
                    access.eulerpool
                      ? 'Europa · Eulerpool'
                      : access.market
                        ? 'Listini · EODHD'
                        : book.demo
                          ? 'Simulazione'
                          : 'Fonti di mercato'
                  }
                  discover={() =>
                    go(
                      7,
                      access.eulerpool ? 'Eulerpool' : access.market || book.demo ? 'Opportunità' : 'Fonti',
                    )
                  }
                />
              </details>
            )}
            {!charts && (
              <Desk
                book={book}
                stats={session.stats}
                hidden={hidden}
                toggle={() => setHidden(!hidden)}
                open={open}
                stress={(sector, move) => {
                  go(3)
                  setShock({ sector, move })
                }}
                estimate={estimate}
                macro={() => go(4)}
                analyst={() => go(8)}
                radarDemo={book.demo && !access.market && !access.eulerpool}
                session={session}
                showSession={() => show('Seduta')}
                chart={chart}
                radar={(selected, peer) => {
                  go(7, 'Radar')
                  const ticker = (s: Position) => feed.mapping[s.id]
                  setRadarCodes(peer ? [ticker(selected), ticker(peer)] : [ticker(selected)])
                }}
                trade={(s) => {
                  setSymbol(s.id)
                  show('Operazione')
                }}
              />
            )}
            {charts && (
              <details className="home-fold">
                <summary>Andamento e allocazione</summary>
                <div className="dashboard">
                  <PortfolioChart
                    key={book.demo ? 'demo' : 'own'}
                    book={book}
                    stats={stats}
                    period={period}
                    setPeriod={setPeriod}
                    hidden={hidden}
                    open={open}
                    toggle={() => setHidden(!hidden)}
                  />
                  <Allocation rows={stats.rows} open={open} />
                </div>
              </details>
            )}
            {charts && !hidden && (
              <details className="home-fold">
                <summary>Posizioni e contributi</summary>
                <div className="dashboard lower">
                  <Positions {...view} session={session} more={() => go(1)} />
                  <Drivers {...view} stats={session.stats} />
                </div>
              </details>
            )}
          </>
        )}
        {stats.rows.length > 0 && [2, 3, 8].includes(page) && (
          <button className="ma-launch" onClick={() => show('Chiedi a Meridian')}>
            <Sparkles size={17} />
            {page === 2
              ? 'Prepara le tesi dai bilanci'
              : page === 3
                ? 'Simula il rischio dai dati storici'
                : 'Analizza il portafoglio con Meridian'}
            <ArrowUpRight size={16} />
          </button>
        )}
        {(page === 1 || page === 8) && (
          <div className="iv-modes">
            {!book.demo && stats.rows.length > 0 && (
              <button onClick={() => show('Imprese e fossati')}>
                <Sparkles size={16} />
                Imprese e fossati
              </button>
            )}
            <button onClick={() => show('Rotazioni')}>
              <Radar size={16} />
              Rotazioni Europa / USA
            </button>
          </div>
        )}
        {page === 1 && (
          <>
            <PositionsMap {...{ stats, session, open, hidden }} showSession={() => show('Seduta')} />
            <div className="panel metrics">
              <Metric
                name={
                  book.demo
                    ? 'Controvalore'
                    : session.valuation
                      ? `Controvalore · ${prices.label}`
                      : !feed.marked
                        ? 'Controvalore di archivio'
                        : partial
                          ? 'Stima mista'
                          : 'Controvalore intraday'
                }
                value={hidden ? '••••' : eur(stats.nav)}
              />
              <Metric name="Carico a cambi costanti" value={hidden ? '••••' : eur(stats.basis)} />
              <Metric
                name="P/L dal carico"
                value={hidden ? '••••' : <span className={tone(stats.pl)}>{signed(stats.pl)} €</span>}
              />
              <Metric
                name="Seduta"
                value={
                  <button onClick={() => show('Seduta')}>
                    <SessionSummary session={session} hidden={hidden} />
                  </button>
                }
              />
            </div>
            {links}
            {book.activity && (
              <button className="feed-note" onClick={() => go(5)}>
                <BookOpen size={16} /> Diario · {book.activity.closed.length} posizioni chiuse
              </button>
            )}
            <PeerDesk {...view} />
            <Positions {...view} session={session} />
            {indicators}
          </>
        )}
        {page === 2 && <ThesisList {...view} />}
        {page === 3 && (
          <>
            <Risk {...view} initial={shock} />
            <RiskLab book={visibleBook} />
            <RiskProfiles book={book} rows={stats.rows} commit={commit} />
          </>
        )}
        {page === 4 && (
          <Macro
            {...{ series, refresh, status, stats, news }}
            checks={[...seriesChecks, ...pressChecks]}
            macroKey={macroKey}
            setMacroKey={setMacroKey}
            economic={access.market}
            calendar={access.calendar}
          />
        )}
        {page === 5 && <Journal book={book} trade={trade} manual={manualJournal} />}
        {page === 6 && <Research key={valuation} {...props} rows={stats.rows} initial={valuation} />}
        {page === 7 && (
          <Markets
            initialTab={marketTab}
            visit={marketVisit}
            radarCodes={radarCodes}
            book={book}
            feed={feed}
            services={access}
            commit={commit}
            focus={focus}
            search={search}
            clear={() => setFocus(undefined)}
          />
        )}
        {page === 8 && (
          <Analyst
            codes={session.codes}
            {...{
              book: visibleBook,
              archive: book,
              thesisRequest,
              stats,
              series,
              news,
              open,
            }}
            feeds={accessIssue ? offline : access}
            enabled={access.ai && !accessIssue}
          />
        )}
        {page === 9 && (
          <Intelligence
            {...view}
            session={session}
            hidden={hidden}
            showSession={() => show('Seduta')}
            go={go}
            online={vault.available}
            radar={privateOpening && access.market ? radar : undefined}
          >
            {vault.available && !book.demo && <PushDesk />}
          </Intelligence>
        )}
        {page === 10 && <AccountingDesk book={book} onChange={commit} />}
        {page === 11 && (
          <FilingsDesk
            book={book}
            onChange={commit}
            initial={symbol}
            openDossier={(id) => {
              const row = stats.rows.find((s) => s.id === id)
              if (row) open(row)
            }}
          />
        )}
        {page === 12 && (
          <ChartDesk
            key={chartId}
            rows={stats.rows}
            mapping={Object.fromEntries(
              Object.entries(feed.mapping).map(([id, code]) => [id, feed.blocked.includes(code) ? '' : code]),
            )}
            id={chartId ?? stats.rows[0]?.id ?? ''}
            select={selectChart}
            market={!book.demo && access.market && !accessIssue}
            ai={access.ai && !accessIssue}
          />
        )}
        <footer>
          <button onClick={() => show('Metodo')}>
            <ShieldCheck size={14} />{' '}
            {book.demo ? 'Demo · azioni simulate' : session.valuation ? prices.detail : feed.label} ·{' '}
            {vault.active ? 'Sincronizzazione attiva' : 'Archivio locale'}
          </button>
          <button onClick={() => show('Dati')}>
            EUR/USD {fmt(visibleBook.fx, 4)} · {marketFx ? 'EODHD intraday' : dateLabel(visibleBook.fxDate)}{' '}
            <ArrowUpRight size={13} />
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
          onClose={() => {
            if (leaveDossier()) show(null)
          }}
        >
          {(dialog === 'Chiedi a Meridian' || dialog === 'Imprese e fossati' || dialog === 'Rotazioni') && (
            <Navigator
              initialStudy={
                dialog === 'Imprese e fossati' ? 'companies' : dialog === 'Rotazioni' ? 'rotation' : undefined
              }
              codes={session.codes}
              initial={
                page === 2
                  ? 'theses'
                  : page === 3
                    ? 'risk'
                    : page === 7 && marketTab === 'Bilanci'
                      ? 'accounts'
                      : 'complete'
              }
              book={book}
              last={lastBrief}
              remember={rememberBrief}
              commit={commit}
              feeds={accessIssue ? offline : access}
              session={session}
              rows={stats.rows}
              ai={access.ai && !accessIssue}
              visit={visit}
              onTheses={() => {
                requestTheses((n) => n + 1)
                go(8)
              }}
            />
          )}
          {dialog === 'Seduta' && (
            <SessionPanel
              session={session}
              hidden={hidden}
              chart={chart}
              research={research}
              europe={() => go(7, 'Europa')}
              configure={() => go(7, access.market ? 'Quotazioni' : 'Fonti')}
            />
          )}
          {dialog === 'Dossier' && chosen && session.codes[chosen.id] && !book.demo && (
            <InvestmentDesk
              services={accessIssue ? offline : access}
              targets={[{ code: session.codes[chosen.id], isin: chosen.isin }]}
            />
          )}
          {dialog === 'Dossier' && chosen && session.codes[chosen.id] && !book.demo && (
            <button
              className="secondary vault-link"
              onClick={() => {
                if (leaveDossier()) research(session.codes[chosen.id])
              }}
            >
              <Radar size={17} />
              Storico e bilanci · {chosen.symbol}
            </button>
          )}
          {dialog === 'Dossier' && chosen && (
            <button
              className="secondary vault-link"
              onClick={() => {
                if (leaveDossier()) chart(chosen.id)
              }}
            >
              <ChartCandlestick size={17} />
              Grafico e analisi tecnica · {chosen.symbol}
            </button>
          )}
          {dialog === 'Dossier' && chosen && (
            <Dossier
              {...props}
              services={access}
              expanded={page === 8 || page === 2}
              s={chosen}
              dirty={dirtyThesis}
              documents={() => {
                if (leaveDossier()) go(11)
              }}
              trade={() => {
                if (leaveDossier()) show('Operazione')
              }}
              research={() => {
                if (leaveDossier()) search(book.demo ? undefined : chosen)
              }}
            />
          )}
          {dialog === 'Dati' && (
            <>
              {vault.available && (
                <button className="vault-link secondary" onClick={() => show('Sincronizzazione')}>
                  <Cloud /> {vault.active ? 'Sincronizzazione e versioni' : 'Collega Mac e iPhone'}
                </button>
              )}
              <DataForm {...props} privateOpening={privateOpening} fx={series[0].points.at(-1)!} />
            </>
          )}
          {dialog === 'Sincronizzazione' && <VaultDesk vault={vault} book={book} />}
          {dialog === 'Operazione' && <TradeForm {...props} initial={chosen?.id} />}
          {dialog === 'Avvisi' && (
            <>
              <button className="secondary vault-link" onClick={() => go(9)}>
                <RadioTower />
                Apri Intelligence
              </button>
              <ReviewQueue plan={plan} open={open} />
            </>
          )}
          {dialog === 'Qualità dei dati' && (
            <DataHealth
              {...view}
              stats={session.stats}
              feed={feed}
              go={go}
              estimate={estimate}
              data={() => show('Dati')}
            />
          )}
          {dialog === 'Menu' && (
            <div className="section-launcher">
              {sections.map(({ name, icon: Icon, hint }, i) => (
                <button
                  key={name}
                  onClick={() => go(i)}
                  aria-label={name}
                  aria-current={i === page ? 'page' : undefined}
                >
                  <Icon size={21} />
                  <span>
                    {name}
                    <small>{hint}</small>
                  </span>
                </button>
              ))}
              <button onClick={() => go(7, 'Fonti')}>
                <Database size={21} />
                Fonti di mercato
              </button>
              <button onClick={() => show('Dati')}>
                <BriefcaseBusiness size={21} />
                Gestione archivio
              </button>
            </div>
          )}
          {dialog === 'Cerca' && (
            <Finder
              rows={stats.rows}
              pages={pages}
              tools={[
                { name: 'Seduta', run: () => show('Seduta') },
                {
                  name: 'Chiedi a Meridian',
                  run: () => show('Chiedi a Meridian'),
                },
                { name: 'TradingView', run: () => go(12) },
                ...['Opportunità', 'Bilanci', 'Radar', 'Quotazioni', 'Mondo', 'Fonti'].map((name) => ({
                  name,
                  run: () => go(7, name),
                })),
                {
                  name: 'Qualità dei dati',
                  run: () => show('Qualità dei dati'),
                },
                {
                  name: 'Sincronizzazione e versioni',
                  run: () => show('Sincronizzazione'),
                },
                { name: 'Agenda tesi', run: () => show('Avvisi') },
                { name: 'Operazione', run: trade },
                { name: 'Dati', run: () => show('Dati') },
              ]}
              go={go}
              open={open}
              linkTo={stats.rows.find((s) => s.id === link)}
              choose={(item) => {
                setFocus({ item, link })
                go(7, 'Titoli')
              }}
            />
          )}
          {dialog === 'Metodo' && (
            <div className="method">
              <p>
                <b>Meridian · Holding</b> · Versione del browser. Se una scheda è rimasta aperta durante la
                pubblicazione, salva le bozze prima di ricaricare.
              </p>
              <p>
                <b>Portafoglio.</b>{' '}
                {book.demo
                  ? 'Esempio simulato: dati, grafici, indice e tesi sono illustrativi.'
                  : 'In Mercati → Quotazioni verifica fonte, data, valuta e codici. Solo gli scambi Cboe recenti sono indicati come diretta. Gli altri prezzi sono differiti, di chiusura o locali.'}{' '}
                Il valore comprende i soli titoli aperti, non la liquidità. Le variazioni di seduta sono
                distinte dal risultato rispetto al costo medio.
              </p>
              <p>
                <b>Cambio.</b> 1 EUR = {fmt(visibleBook.fx, 4)} USD · {dateLabel(visibleBook.fxDate)}
                {marketFx
                  ? ' · EODHD intraday'
                  : session.valuation?.usesFx
                    ? ` · ${session.closingFx?.source}`
                    : ' · registro'}
                . Carico e quotazione convertiti allo stesso cambio. Il risultato non include la variazione
                del dollaro dalla data di acquisto.
              </p>
              <p>
                <b>Macro.</b> Serie BCE, ciascuna con una data propria, e comunicati BCE e Fed. Le variazioni
                sono calcolate sulla rilevazione precedente, non necessariamente ieri. Sul web le fonti
                pubbliche si aggiornano all’apertura e ogni 15 minuti in primo piano. Per le statistiche
                mancanti il browser può contattare direttamente BCE ed Eurostat senza inviare credenziali o
                portafoglio. Il pacchetto offline include un archivio statico.
              </p>
              <p>
                <b>Archivio.</b>{' '}
                {device
                  ? 'I dati restano nel contenitore dell’app, protetti dal blocco del dispositivo. Aggiorna contatta soltanto le fonti pubbliche BCE e Fed.'
                  : 'I dati sono salvati senza cifratura in questo profilo del browser. Non usare un dispositivo condiviso. Il file offline personalizzato conserva anche le posizioni iniziali.'}{' '}
                Le registrazioni non vengono inviate a intermediari.
                {privateOpening &&
                  ' La copia iniziale delle foto è conservata tra i file riservati dell’app. Prima di condividere Meridian o renderla pubblica, rimuovi la copia dal servizio.'}
              </p>
              {location.protocol !== 'file:' && (
                <>
                  <p>
                    <b>Servizi online.</b> In Mercati → Fonti trovi le licenze, le credenziali configurate e
                    una richiesta di prova scaricabile. I servizi possono avere costi. L’analista esterno
                    riceve solo quanto approvi prima dell’invio.
                  </p>
                  <p>
                    <b>iPhone.</b> In Safari scegli Condividi → Aggiungi alla schermata Home → Apri come app
                    web. Da Dati → Collega Mac e iPhone puoi sincronizzare l’archivio nel database privato.
                    Finché non lo attivi su ogni dispositivo gli archivi restano separati.
                  </p>
                  <button className="secondary" onClick={() => go(7, 'Fonti')}>
                    Dati Premium
                  </button>
                  <button className="secondary" onClick={() => location.reload()}>
                    Ricarica l’app
                  </button>
                </>
              )}
              <button className="secondary" onClick={() => show('Dati')}>
                Gestisci dati e cambio <ChevronRight />
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Launch />)
if (import.meta.env.PROD && !localSource && location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}
