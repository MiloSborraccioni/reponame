import { useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ArrowUpDown,
  ChartNoAxesCombined,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  RefreshCw,
  Search,
  TriangleAlert,
} from 'lucide-react'
import {
  type Analysis,
  type Book,
  type Position,
  type Thesis,
  fmt,
  dateLabel,
  eur,
  pct,
  signed,
  stress,
  today,
  tone,
  total,
} from './book'
import { Logo, Spark } from './visuals'
import { blank, saveFile } from './forms'
import { pathFor } from './sample'
import type ecb from './ecb.json'
import type releases from './news.json'
import { MacroIntel } from './macroIntel'
import { Events } from './markets'
import { Calendar } from './calendar'
import { Eurostat } from './eurostat'
import { device, nativeAction } from './ios'

type View = { book: Book; stats: Analysis; open: (s: Position) => void }
const earnings = (s: Position) => (s.currency === 'EUR' ? '€' : '$')
export function Instrument({ s }: { s: Position }) {
  return (
    <div className="instrument">
      <Logo s={s.symbol} />
      <b>
        {s.name}
        <small>
          {s.symbol} <em>·</em> {s.exchange}
        </small>
      </b>
    </div>
  )
}
export function flag(s: Position, t?: Thesis) {
  if (!t) return ''
  if (t.state === 'Invalidata' || t.state === 'In revisione') return t.state
  if (t.floor && s.price <= Number(t.floor.replace(',', '.'))) return 'Soglia inferiore raggiunta'
  if (t.target && s.price >= Number(t.target.replace(',', '.'))) return 'Obiettivo raggiunto'
  if (t.review && t.review <= today()) return 'Revisione in scadenza'
  return ''
}
export function Alerts({ book, stats, open }: { book: Book; stats: Analysis; open: (s: Position) => void }) {
  const entries = stats.rows.filter((s) => flag(s, book.theses[s.id]))
  if (!entries.length) return <p>Nessun avviso attivo. Imposta soglie e date di revisione nei dossier.</p>
  return (
    <div>
      {entries.map((s) => (
        <button key={s.id} className="alert-item" onClick={() => open(s)}>
          <Logo s={s.symbol} />
          <span>
            {s.name}
            <small>{flag(s, book.theses[s.id])}</small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  )
}
export function Positions({ book, stats, open, more }: { more?: () => void } & View) {
  const [term, setTerm] = useState(''),
    [sector, setSector] = useState('Tutti')
  const [sort, setSort] = useState<keyof Position>('value'),
    [dir, setDir] = useState(-1)
  const results = stats.rows
    .filter(
      (s) =>
        (sector === 'Tutti' || sector === s.sector) &&
        `${s.name} ${s.id}`.toLowerCase().includes(term.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (sort === 'name') return dir * a.name.localeCompare(b.name)
      return dir * (Number(a[sort] ?? 0) - Number(b[sort] ?? 0))
    })
  function head(label: string, key: keyof Position) {
    const Icon = sort === key ? (dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown
    return (
      <th>
        <button
          onClick={() => {
            setDir(sort === key ? -dir : key === 'name' ? 1 : -1)
            setSort(key)
          }}
        >
          {label}
          <Icon size={12} opacity={sort === key ? 1 : 0.55} />
        </button>
      </th>
    )
  }
  return (
    <section className={'panel positions ' + (more ? 'compact' : '')}>
      <div className="panel-title">
        <h2>
          Posizioni <span className="count">{stats.rows.length}</span>
        </h2>
        {more ? (
          <button className="text-button" onClick={more}>
            Vedi tutte <ArrowRight />
          </button>
        ) : (
          <button className="text-button" onClick={() => (device ? nativeAction('print') : window.print())}>
            Stampa report <FileText />
          </button>
        )}
      </div>
      {!more && (
        <div className="filters">
          <label className="quick">
            <Search size={15} />
            <input
              aria-label="Filtra posizioni"
              placeholder="Filtra per titolo o ticker"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
          <select aria-label="Settore" value={sector} onChange={(e) => setSector(e.target.value)}>
            {['Tutti', ...new Set(stats.rows.map((s) => s.sector))].map((s) => (
              <option key={s} value={s}>
                {s === 'Tutti' ? 'Tutti i settori' : s}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {head('Titolo', 'name')}
              {!more && head('Quantità', 'quantity')}
              {!more && head('Carico', 'cost')}
              {head('Prezzo', 'price')}
              {head('Var. 1G', 'change')}
              {head('Valore', 'value')}
              {head('Peso', 'weight')}
              {head('P/L', 'pl')}
              {!more && head('P/L %', 'ret')}
              {book.demo && <th>30G demo</th>}
            </tr>
          </thead>
          <tbody>
            {results.slice(0, more ? 6 : undefined).map((s) => (
              <tr key={s.id} onClick={() => open(s)}>
                <td>
                  <button>
                    <Instrument s={s} />
                  </button>
                </td>
                {!more && (
                  <>
                    <td>{s.quantity.toLocaleString('it-IT', { maximumFractionDigits: 8 })}</td>
                    <td>
                      {fmt(s.cost, 3)} {earnings(s)}
                    </td>
                  </>
                )}
                <td>
                  {fmt(s.price)} {earnings(s)}
                </td>
                <td className={tone(s.change ?? 0)}>{s.change == null ? '—' : pct(s.change)}</td>
                <td>{eur(s.value)}</td>
                <td>{fmt(s.weight, 1)}%</td>
                <td className={tone(s.pl)}>{signed(s.pl)} €</td>
                {!more && <td className={tone(s.pl)}>{pct(s.ret)}</td>}
                {book.demo && (
                  <td>
                    <Spark
                      data={pathFor(
                        s.name.charCodeAt(0) * s.name.length,
                        30,
                        Math.sign(s.change ?? s.pl) * 0.08,
                      )}
                      up={(s.change ?? s.pl) >= 0}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!results.length && <p className="empty">Nessun titolo in questa selezione.</p>}
      {!more && (
        <p className="caption">
          P/L di prezzo al cambio corrente impostato, senza effetto cambio storico né fiscalità. 1G:
          variazione dell’ultima seduta importata.
        </p>
      )}
    </section>
  )
}
export function Drivers({ book, stats, open }: View) {
  const [alerts, setAlerts] = useState(false)
  const day = stats.day != null
  const measure = (s: Position) => (day ? s.dayEUR! : s.pl)
  const ranked = stats.rows
    .slice()
    .sort((a, b) => Math.abs(measure(b)) - Math.abs(measure(a)))
    .slice(0, 6)
  const peak = Math.max(...ranked.map((s) => Math.abs(measure(s))), 1)
  return (
    <section className="panel movers">
      <div className="panel-title">
        <h2>{alerts ? 'Avvisi tesi' : day ? 'Impatto di seduta' : 'Impatto dal carico'}</h2>
        <button className="text-button" onClick={() => setAlerts(!alerts)}>
          {alerts ? 'Contributi' : 'Avvisi'} <ArrowRight />
        </button>
      </div>
      {alerts ? (
        <Alerts book={book} stats={stats} open={open} />
      ) : (
        <>
          {ranked.map((s) => (
            <button key={s.id} onClick={() => open(s)} className="driver">
              <span>{s.symbol}</span>
              <div>
                <i
                  className={measure(s) < 0 ? 'negative' : ''}
                  style={{ width: (100 * Math.abs(measure(s))) / peak + '%' }}
                />
              </div>
              <b className={tone(measure(s))}>{signed(measure(s))} €</b>
            </button>
          ))}
          <p className="caption">Prime {ranked.length} posizioni per contributo assoluto in euro.</p>
        </>
      )}
    </section>
  )
}
export function Metric({ name, value, note }: { name: string; value: ReactNode; note?: string }) {
  return (
    <div className="metric">
      <small>{name}</small>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  )
}
export function ThesisList({ book, stats, open }: View) {
  const [filter, setFilter] = useState('Tutte')
  const matches = stats.rows.filter(
    (s) =>
      filter === 'Tutte' ||
      (filter === 'Avvisi'
        ? flag(s, book.theses[s.id])
        : (book.theses[s.id]?.state ?? blank.state) === filter),
  )
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>Dossier di investimento</h2>
        <select aria-label="Stato tesi" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {['Tutte', 'Avvisi', 'Valida', 'Da definire', 'In revisione', 'Invalidata'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {matches.map((s) => {
        const th = book.theses[s.id] ?? blank
        return (
          <button key={s.id} className="thesis" onClick={() => open(s)}>
            <Instrument s={s} />
            <span className="idea">
              {th.idea || 'Definisci la tesi per questo titolo'}
              <small>{th.watch || s.sector}</small>
            </span>
            <span>
              {th.strategy}
              <small>{th.review ? 'Revisione: ' + dateLabel(th.review) : 'Nessuna scadenza'}</small>
            </span>
            <span className={'tag ' + (flag(s, th) ? 'amber' : th.state === 'Valida' ? 'green' : '')}>
              {flag(s, th) || th.state}
            </span>
            <ChevronRight size={16} />
          </button>
        )
      })}
      {!matches.length && <p className="empty">Nessuna tesi per questo filtro.</p>}
    </section>
  )
}
export function Risk({ stats, open }: View) {
  const [shock, setShock] = useState(-15),
    [usd, setUsd] = useState(-5),
    [sector, setSector] = useState('Tutti')
  const rows = stress(stats.rows, sector, shock, usd).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
  const impact = total(rows.map((s) => s.impact))
  return (
    <>
      <div className="metrics panel">
        <Metric
          name="Prime 3 posizioni"
          value={fmt(stats.top, 1) + '%'}
          note={stats.rows
            .slice(0, 3)
            .map((s) => s.symbol)
            .join(' · ')}
        />
        <Metric name="Titoli quotati in USD" value={eur(stats.usd)} note="Esposizione di quotazione" />
        <Metric
          name="Impatto simulato"
          value={<span className={tone(impact)}>{signed(impact)} €</span>}
          note={stats.nav ? pct((impact / stats.nav) * 100) : '—'}
        />
        <Metric name="Valore dopo lo shock" value={eur(stats.nav + impact)} />
      </div>
      <div className="split">
        <section className="panel pad">
          <h2>
            <TriangleAlert /> Stress test
          </h2>
          <label>
            Settore colpito
            <select value={sector} onChange={(e) => setSector(e.target.value)}>
              {['Tutti', ...new Set(rows.map((s) => s.sector))].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Shock sui prezzi locali · {shock}%
            <input
              type="range"
              min="-60"
              max="60"
              value={shock}
              onChange={(e) => setShock(+e.target.value)}
            />
          </label>
          <label>
            Valore del dollaro in EUR · {usd}%
            <input type="range" min="-30" max="30" value={usd} onChange={(e) => setUsd(+e.target.value)} />
          </label>
          <p>
            Lo shock valutario si applica a tutti i titoli in USD, anche fuori dal settore selezionato. Gli
            effetti sono moltiplicativi. Nessuna copertura o esposizione indiretta inclusa.
          </p>
          <button
            className="secondary"
            onClick={() => {
              setShock(0)
              setUsd(0)
              setSector('Tutti')
            }}
          >
            Azzera scenario
          </button>
        </section>
        <section className="panel">
          <div className="panel-title">
            <h2>Impatto per posizione</h2>
          </div>
          {rows.map((s) => (
            <button className="risk-row" key={s.id} onClick={() => open(s)}>
              <Instrument s={s} />
              <b className={tone(s.impact)}>{signed(s.impact)} €</b>
              <span>{eur(s.value + s.impact)}</span>
            </button>
          ))}
        </section>
      </div>
    </>
  )
}
export function Macro({
  series,
  refresh,
  status,
  stats,
  news,
  economic,
  calendar,
}: {
  series: typeof ecb
  refresh: () => void
  status: string
  stats: Analysis
  news: typeof releases
  economic: boolean
  calendar: boolean
}) {
  const [source, setSource] = useState('Tutte')
  return (
    <>
      <div className="statusrow">
        <p>Fonti: BCE e Fed · {status} · I cambi del portafoglio si applicano solo da Dati.</p>
        {(device || location.protocol !== 'file:') && (
          <button className="secondary" onClick={refresh} disabled={status === 'Aggiornamento…'}>
            <RefreshCw />
            Aggiorna
          </button>
        )}
      </div>
      <MacroIntel {...{ series, news, stats }} />
      {!device && location.protocol !== 'file:' && (
        <>
          <Eurostat />
          <Calendar enabled={calendar} />
        </>
      )}
      {economic && <Events />}
      <div className="macrogrid">
        {series.map(({ name, key, unit, points }, i) => {
          const last = points.at(-1)!,
            prev = points.at(-2)!,
            delta = (last.value - prev.value) * (unit === '%' ? 100 : 1)
          const text = [
            `Se il dollaro perde l’1% in euro: ${eur(-stats.usd * 0.01)} sui soli titoli in USD, a prezzi locali invariati.`,
            'Tasso sui depositi delle banche presso la BCE. Sono riportate le date di variazione.',
            'Rendimento spot a dieci anni dei governativi AAA in euro. Un riferimento per i tassi di sconto.',
            'Variazione annua dei prezzi al consumo armonizzati, area euro. Frequenza mensile.',
            'Sterline per euro. Distinguere valuta di negoziazione e valuta dei ricavi.',
            'Franchi per euro. Verificare la valuta contabile delle partecipate svizzere.',
          ][i]
          return (
            <section className="panel pad" key={key}>
              <div className="panel-title">
                <h2>
                  <Landmark />
                  {name}
                </h2>
                <a
                  href={`https://data.ecb.europa.eu/data/datasets/${key.split('/')[0]}/${key.replace('/', '.')}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={'Fonte BCE ' + name}
                >
                  <ExternalLink size={16} />
                </a>
              </div>
              <div className="macroval">
                {fmt(last.value, unit === '%' ? 2 : 4)} {unit}
                <small className={tone(delta)}>
                  {unit === '%' ? signed(delta) + ' pb' : (delta > 0 ? '+' : '') + fmt(delta, 4)} vs prec.
                </small>
              </div>
              <Spark data={points.map((p) => p.value)} up={last.value >= points[0].value} />
              <div className="statusrow">
                <small>{points[0].date}</small>
                <small>{points.length} rilevazioni</small>
                <small>{last.date}</small>
              </div>
              <p>{text}</p>
            </section>
          )
        })}
      </div>
      <section className="panel lower">
        <div className="panel-title">
          <h2>Comunicati ufficiali</h2>
          <select aria-label="Banca centrale" value={source} onChange={(e) => setSource(e.target.value)}>
            <option>Tutte</option>
            <option>BCE</option>
            <option>Fed</option>
          </select>
        </div>
        {news
          .filter((n) => source === 'Tutte' || n.source === source)
          .map((n) => (
            <a className="news" key={n.link} href={n.link} target="_blank" rel="noreferrer">
              <b>{n.source}</b>
              <span>
                {n.title}
                <small>
                  {new Date(n.date).toLocaleString('it-IT', {
                    timeZone: 'Europe/Rome',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · Roma
                </small>
              </span>
              <ExternalLink size={15} />
            </a>
          ))}
      </section>
    </>
  )
}
export function Journal({ book, trade }: { book: Book; trade: () => void }) {
  const [month, setMonth] = useState(''),
    [tactical, setTactical] = useState(false)
  const trades = book.trades.filter((t) => t.date.startsWith(month) && (!tactical || t.tactical))
  return (
    <>
      <div className="metrics panel">
        {['Flusso di cassa', 'P/L vendite', 'Dividendi netti dei costi'].map((label, i) => (
          <Metric
            key={label}
            name={label}
            value={eur(
              total(
                trades.map((t) =>
                  i === 0 ? t.cash : t.type === (i === 1 ? 'Vendita' : 'Dividendo') ? t.realized : 0,
                ),
              ),
            )}
          />
        ))}
        <Metric name="Operazioni" value={trades.length} />
      </div>
      <section className="panel">
        <div className="filters">
          <select aria-label="Mese" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">Tutti i mesi</option>
            {Array.from(new Set(book.trades.map((t) => t.date.slice(0, 7)))).map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <label className="check">
            <input type="checkbox" checked={tactical} onChange={(e) => setTactical(e.target.checked)} />
            Solo tattiche
          </label>
          <button
            className="text-button"
            disabled={!trades.length}
            onClick={() => saveFile('diario.json', JSON.stringify(trades, null, 2))}
          >
            <Download />
            Esporta
          </button>
        </div>
        {trades.map((t, index) => (
          <div key={index} className="journal">
            <span>
              {dateLabel(t.date)}
              <small>{t.tactical ? 'Tattica' : 'Portafoglio'}</small>
            </span>
            <span>
              {t.type} · {t.name}
              <small>
                {t.qty} × {t.price} {t.currency} · Costi {fmt(t.fee)} · {t.note}
              </small>
            </span>
            <span className={tone(t.cash)}>
              {signed(t.cash)} €<small>{t.type !== 'Acquisto' && `Risultato ${eur(t.realized)}`}</small>
            </span>
          </div>
        ))}
        {!trades.length && (
          <div className="empty">
            <ChartNoAxesCombined size={32} />
            <h2>Nessuna operazione registrata per la selezione</h2>
            <p>Una fotografia delle posizioni non contiene lo storico degli eseguiti.</p>
            <button className="secondary" onClick={trade}>
              Registra operazione
            </button>
          </div>
        )}
        <p className="caption">
          Il flusso include il capitale restituito dalle vendite. Il P/L usa il costo medio e converte il
          risultato al cambio dell’operazione. Nessuna imposta calcolata.
        </p>
      </section>
    </>
  )
}
