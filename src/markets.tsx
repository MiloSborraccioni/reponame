import { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { ArrowUpRight, Bookmark, CalendarDays, ChartColumnBig, Search } from 'lucide-react'
import { dateLabel, fmt, stockKey, today, type Book } from './book'
import {
  reportingCurrency,
  statementIssuer,
  validCode,
  venues,
  type Candidate,
  type EconomicEvent,
  type Period,
  type Report,
} from './market'
import { FeedPanel, type Quotes } from './quotes'
import { marketData } from './marketData'
import { Instruments, type ExploreProps } from './instruments'
import { Sources } from './sources'
import { MarketRadar } from './radar'
import { Sectors } from './investmentDesk'
import { Intraday, IntradayContext } from './intraday'
import { MarketTransit } from './marketTransit'
import { EuropeBoard } from './europeBoard'
import { FinancialLens } from './financialLens'
import { FiscalTimeline, fiscalWindow, GrowthStrip } from './fiscalTimeline'
import { financialSeries, latestIntervalDays } from './financialMetrics'
import { AnalystNote } from './analystNote'
import { statementNote } from './statementNote'
import { eventNote } from './marketNotes'
import { TickerField } from './tickerField'
import { Atlas } from './atlas'
import { MilanList } from './milanBoard'
import { Opportunities } from './opportunityBoard'
import type { Strategy } from './opportunities'
import { ReportCheck } from './reportCheck'
import { counterpart, type Pair } from './reconciliation'
import { StatementMap } from './statementMap'
import { savedCodes } from './market'
import { emptyTrial, EulerTrial, type Trial } from './eulerTrial'
import { canRecover, prioritizedReport, screenPriority } from './sourcePriority'
import { Modal } from './forms'
import type { Equity } from '../server/directory'
import type { Services } from './procurement'
import './markets.css'

const demo: Candidate[] = [
  ['NOVA', 'Nova Industriale', 'Industria', 54, 5, 3.1, 3.4, 29],
  ['ARCO', 'Arco Sistemi', 'Tecnologia', 122, 3.2, 6.4, 0, 23],
  ['LUME', 'Lume Reti', 'Servizi', 18, 1.5, -1.3, 4.5, 17],
  ['ALBA', 'Alba Medical', 'Salute', 45, 2.2, -3.5, 1.4, 12],
  ['RIVA', 'Riva Consumi', 'Consumi', 33, 1.7, 2.2, 2.6, 8],
].map(([code, name, sector, price, eps, week, yieldPct, cap], index) => ({
  code: `${code}.MI`,
  // Reserved ZZ identifiers for the isolated simulation only.
  isin: ['ZZ0000000008', 'ZZ0000000016', 'ZZ0000000024', 'ZZ0000000032', 'ZZ0000000040'][index],
  name: String(name),
  sector: String(sector),
  price: +price,
  eps: +eps,
  week: +week,
  yieldPct: +yieldPct,
  cap: +cap * 1e9,
  date: '2025-12-31',
}))
function exampleReport(s: Candidate): Report {
  function series(quarter: boolean) {
    return Array.from({ length: 6 }, (_, i) => {
      const year = 2025 - (quarter ? Math.floor(i / 4) : i)
      const date = `${year}-${quarter ? ['12-31', '09-30', '06-30', '03-31'][i % 4] : '12-31'}`
      const scale = s.cap / (1 + i * 0.035)
      const revenue = scale / (quarter ? 8 : 2)
      return {
        date,
        currency: 'EUR',
        revenue,
        income: revenue * 0.09,
        operating: revenue * 0.15,
        assets: scale * 0.8,
        equity: scale * 0.35,
        netDebt: scale * 0.08,
        operatingCash: revenue * 0.12,
        fcf: revenue * (s.code === 'LUME.MI' ? 0.03 : 0.07),
        filed: null,
      }
    })
  }
  return {
    code: s.code,
    isin: s.isin,
    exchange: 'MI',
    name: s.name,
    asOf: s.date,
    pe: s.price / s.eps!,
    margin: 15,
    roe: 12.9,
    growth: 14,
    quarterly: series(true),
    yearly: series(false),
  }
}
const value = (n: number | null, suffix = '') => (n === null ? '—' : fmt(n, 2) + suffix)
const measures: Partial<Record<keyof Period, string>> = {
  revenue: 'Ricavi',
  operating: 'Utile operativo',
  income: 'Risultato netto',
  assets: 'Attivo',
  equity: 'Patrimonio netto',
  netDebt: 'Debito netto',
  operatingCash: 'Flusso operativo',
  fcf: 'Free cash flow',
}
function Statements({
  data,
  demo,
  pair,
  save,
  embedded = false,
}: {
  data: Report
  demo: boolean
  pair?: Pair
  save?: (pair: Pair) => void
  embedded?: boolean
}) {
  const [annual, setAnnual] = useState(
    (embedded || !!data.statementCode || !data.quarterly.length) && !!data.yearly.length,
  )
  const [selection, pick] = useState<Period>()
  const reading = useRef<HTMLDivElement>(null)
  const archive = annual ? data.yearly : data.quarterly
  const selected = selection && archive.includes(selection) ? selection : archive[0]
  const periods = useMemo(() => (selected ? fiscalWindow(archive, selected) : []), [archive, selected])
  const note = statementNote(data, annual, selected?.date)
  const interimCurrencies = [...new Set(data.quarterly.map((period) => period.currency))]
  const noInterimCash = data.quarterly.length > 0 && data.quarterly.every((p) => p.fcf === null)
  const highlights =
    data.source === 'Eulerpool' || data.statementCode
      ? [
          [
            'Ricavi infrann. a/a',
            value(
              financialSeries(data.quarterly.slice(0, 1), 'revenue', data.quarterly).points[0]?.change ??
                null,
              '%',
            ),
          ],
          [
            'Margine op. annuo',
            value(financialSeries(data.yearly.slice(0, 1), 'operatingMargin').points[0]?.value ?? null, '%'),
          ],
          [
            'FCF/utile annuo',
            value(financialSeries(data.yearly.slice(0, 1), 'conversion').points[0]?.value ?? null, '%'),
          ],
        ]
      : [
          ['Ricavi trim. a/a', value(data.growth, '%')],
          ['Margine op. TTM', value(data.margin, '%')],
          ['ROE TTM', value(data.roe, '%')],
        ]
  const interval = latestIntervalDays(data.quarterly)
  return (
    <section className="panel pad financials">
      <div className="panel-title">
        <h2>
          <ChartColumnBig size={18} />
          {data.name}
        </h2>
        <small>
          {data.code} · {data.source ? 'Eulerpool · consultato il ' : !demo && 'EODHD · '}
          {dateLabel(data.asOf)}
        </small>
      </div>
      {data.statementCode && (
        <small>
          Bilanci {data.statementCode} · {data.isin} · esercizi in {reportingCurrency(data)}. I prezzi restano
          su {data.code}. Nessuna conversione degli importi.
          {interval !== null &&
            interval >= 150 &&
            interval <= 210 &&
            ' Le ultime due chiusure infrannuali disponibili distano circa sei mesi.'}
        </small>
      )}
      {!demo && !embedded && <Intraday code={data.code} isin={data.isin} />}
      <small>Ultimi dati disponibili · indipendenti dal periodo selezionato</small>
      <div className="market-stats">
        {[
          ...highlights,
          data.statementCode
            ? [
                'Margine netto annuo',
                value(financialSeries(data.yearly.slice(0, 1), 'netMargin').points[0]?.value ?? null, '%'),
              ]
            : ['P/E', value(data.pe, '×')],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      {data.warnings?.length ? (
        <p className="amber" role="status">
          Analisi parziale · {data.warnings.join(' ')}
        </p>
      ) : null}
      {interimCurrencies.length > 1 && (
        <small className="amber">
          Periodi infrannuali in {interimCurrencies.join(' e ')}: nessun confronto tra valute diverse.
        </small>
      )}
      {noInterimCash && (
        <small className="amber">Cassa libera non disponibile per i periodi infrannuali.</small>
      )}
      {save && <ReportCheck base={data} pair={pair} save={save} />}
      {!demo && <StatementMap reports={pair ? [data, counterpart(data, pair)!] : [data]} />}
      <div className="statusrow">
        <div className="tabs">
          {[data.statementCode ? 'Infrannuali' : 'Trimestri', 'Esercizi'].map((label, i) => (
            <button
              key={label}
              aria-pressed={annual === !!i}
              className={annual === !!i ? 'selected' : ''}
              onClick={() => setAnnual(!!i)}
            >
              {label}
            </button>
          ))}
        </div>
        {selected && (
          <button
            className="text-button"
            onClick={() => {
              reading.current?.focus({ preventScroll: true })
              reading.current?.scrollIntoView({ block: 'center' })
            }}
          >
            Vai alla lettura dell’analista ↓
          </button>
        )}
      </div>
      {selected && <FiscalTimeline archive={archive} selected={selected} annual={annual} pick={pick} />}
      {annual && selected && <GrowthStrip archive={archive} selected={selected} />}
      {selected && (
        <FinancialLens
          key={String(annual)}
          periods={periods}
          archive={archive}
          annual={annual}
          selected={selected}
          pick={pick}
        />
      )}
      <small>In milioni · seleziona una data nella tabella per analizzarla</small>
      {!periods.length ? (
        <p>Nessuna rilevazione per la frequenza selezionata.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Voce</th>
                {periods.map((p, i) => (
                  <th key={i} aria-current={p === selected ? 'true' : undefined}>
                    <button aria-pressed={p === selected} onClick={() => pick(p)}>
                      {dateLabel(p.date)}
                      <small>{p.currency}</small>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(measures).map(([k, label]) => (
                <tr key={k}>
                  <td>{label}</td>
                  {periods.map((p, i) => {
                    const n = p[k as keyof Period]
                    return (
                      <td key={i} aria-current={p === selected ? 'true' : undefined}>
                        {typeof n === 'number' ? fmt(n / 1e6, 1) : '—'}
                      </td>
                    )
                  })}
                </tr>
              ))}
              {periods.some((p) => p.filed) && (
                <tr>
                  <td>Deposito</td>
                  {periods.map((p, i) => (
                    <td key={i}>{p.filed ? dateLabel(p.filed) : '—'}</td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <small>
        {data.source === 'Eulerpool'
          ? 'Indicatori sugli ultimi periodi disponibili. EBIT usato come utile operativo. Debito netto = debiti finanziari meno liquidità e investimenti a breve. La data di consultazione non indica la data di deposito.'
          : data.statementCode
            ? 'Indicatori calcolati sui periodi disponibili.'
            : 'TTM = ultimi dodici mesi.'}{' '}
        Il trattino indica dati assenti, non zero. Verifica valuta, periodo e perimetro nel bilancio
        dell’emittente.
      </small>
      {selected && (
        <div ref={reading} tabIndex={-1}>
          <AnalystNote
            {...note}
            context={`${demo ? 'Simulazione' : (data.source ?? 'EODHD')} · ${note.context}`}
          />
        </div>
      )}
    </section>
  )
}

type MarketProps = ExploreProps & {
  initialTab: string
  visit?: number
  radarCodes?: string[]
  services: Services
  book: Book
  feed: Quotes
  commit: (book: Book) => void
}
function Explorer({
  services,
  book,
  feed,
  commit,
  focus,
  search: find,
  clear,
  initialTab,
  visit,
  radarCodes,
}: MarketProps) {
  const { market: enabled, institutional, lseg, eulerpool } = services
  const examples = !enabled && !eulerpool && book.demo
  const firstTab = initialTab === 'Eulerpool' ? 'Opportunità' : initialTab
  const [tab, setTab] = useState(firstTab)
  const [radar, selectRadar] = useState(() =>
    examples ? radarCodes?.map((_, i) => demo[i].code) : radarCodes,
  )
  const [listingDetail, inspect] = useState<Equity>()
  useEffect(() => {
    setTab(firstTab)
  }, [firstTab, focus, visit])
  const [venue, setVenue] = useState('MI')
  const [strategy, setStrategy] = useState<Strategy>('core')
  // Mount the catalog only on demand, then keep its page, search and prices when switching back.
  const [catalog, setCatalog] = useState<boolean>()
  const milan = (enabled || eulerpool) && venue === 'MI'
  const europe = venue !== 'US' && (enabled || eulerpool)
  const [trialMode, setTrialMode] = useState(eulerpool)
  const [trials, setTrials] = useState<Record<string, Trial>>({})
  const trial = trials[venue] ?? emptyTrial
  function setTrial(value: SetStateAction<Trial>) {
    setTrials((old) => ({
      ...old,
      [venue]: typeof value === 'function' ? value(old[venue] ?? emptyTrial) : value,
    }))
  }
  const [trialQuery, setTrialQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [reportNote, setReportNote] = useState('')
  const [trialReport, setTrialReport] = useState<Report>()
  const [pairs, setPairs] = useState<Record<string, Pair>>({})
  const savePair =
    enabled && eulerpool ? (pair: Pair) => setPairs((old) => ({ ...old, [pair.base.code]: pair })) : undefined
  const euler = europe && !catalog && (trialMode || !enabled)
  const [coverage, setCoverage] = useState<{
    received: number
    recoverable?: string[]
    wrongVenue: number
    wrongCurrency: number
    invalid: number
  }>()
  const [screenResults, setRows] = useState<Candidate[] | undefined>(examples ? demo : undefined)
  const [checks, setChecks] = useState<Record<string, Report | string>>(() =>
    examples ? Object.fromEntries(demo.map((s) => [s.code, exampleReport(s)])) : {},
  )
  const rows = screenResults ?? []
  const day = today()
  const gaps = useMemo(
    () =>
      europe && eulerpool && screenResults
        ? [
            ...new Set([
              ...screenPriority(screenResults, venue, day, checks, strategy).codes,
              ...(coverage?.recoverable ?? []),
            ]),
          ]
        : [],
    [europe, eulerpool, screenResults, venue, day, checks, coverage, strategy],
  )
  const pendingReport = useRef<AbortController | null>(null)
  useEffect(() => () => pendingReport.current?.abort(), [])
  const [busy, wait] = useState(false),
    [error, warn] = useState('')
  const storage = enabled || eulerpool ? 'meridian.list' : 'meridian.list.demo'
  const [saved, save] = useState(() => savedCodes(storage))
  const codes =
    enabled || eulerpool
      ? [
          ...new Set(
            [...(book.demo ? [] : Object.values(feed.mapping)), ...saved, ...rows.map((r) => r?.code)].filter(
              validCode,
            ),
          ),
        ]
      : demo.map((r) => r.code)
  const [symbol, setSymbol] = useState((initialTab === 'Bilanci' ? radar?.[0] : undefined) ?? codes[0] ?? '')
  const identities = Object.fromEntries(
    book.demo ? [] : book.stocks.map((s) => [feed.mapping[stockKey(s)], s.isin]),
  )
  const [report, show] = useState<Report | undefined>(examples ? exampleReport(demo[0]) : undefined)
  function toggle(code: string) {
    const next = saved.includes(code) ? saved.filter((item) => item !== code) : [...saved, code]
    save(next)
    try {
      localStorage.setItem(storage, JSON.stringify(next))
    } catch {
      warn('Preferiti disponibili solo in questa sessione.')
    }
  }
  async function run(action: 'screen' | 'report', code = symbol) {
    wait(true)
    warn('')
    try {
      if (action === 'screen') {
        setNotice('')
        const result = await marketData<NonNullable<typeof coverage> & { rows: Candidate[] }>({
          action: 'screenCoverage',
          venue,
        })
        if (!Array.isArray(result?.rows)) throw Error('Risposta dello screener non valida.')
        setCoverage(result)
        setChecks({})
        setRows(result.rows)
        if (europe && eulerpool && screenPriority(result.rows, venue, today(), {}).empty) {
          openTrial()
          setNotice(
            !result.received
              ? 'EODHD non ha restituito titoli.'
              : 'EODHD non ha restituito dati utilizzabili per la selezione.',
          )
        }
      } else {
        setTab('Bilanci')
        setSymbol(code)
        if (report?.code !== code) {
          show(undefined)
          setReportNote('')
        }
        if (examples) show(exampleReport(demo.find((s) => s.code === code)!))
        else {
          const controller = new AbortController()
          pendingReport.current = controller
          const result = await prioritizedReport(code, services, controller.signal)
          if (identities[code] && result.report.isin !== identities[code])
            throw Error('ISIN del bilancio non confermato per la posizione.')
          if (result.pair) savePair?.(result.pair)
          else
            setPairs((old) => {
              const next = { ...old }
              delete next[code]
              return next
            })
          setReportNote(result.note ?? '')
          show(result.report)
        }
      }
    } catch (e) {
      if (action === 'screen' && europe && eulerpool && canRecover(e)) {
        openTrial()
        setNotice(`Selezione EODHD non disponibile. ${(e as Error).message}`)
      } else warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  function analyzeListing(code: string, target: 'Radar' | 'Bilanci') {
    inspect(undefined)
    warn('')
    if (target === 'Bilanci') void run('report', code)
    else {
      selectRadar([code])
      setTab('Radar')
    }
    requestAnimationFrame(() => window.scrollTo(0, 0))
  }
  function switchMode(showCatalog?: boolean) {
    setCatalog(showCatalog)
    setTrialMode(false)
    setNotice('')
    warn('')
  }
  function openTrial(code?: string) {
    if (venue === 'US') {
      setVenue('MI')
      setCoverage(undefined)
      setRows(undefined)
      setChecks({})
    }
    setTrialQuery(code ?? '')
    setNotice('')
    setCatalog((current) => (current === undefined ? undefined : false))
    setTrialMode(true)
    warn('')
    window.scrollTo(0, 0)
  }
  const marketSelect = (
    <select
      aria-label="Listino"
      value={venue}
      disabled={busy}
      onChange={(e) => {
        setVenue(e.target.value)
        setCoverage(undefined)
        setRows(undefined)
        setChecks({})
        switchMode()
        setTrialMode(eulerpool)
        setTrialQuery('')
      }}
    >
      {Object.entries(venues)
        .filter(([key]) => enabled || key !== 'US')
        .map(([key, v]) => (
          <option key={key} value={key}>
            {v}
          </option>
        ))}
    </select>
  )
  return (
    <>
      <MarketTransit
        tab={tab}
        busy={busy}
        choose={(k) => {
          setTab(k)
          if (k === 'Opportunità') setCatalog(undefined)
          warn('')
        }}
        source={
          tab === 'Rotazioni'
            ? 'Performance settoriali · Europa e USA'
            : tab === 'Mondo'
              ? 'Atlante dei listini'
              : tab === 'Europa'
                ? 'Scambi e chiusure per piazza'
                : tab === 'Fonti'
                  ? 'Piano dati'
                  : tab === 'Titoli'
                    ? 'SIX · Capital IQ · GLEIF · CONSOB · LSEG · FactSet'
                    : euler && tab === 'Opportunità'
                      ? eulerpool
                        ? 'Eulerpool · su richiesta'
                        : 'Eulerpool · da configurare'
                      : (tab === 'Bilanci' || tab === 'Radar') && eulerpool
                        ? enabled
                          ? 'Eulerpool · EODHD'
                          : 'Eulerpool · su richiesta'
                        : catalog && tab === 'Opportunità'
                          ? 'Milano · prezzi Euronext su richiesta'
                          : enabled
                            ? 'EODHD · richieste a consumo'
                            : examples
                              ? 'Esempi simulati · nessun dato di mercato'
                              : 'EODHD non configurato'
        }
      />
      {tab === 'Mondo' && <Atlas inspect={inspect} book={feed.marked ?? book} />}
      {tab === 'Rotazioni' && <Sectors market={enabled} ai={services.ai} demo={book.demo} />}
      <EuropeBoard
        active={tab === 'Europa'}
        enabled={enabled}
        eulerpool={eulerpool}
        six={services.six}
        radar={enabled || eulerpool ? (code) => analyzeListing(code, 'Radar') : undefined}
      />
      {listingDetail && (
        <Modal title="Scheda del listino" onClose={() => inspect(undefined)}>
          <Instruments
            book={book}
            enabled={institutional}
            lseg={lseg}
            commit={commit}
            focus={{ item: listingDetail }}
            sources={services}
            analyzeListing={enabled || eulerpool ? analyzeListing : undefined}
            search={() => {
              inspect(undefined)
              find()
            }}
            clear={() => inspect(undefined)}
            returnLabel="Torna al listino"
          />
        </Modal>
      )}
      {tab === 'Titoli' && (
        <Instruments
          book={book}
          enabled={institutional}
          lseg={lseg}
          commit={commit}
          focus={focus}
          sources={services}
          analyzeListing={enabled || eulerpool ? analyzeListing : undefined}
          search={find}
          clear={clear}
        />
      )}
      {tab === 'Fonti' && (
        <Sources
          book={book}
          services={services}
          explore={() => setTab('Radar')}
          navigate={(target) => {
            if (target === 'Eulerpool') {
              openTrial()
              setTab('Opportunità')
            } else {
              if (target === 'Opportunità') switchMode()
              setTab(target)
            }
            window.scrollTo(0, 0)
          }}
        />
      )}
      {!enabled && !examples && !eulerpool && ['Opportunità', 'Bilanci', 'Radar'].includes(tab) && (
        <section className="panel pad source-plan">
          <h2>{tab} · EODHD</h2>
          <p>
            {tab === 'Bilanci'
              ? 'I bilanci richiedono Fundamentals.'
              : tab === 'Radar'
                ? 'Gli storici richiedono EODHD o Eulerpool nella versione privata.'
                : 'La selezione per multipli richiede Screener.'}{' '}
            Puoi già cercare società e consultare i tuoi titoli.
          </p>
          <button className="secondary" onClick={() => setTab('Titoli')}>
            I miei titoli
          </button>
          <button className="secondary" onClick={() => setTab('Fonti')}>
            Dati Premium
          </button>
        </section>
      )}
      {examples &&
        tab !== 'Titoli' &&
        tab !== 'Fonti' &&
        tab !== 'Mondo' &&
        tab !== 'Radar' &&
        tab !== 'Rotazioni' &&
        tab !== 'Europa' && (
          <p>
            Per i dati aziendali configura EODHD nella versione web privata. Aziende, prezzi e bilanci di
            esempio sono fittizi e separati dal portafoglio.
          </p>
        )}
      {(enabled || eulerpool || examples) &&
        !(tab === 'Opportunità' && euler) &&
        ['Opportunità', 'Bilanci', 'Radar'].includes(tab) &&
        saved.length > 0 && (
          <div className="watchlist">
            <Bookmark size={15} />{' '}
            {saved.map((c) => (
              <span key={c}>
                <button
                  disabled={busy}
                  onClick={() => (tab === 'Radar' ? selectRadar([c]) : run('report', c))}
                >
                  {c}
                </button>
                <button aria-label={'Rimuovi ' + c} onClick={() => toggle(c)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {(enabled || eulerpool || examples) && tab === 'Radar' && (
        <MarketRadar
          key={radar?.join(':')}
          initial={radar}
          codes={codes}
          saved={saved}
          toggle={toggle}
          demo={examples}
          services={{ ...services, ai: services.ai && !book.demo }}
          blocked={feed.blocked}
          identities={identities}
          statements={({ report, pair }) => (
            <Statements key={report.code} data={report} demo={false} pair={pair} embedded />
          )}
          report={(code) => void run('report', code)}
        />
      )}
      {(enabled || eulerpool || examples) && tab === 'Opportunità' && (
        <section className={europe ? 'panel pad milan-panel' : 'panel pad'}>
          {europe && (milan || eulerpool) && (
            <div className="tabs" role="group" aria-label="Fonte della selezione">
              <button
                className={euler ? 'selected' : ''}
                aria-pressed={euler}
                disabled={busy}
                onClick={() => openTrial()}
              >
                Eulerpool
              </button>
              {enabled && (
                <button
                  className={!catalog && !euler ? 'selected' : ''}
                  aria-pressed={!catalog && !euler}
                  disabled={busy}
                  onClick={() => switchMode(catalog === undefined ? undefined : false)}
                >
                  EODHD
                </button>
              )}
              {milan && (
                <button
                  className={catalog ? 'selected' : ''}
                  aria-pressed={catalog}
                  disabled={busy}
                  onClick={() => switchMode(true)}
                >
                  Listino Milano
                </button>
              )}
            </div>
          )}
          {milan && catalog !== undefined && (
            <MilanList active={catalog} inspect={inspect} trial={openTrial}>
              {marketSelect}
            </MilanList>
          )}
          {euler && (
            <Opportunities
              key={`euler-${venue}`}
              book={feed.marked ?? book}
              strategy={strategy}
              chooseStrategy={setStrategy}
              euler
              savePair={savePair}
              missing={{
                ...Object.fromEntries(
                  gaps.map((code) => [
                    code,
                    'Dati EODHD da verificare. Analisi possibile anche prima di recuperare i prezzi.',
                  ]),
                ),
                ...trial.errors,
              }}
              rows={trial.rows.length ? trial.rows : undefined}
              demo={false}
              venue={venue}
              busy={busy}
              checking={wait}
              checks={trial.checks}
              pairs={pairs}
              record={(code, result) =>
                setTrial((old) => ({ ...old, checks: { ...old.checks, [code]: result } }))
              }
              saved={saved}
              toggle={toggle}
              report={(code) => {
                const result = trial.checks[code]
                if (result && typeof result !== 'string') setTrialReport(result)
              }}
              radar={(code) => analyzeListing(code, 'Radar')}
            >
              {marketSelect}
              {notice && (
                <p role="status" className="amber">
                  {notice} Passaggio a Eulerpool · scegli i titoli da analizzare.
                </p>
              )}
              <EulerTrial
                venue={venue}
                eod={enabled}
                priority={gaps}
                configured={eulerpool}
                busy={busy}
                checking={wait}
                trial={trial}
                update={setTrial}
                query={trialQuery}
                search={setTrialQuery}
              />
              {trialReport && (
                <Modal
                  title={`Bilancio · ${trialReport.source ?? 'EODHD'}`}
                  onClose={() => setTrialReport(undefined)}
                >
                  <Statements
                    data={trialReport}
                    demo={false}
                    pair={pairs[trialReport.code]}
                    save={savePair}
                  />
                </Modal>
              )}
            </Opportunities>
          )}
          {!catalog && !euler && (
            <Opportunities
              key={venue}
              book={feed.marked ?? book}
              strategy={strategy}
              chooseStrategy={setStrategy}
              savePair={savePair}
              missing={Object.fromEntries(
                (coverage?.recoverable ?? []).map((code) => [
                  code,
                  'Prezzo, data, valuta o capitalizzazione da verificare.',
                ]),
              )}
              retryEuler={europe && eulerpool ? openTrial : undefined}
              rows={screenResults}
              venue={venue}
              demo={examples}
              checks={checks}
              pairs={pairs}
              record={(code, result) => setChecks((old) => ({ ...old, [code]: result }))}
              checking={wait}
              busy={busy}
              saved={saved}
              toggle={toggle}
              report={(code) => {
                const result = checks[code]
                if (!result || typeof result === 'string') return void run('report', code)
                setSymbol(code)
                setReportNote('')
                show(result)
                setTab('Bilanci')
                warn('')
                window.scrollTo(0, 0)
              }}
              radar={(code) => {
                selectRadar([code])
                setTab('Radar')
                warn('')
              }}
            >
              {enabled && (
                <div className="market-query">
                  {marketSelect}
                  <button className="primary" disabled={busy} onClick={() => run('screen')}>
                    <Search aria-hidden />
                    {busy ? 'Analisi…' : screenResults ? 'Aggiorna' : 'Analizza'}
                  </button>
                </div>
              )}
              {coverage && (
                <div className="screen-coverage">
                  <small>
                    EODHD ·{' '}
                    {coverage.received
                      ? `${coverage.received} ricevuti · ${rows.length} utilizzabili · ${coverage.wrongVenue} altra borsa · ${coverage.wrongCurrency} valuta errata · ${coverage.invalid} incompleti`
                      : 'Lo screener non ha restituito titoli.'}{' '}
                    {milan && 'Il listino è un catalogo indipendente.'}
                  </small>
                  {europe && (eulerpool || milan) && (
                    <button className="text-button" disabled={busy} onClick={() => openTrial()}>
                      {gaps.length ? `Priorità Eulerpool · ${gaps.length} da chiarire` : 'Apri Eulerpool'}
                    </button>
                  )}
                </div>
              )}
            </Opportunities>
          )}
        </section>
      )}
      {(enabled || eulerpool || examples) && tab === 'Bilanci' && (
        <>
          <div className="market-query">
            {enabled || eulerpool ? (
              <>
                <TickerField
                  label="Società, ticker o ISIN"
                  list="symbols"
                  value={symbol}
                  disabled={busy}
                  change={(value) => {
                    setSymbol(value)
                    setReportNote('')
                    show(undefined)
                    warn('')
                  }}
                />
                <datalist id="symbols">
                  {codes.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </datalist>
              </>
            ) : (
              <select
                aria-label="Titolo di esempio"
                value={symbol}
                onChange={(e) => {
                  setSymbol(e.target.value)
                  show(exampleReport(demo.find((s) => s.code === e.target.value)!))
                }}
              >
                {codes.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
            <button disabled={busy || !validCode(symbol)} className="primary" onClick={() => run('report')}>
              {busy ? 'Caricamento…' : 'Apri bilancio'}
            </button>
          </div>
          {!examples && (
            <p>
              {enabled && eulerpool
                ? 'Prima Eulerpool in Europa, EODHD negli USA e per i bilanci sulla sede primaria. Fino a 4 richieste Eulerpool e una EODHD.'
                : enabled
                  ? 'Una richiesta EODHD.'
                  : 'Eulerpool · fino a 4 richieste.'}{' '}
              Solo identificativi del titolo. Suffissi: {Object.keys(venues).join(', ')}.
              {enabled &&
                statementIssuer(symbol) &&
                ` Per ${symbol} bilanci EODHD da ${statementIssuer(symbol)!.code}, stesso ISIN.`}
            </p>
          )}
          {reportNote && (
            <p className="amber" role="status">
              {reportNote}
            </p>
          )}
          {report && (
            <>
              {(enabled || eulerpool) && (
                <button
                  className="secondary"
                  onClick={() => {
                    selectRadar([report.code])
                    setTab('Radar')
                  }}
                >
                  Storico · {report.code} <ArrowUpRight size={16} />
                </button>
              )}
              <Statements
                key={report.code}
                data={report}
                demo={examples}
                pair={pairs[report.code]}
                save={savePair}
              />
            </>
          )}
        </>
      )}
      {tab === 'Quotazioni' && <FeedPanel {...{ book, feed, enabled, eulerpool }} />}
    </>
  )
}
export function Markets(props: MarketProps) {
  return (
    <div className="markets">
      <IntradayContext.Provider
        value={{
          market: props.services.market,
          eulerpool: props.services.eulerpool,
          quotes: props.feed.quotes,
        }}
      >
        <Explorer
          key={`${props.services.market}:${props.services.eulerpool}:${props.services.institutional}:${props.services.lseg}:${props.focus?.item.symbol}:${props.focus?.link}:${props.radarCodes?.join(':')}:${props.radarCodes ? props.visit : ''}`}
          {...props}
        />
      </IntradayContext.Provider>
    </div>
  )
}

export function Events() {
  const [country, select] = useState('US'),
    [items, set] = useState<EconomicEvent[]>(),
    [error, warn] = useState('')
  const [busy, wait] = useState(false),
    [past, history] = useState(false)
  async function load() {
    wait(true)
    warn('')
    set(undefined)
    try {
      set(await marketData<EconomicEvent[]>({ action: 'events', country }))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const visible = items?.filter((i) => (past ? i.actual !== null : i.actual === null && i.date >= today()))
  if (past) visible?.reverse()
  return (
    <section className="panel pad markets event-calendar">
      <h2>
        <CalendarDays size={17} />
        Calendario economico
      </h2>
      <p>
        EODHD · da 7 giorni fa ai prossimi 14. Date del fornitore, senza orario. Sorpresa = dato effettivo
        meno consenso, nell’unità dell’indicatore.
      </p>
      <div className="market-query">
        <select
          aria-label="Paese calendario"
          disabled={busy}
          value={country}
          onChange={(e) => {
            select(e.target.value)
            set(undefined)
            warn('')
          }}
        >
          {Object.entries({
            US: 'Stati Uniti',
            IT: 'Italia',
            DE: 'Germania',
            FR: 'Francia',
            ES: 'Spagna',
            GB: 'Regno Unito',
            JP: 'Giappone',
            CN: 'Cina',
          }).map(([key, v]) => (
            <option key={key} value={key}>
              {v}
            </option>
          ))}
        </select>
        <button disabled={busy} className="secondary" onClick={load}>
          {busy ? 'Caricamento…' : 'Carica eventi'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {items && (
        <>
          <div className="tabs">
            <button className={!past ? 'selected' : ''} onClick={() => history(false)}>
              In agenda
            </button>
            <button className={past ? 'selected' : ''} onClick={() => history(true)}>
              Pubblicati
            </button>
          </div>
          {visible?.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Indicatore</th>
                    <th>Precedente</th>
                    <th>Consenso</th>
                    <th>Effettivo</th>
                    <th>Sorpresa</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((i, k) => (
                    <tr key={k}>
                      <td>
                        {i.title}
                        <small>{dateLabel(i.date)}</small>
                      </td>
                      <td>{value(i.previous)}</td>
                      <td>{value(i.estimate)}</td>
                      <td>{value(i.actual)}</td>
                      <td>{i.estimate !== null && i.actual !== null ? fmt(i.actual - i.estimate) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Nessun evento disponibile.</p>
          )}
          {!!visible?.length && <AnalystNote {...eventNote(visible, past)} />}
        </>
      )}
    </section>
  )
}
