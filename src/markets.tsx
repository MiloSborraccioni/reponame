import { useEffect, useState } from 'react'
import { ArrowUpRight, Bookmark, CalendarDays, ChartColumnBig, Search } from 'lucide-react'
import { dateLabel, fmt, pct, today, tone, type Book } from './book'
import { validCode, venues, type Candidate, type EconomicEvent, type Period, type Report } from './market'
import { FeedPanel, type Quotes } from './quotes'
import { marketData } from './marketData'
import { Instruments, type ExploreProps } from './instruments'
import { Sources } from './sources'
import { MarketRadar } from './radar'
import { FinancialLens } from './financialLens'
import { Atlas } from './atlas'
import { MilanList } from './milanBoard'
import { Modal } from './forms'
import type { Equity } from '../server/directory'
import type { Services } from './procurement'
import './markets.css'

const demo: Candidate[] = [
  ['NOVA', 'Nova Industriale', 'Industria', 54, 2.4, 3.1, 0.7, 29],
  ['ARCO', 'Arco Sistemi', 'Tecnologia', 122, 3.2, 6.4, 0, 23],
  ['LUME', 'Lume Reti', 'Servizi', 18, 1.5, -1.3, 4.5, 17],
  ['ALBA', 'Alba Medical', 'Salute', 45, 2.2, -3.5, 1.4, 12],
  ['RIVA', 'Riva Consumi', 'Consumi', 33, 1.7, 2.2, 2.6, 8],
].map(([code, name, sector, price, eps, week, yieldPct, cap]) => ({
  code: `${code}.MI`,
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
        fcf: revenue * 0.07,
        filed: null,
      }
    })
  }
  return {
    code: s.code,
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
function Statements({ data }: { data: Report }) {
  const [annual, setAnnual] = useState(false)
  const periods = annual ? data.yearly : data.quarterly
  return (
    <section className="panel pad financials">
      <div className="panel-title">
        <h2>
          <ChartColumnBig size={18} />
          {data.name}
        </h2>
        <small>
          {data.code} · {dateLabel(data.asOf)}
        </small>
      </div>
      <div className="market-stats">
        {[
          ['Ricavi trim. a/a', value(data.growth, '%')],
          ['Margine op. TTM', value(data.margin, '%')],
          ['ROE TTM', value(data.roe, '%')],
          ['P/E', value(data.pe, '×')],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="statusrow">
        <div className="tabs">
          {['Trimestri', 'Esercizi'].map((label, i) => (
            <button key={label} className={annual === !!i ? 'selected' : ''} onClick={() => setAnnual(!!i)}>
              {label}
            </button>
          ))}
        </div>
        <small>In milioni · valuta di bilancio</small>
      </div>
      {periods.length > 0 && <FinancialLens periods={periods} annual={annual} />}
      {!periods.length ? (
        <p>Nessuna rilevazione per la frequenza selezionata.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Voce</th>
                {periods.map((p) => (
                  <th key={p.date}>
                    {dateLabel(p.date)}
                    <small>{p.currency}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(measures).map(([k, label]) => (
                <tr key={k}>
                  <td>{label}</td>
                  {periods.map((p) => {
                    const n = p[k as keyof Period]
                    return <td key={p.date}>{typeof n === 'number' ? fmt(n / 1e6, 1) : '—'}</td>
                  })}
                </tr>
              ))}
              <tr>
                <td>Deposito</td>
                {periods.map((p) => (
                  <td key={p.date}>{p.filed ? dateLabel(p.filed) : '—'}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <small>
        TTM = ultimi dodici mesi. Il trattino indica dati assenti, non zero. Verifica valuta, periodo e
        perimetro nel bilancio dell’emittente.
      </small>
    </section>
  )
}

function savedCodes(key: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(list) ? list.filter(validCode) : []
  } catch {
    return []
  }
}
const pe = (r: Candidate) => (r.eps && r.eps > 0 ? r.price / r.eps : null)
type MarketProps = ExploreProps & {
  initialTab: string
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
  radarCodes,
}: MarketProps) {
  const { market: enabled, institutional, lseg } = services
  const examples = !enabled && book.demo
  const [tab, setTab] = useState(initialTab)
  const [radar, selectRadar] = useState(() =>
    examples ? radarCodes?.map((_, i) => demo[i].code) : radarCodes,
  )
  const [listingDetail, inspect] = useState<Equity>()
  useEffect(() => {
    setTab(initialTab)
  }, [initialTab, focus])
  const [venue, setVenue] = useState('MI')
  const [screener, setScreener] = useState(false)
  const milan = enabled && venue === 'MI'
  const catalog = milan && !screener
  const [screenResults, setRows] = useState<Candidate[] | undefined>(examples ? demo : undefined)
  const rows = screenResults ?? []
  const [filter, search] = useState(''),
    [maxPE, limit] = useState(''),
    [minYield, income] = useState('')
  const [order, sort] = useState('Cap.'),
    [busy, wait] = useState(false),
    [error, warn] = useState('')
  const storage = enabled ? 'meridian.list' : 'meridian.list.demo'
  const [saved, save] = useState(() => savedCodes(storage))
  const codes = enabled
    ? [
        ...new Set(
          [...(book.demo ? [] : Object.values(feed.mapping)), ...saved, ...rows.map((r) => r.code)].filter(
            validCode,
          ),
        ),
      ]
    : demo.map((r) => r.code)
  const [symbol, setSymbol] = useState(codes[0] ?? '')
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
      if (action === 'screen') setRows(await marketData<Candidate[]>({ action, venue }))
      else {
        setTab('Bilanci')
        setSymbol(code)
        show(undefined)
        show(
          enabled
            ? await marketData<Report>({ action, code })
            : exampleReport(demo.find((s) => s.code === code)!),
        )
      }
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const visible = rows.filter(
    (r) =>
      [r.code, r.name, r.sector].join(' ').toLowerCase().includes(filter.trim().toLowerCase()) &&
      (!maxPE || (pe(r) ?? Infinity) <= Number(maxPE.replace(',', '.'))) &&
      (!minYield || (r.yieldPct ?? -1) >= Number(minYield.replace(',', '.'))),
  )
  const score = (r: Candidate) =>
    order === 'P/E'
      ? -(pe(r) ?? Infinity)
      : order === '5 sedute'
        ? (r.week ?? -Infinity)
        : order === 'Dividendo'
          ? (r.yieldPct ?? -Infinity)
          : r.cap
  visible.sort((a, b) => score(b) - score(a))
  function switchMode(screen: boolean) {
    setScreener(screen)
    warn('')
  }
  const marketSelect = (
    <select
      aria-label="Listino"
      value={venue}
      disabled={busy}
      onChange={(e) => {
        setVenue(e.target.value)
        setRows(undefined)
        switchMode(false)
      }}
    >
      {Object.entries(venues).map(([key, v]) => (
        <option key={key} value={key}>
          {v}
        </option>
      ))}
    </select>
  )
  return (
    <>
      <div className="statusrow market-nav">
        <div className="tabs">
          {['Mondo', 'Radar', 'Titoli', 'Fonti', 'Opportunità', 'Bilanci', 'Quotazioni'].map((k) => (
            <button
              key={k}
              disabled={busy}
              className={k === tab ? 'selected' : ''}
              onClick={() => {
                setTab(k)
                if (k === 'Opportunità') setScreener(false)
                warn('')
              }}
            >
              {k}
            </button>
          ))}
        </div>
        <small>
          {tab === 'Mondo'
            ? 'Atlante dei listini'
            : tab === 'Fonti'
              ? 'Piano dati'
              : tab === 'Titoli'
                ? 'GLEIF · CONSOB · LSEG · FactSet'
                : catalog && tab === 'Opportunità'
                  ? 'Milano · prezzi Euronext su richiesta'
                  : enabled
                    ? 'EODHD · richieste a consumo'
                    : examples
                      ? 'Esempi simulati · nessun dato di mercato'
                      : 'EODHD non configurato'}
        </small>
      </div>
      {tab === 'Mondo' && <Atlas inspect={inspect} book={feed.marked ?? book} />}
      {listingDetail && (
        <Modal title="Scheda del listino" onClose={() => inspect(undefined)}>
          <Instruments
            book={book}
            enabled={institutional}
            lseg={lseg}
            commit={commit}
            focus={{ item: listingDetail }}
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
          search={find}
          clear={clear}
        />
      )}
      {tab === 'Fonti' && <Sources book={book} services={services} explore={() => setTab('Radar')} />}
      {!enabled && !examples && ['Opportunità', 'Bilanci', 'Radar'].includes(tab) && (
        <section className="panel pad source-plan">
          <h2>{tab} · EODHD</h2>
          <p>
            {tab === 'Bilanci'
              ? 'I bilanci richiedono Fundamentals.'
              : tab === 'Radar'
                ? 'Gli storici richiedono la chiave EODHD nella versione privata.'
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
      {examples && tab !== 'Titoli' && tab !== 'Fonti' && tab !== 'Mondo' && tab !== 'Radar' && (
        <p>
          Per i dati aziendali configura EODHD nella versione web privata. Aziende, prezzi e bilanci di
          esempio sono fittizi e separati dal portafoglio.
        </p>
      )}
      {(enabled || examples) && ['Opportunità', 'Bilanci', 'Radar'].includes(tab) && saved.length > 0 && (
        <div className="watchlist">
          <Bookmark size={15} />{' '}
          {saved.map((c) => (
            <span key={c}>
              <button disabled={busy} onClick={() => (tab === 'Radar' ? selectRadar([c]) : run('report', c))}>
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
      {(enabled || examples) && tab === 'Radar' && (
        <MarketRadar
          key={radar?.join(':')}
          initial={radar}
          codes={codes}
          saved={saved}
          toggle={toggle}
          demo={examples}
          report={(code) => void run('report', code)}
        />
      )}
      {(enabled || examples) && tab === 'Opportunità' && (
        <section className={milan ? 'panel pad milan-panel' : 'panel pad'}>
          <div className="panel-title">
            <h2>Ricerca azionaria</h2>
            {!catalog && screenResults && (
              <small>
                {visible.length} su {rows.length}
              </small>
            )}
          </div>
          {milan && (
            <div className="tabs" role="group" aria-label="Ricerca a Milano">
              <button
                className={catalog ? 'selected' : ''}
                aria-pressed={catalog}
                disabled={busy}
                onClick={() => switchMode(false)}
              >
                Listino Milano
              </button>
              <button
                className={screener ? 'selected' : ''}
                aria-pressed={screener}
                disabled={busy}
                onClick={() => switchMode(true)}
              >
                Screener EODHD
              </button>
            </div>
          )}
          {milan && (
            <MilanList active={catalog} inspect={inspect}>
              {marketSelect}
            </MilanList>
          )}
          {!catalog && (
            <>
              {enabled && (
                <div className="market-query">
                  {marketSelect}
                  <button className="primary" disabled={busy} onClick={() => run('screen')}>
                    <Search />
                    {busy ? 'Ricerca…' : 'Esplora'}
                  </button>
                </div>
              )}
              <p>
                Fino ai 100 titoli a maggiore capitalizzazione del listino, filtrati sul dispositivo. Tocca un
                titolo per {enabled ? 'richiederne il bilancio a EODHD' : 'aprire il bilancio simulato'}.
              </p>
              <div className="market-filter">
                <label>
                  Titolo o settore
                  <input
                    type="search"
                    placeholder="Cerca…"
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <label>
                  P/E massimo
                  <input
                    inputMode="decimal"
                    placeholder="Tutti"
                    value={maxPE}
                    onChange={(e) => limit(e.target.value)}
                  />
                </label>
                <label>
                  Dividendo min. %
                  <input
                    inputMode="decimal"
                    placeholder="Tutti"
                    value={minYield}
                    onChange={(e) => income(e.target.value)}
                  />
                </label>
                <label>
                  Ordina per
                  <select value={order} onChange={(e) => sort(e.target.value)}>
                    {['Cap.', 'P/E', '5 sedute', 'Dividendo'].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
              </div>
              {visible.length ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Titolo</th>
                        <th>Chiusura rett.</th>
                        <th>5 sedute</th>
                        <th>P/E indic.</th>
                        <th>Dividendo</th>
                        <th>Cap. mld</th>
                        <th>Settore</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((r) => (
                        <tr key={r.code}>
                          <td>
                            <div className="market-name">
                              <button
                                aria-label={'Segui ' + r.code}
                                aria-pressed={saved.includes(r.code)}
                                onClick={() => toggle(r.code)}
                              >
                                <Bookmark size={16} fill={saved.includes(r.code) ? 'currentColor' : 'none'} />
                              </button>
                              <button disabled={busy} onClick={() => run('report', r.code)}>
                                {r.code}
                                <ArrowUpRight size={13} />
                                <small>{r.name}</small>
                              </button>
                            </div>
                          </td>
                          <td>
                            {fmt(r.price)} {venue === 'US' ? '$' : '€'}
                            <small>{dateLabel(r.date)}</small>
                          </td>
                          <td className={tone(r.week ?? 0)}>{r.week === null ? '—' : pct(r.week)}</td>
                          <td>{value(pe(r), '×')}</td>
                          <td>{value(r.yieldPct, '%')}</td>
                          <td>{fmt(r.cap / 1e9, 1)}</td>
                          <td>{r.sector}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : screenResults?.length === 0 && !busy ? (
                <div role="status">
                  <p>EODHD non ha restituito metriche finanziarie per questo listino.</p>
                  {milan && (
                    <button className="secondary" onClick={() => switchMode(false)}>
                      Torna al listino di Milano
                    </button>
                  )}
                </div>
              ) : (
                <p role="status">
                  {rows.length
                    ? 'Nessun risultato per i filtri indicati.'
                    : busy
                      ? 'Richiesta in corso…'
                      : 'Seleziona un listino e tocca Esplora.'}
                </p>
              )}
              <small>
                P/E indicativo = chiusura rettificata / EPS positivo del fornitore. Valuta del listino, nessun
                cambio applicato. Verifica le quotazioni secondarie e le ADR.
              </small>
            </>
          )}
        </section>
      )}
      {(enabled || examples) && tab === 'Bilanci' && (
        <>
          <div className="market-query">
            {enabled ? (
              <>
                <input
                  aria-label="Ticker EODHD"
                  list="symbols"
                  value={symbol}
                  placeholder="Es. AAPL.US"
                  onChange={(e) => setSymbol(e.target.value.trim().toUpperCase())}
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
                onChange={(e) => setSymbol(e.target.value)}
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
          {enabled && (
            <p>
              Invia soltanto il codice a EODHD. Suffissi: {Object.keys(venues).join(', ')}. I dati di bilancio
              possono essere in una valuta diversa dalla quotazione.
            </p>
          )}
          {report && (
            <>
              <button
                className="secondary"
                onClick={() => {
                  selectRadar([report.code])
                  setTab('Radar')
                }}
              >
                Storico e notizie · {report.code} <ArrowUpRight size={16} />
              </button>
              <Statements data={report} />
            </>
          )}
        </>
      )}
      {tab === 'Quotazioni' && <FeedPanel {...{ book, feed, enabled }} />}
    </>
  )
}
export function Markets(props: MarketProps) {
  return (
    <div className="markets">
      <Explorer
        key={`${props.services.market}:${props.services.institutional}:${props.services.lseg}:${props.focus?.item.symbol}:${props.focus?.link}:${props.radarCodes?.join(':')}`}
        {...props}
      />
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
        </>
      )}
    </section>
  )
}
