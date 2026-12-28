import { useEffect, useState, type ReactNode } from 'react'
import { ArrowUpRight, Bookmark, Radar } from 'lucide-react'
import { dateLabel, fmt, pct } from './book'
import { marketDate, type Candidate } from './market'
import { limit, noFilters, opportunities, rules, shortlist, type Idea } from './opportunities'
import './opportunities.css'

type Props = {
  rows?: Candidate[]
  venue: string
  demo: boolean
  busy: boolean
  children: ReactNode
  saved: string[]
  toggle: (code: string) => void
  report: (code: string) => void
  radar: (code: string) => void
}

const reasons = {
  invalid: 'Titolo, prezzo, capitalizzazione o data non validi',
  duplicate: 'Righe con ticker duplicato',
  stale: `Chiusura di oltre ${rules.days} giorni fa`,
  missing: 'Metriche mancanti o non valide',
  valuation: 'Utile non positivo o P/E fuori soglia',
  extremes: 'Variazione o dividendo fuori soglia',
  weak: 'Conferma richiesta assente',
  peers: `Meno di ${rules.minPeers} confronti di settore validi`,
  expensive: 'P/E sopra la mediana del settore',
}

function risk(idea: Idea) {
  if (idea.benchmark)
    return 'Anche il settore può essere caro. Il rialzo non dimostra una crescita degli utili.'
  if (idea.pe < 8) return 'Un multiplo così basso può riflettere utili eccezionali. Confronta più esercizi.'
  if (idea.week < 0) return 'Prezzo in calo: il rendimento può salire anche a dividendo invariato.'
  if (idea.income)
    return 'Il dividendo può essere ridotto. Verifica se la cassa generata copre le distribuzioni.'
  return 'Il rialzo può essere temporaneo. Confronta volumi e andamento a sei mesi nel Radar.'
}

function Card({
  idea,
  rank,
  saved,
  busy,
  toggle,
  report,
  radar,
}: { idea: Idea; rank: number } & Pick<Props, 'saved' | 'busy' | 'toggle' | 'report' | 'radar'>) {
  const { code, name, sector, price, date, pe, week, yieldPct, momentum, income } = idea
  const following = saved.includes(code)
  return (
    <article className="idea" aria-label={name}>
      <div className="idea-heading">
        <span>{String(rank).padStart(2, '0')}</span>
        <div>
          <h3>{name}</h3>
          <small>{[code, sector].filter(Boolean).join(' · ')}</small>
        </div>
        <button aria-label={`Segui ${code}`} aria-pressed={following} onClick={() => toggle(code)}>
          <Bookmark size={18} fill={following ? 'currentColor' : 'none'} aria-hidden />
        </button>
      </div>
      <div>
        <strong>
          {idea.benchmark
            ? 'P/E entro la mediana e prezzo in rialzo'
            : momentum && income
              ? 'P/E contenuto, rialzo e dividendo'
              : momentum
                ? 'P/E contenuto e prezzo in rialzo'
                : 'P/E contenuto e rendimento da dividendo'}
        </strong>
        {idea.benchmark && (
          <small>
            Mediana P/E {fmt(idea.benchmark.median)}× · {idea.benchmark.peers} altri titoli del settore
          </small>
        )}
        <dl>
          <div>
            <dt>P/E indic.</dt>
            <dd className="green">{fmt(pe)}×</dd>
          </div>
          <div>
            <dt>5 sedute</dt>
            <dd className={momentum ? 'green' : ''}>{pct(week)}</dd>
          </div>
          <div>
            <dt>Dividendo</dt>
            <dd className={income ? 'green' : ''}>{yieldPct === null ? 'n.d.' : `${fmt(yieldPct)}%`}</dd>
          </div>
        </dl>
        <small>
          Chiusura rett. {fmt(price, price < 1 ? 4 : 2)} {code.endsWith('.US') ? '$' : '€'} ·{' '}
          {dateLabel(date)}
        </small>
      </div>
      <p>
        <b className="amber">Rischio · </b>
        {risk(idea)}
      </p>
      <div className="idea-links">
        <button className="secondary" disabled={busy} onClick={() => report(code)}>
          Bilanci <ArrowUpRight aria-hidden />
        </button>
        <button className="secondary" disabled={busy} onClick={() => radar(code)}>
          <Radar aria-hidden /> Radar
        </button>
      </div>
    </article>
  )
}

export function Opportunities({ rows, venue, demo, children, ...actions }: Props) {
  const [filters, setFilters] = useState(noFilters)
  const [now, setNow] = useState(Date.now)
  // Expire yesterday's results even when the tab stays open. No network refresh.
  useEffect(() => {
    if (demo || !rows?.length) return
    const update = () => setNow(Date.now())
    update()
    const timer = window.setInterval(update, 60000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [rows, demo])

  const asOf = demo ? (rows?.[0]?.date ?? '') : marketDate(`.${venue}`, now)
  const { ideas, excluded } = opportunities(rows ?? [], venue, asOf)
  const { picks, matched, invalid } = shortlist(ideas, filters)
  const filtered = Object.values(filters).some(Boolean)
  const total = rows?.length ?? 0
  function status() {
    if (actions.busy) return 'Analisi in corso…'
    if (!rows) return 'Seleziona un listino e tocca Analizza.'
    if (!total) return 'Nessun dato disponibile per questo listino. Non è possibile valutare i titoli.'
    if (excluded.stale === total)
      return 'Tutte le chiusure sono datate. Aggiorna i dati prima di valutare nuove idee.'
    if (!ideas.length) return 'Nessuna idea supera i controlli. Apri Metodo per vedere le esclusioni.'
    if (invalid) return 'Inserisci un P/E positivo e un dividendo non negativo.'
    if (!matched) return 'Nessuna idea corrisponde ai filtri.'
    return `${picks.length} in evidenza · ${filtered ? 'Dopo i filtri' : 'Idonei'}: ${matched} su ${total}`
  }
  return (
    <div className="opportunities">
      <div className="panel-title">
        <h2>Idee da approfondire</h2>
        {demo && <small>Simulazione al {dateLabel(asOf)}</small>}
      </div>
      <p>
        Al massimo {limit} idee: P/E contenuto o competitivo nel settore, con una conferma dal prezzo o dal
        dividendo.
      </p>
      {children}
      {!demo && (
        <small>
          Screener EODHD · fino ai 100 titoli a maggiore capitalizzazione. Analisi e bilanci a consumo, solo
          su richiesta. Filtri locali.
        </small>
      )}
      <details>
        <summary>Metodo{total > 0 && ` · ${total - ideas.length} esclusi su ${total}`}</summary>
        <p>
          <b>Multiplo contenuto.</b> P/E da {rules.minPE} a {rules.valuePE}× con rialzo di almeno +
          {rules.momentum}% in 5 sedute o rendimento da dividendo da {rules.income}%.
        </p>
        <p>
          <b>Confronto settoriale.</b> P/E oltre {rules.valuePE} e fino a {rules.maxPE}×, non superiore alla
          mediana di almeno {rules.minPeers} altri titoli con utili positivi dello stesso settore, listino e
          data nel campione. Serve il rialzo di almeno +{rules.momentum}% in 5 sedute.
        </p>
        <p>
          P/E = chiusura rettificata di non oltre {rules.days} giorni di calendario / utile per azione
          positivo. Variazione a 5 sedute obbligatoria tra {rules.minWeek}% e +{rules.maxWeek}%. Esclusi i
          rendimenti da dividendo oltre l’{rules.maxYield}%. Se il dato manca, serve il rialzo.
        </p>
        <p>
          Prima i titoli con entrambe le conferme, poi quelli con una. A parità, P/E più basso, data più
          recente e ticker. Soglie indicative. Verifica valuta, ADR e periodo degli utili: la data riguarda
          solo il prezzo. Non è una raccomandazione.
        </p>
        {total > ideas.length && (
          <>
            <small>Prima causa di esclusione per ogni riga ricevuta</small>
            <ul>
              {Object.entries(excluded).map(([reason, count]) =>
                count ? (
                  <li key={reason}>
                    {reasons[reason as keyof typeof reasons]} <b>{count}</b>
                  </li>
                ) : null,
              )}
            </ul>
          </>
        )}
      </details>
      {ideas.length > 0 && (
        <details>
          <summary>Filtra le idee{filtered && ' · filtri attivi'}</summary>
          <div className="idea-filters">
            <label>
              Titolo o settore
              <input
                type="search"
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              />
            </label>
            <label>
              P/E massimo
              <input
                inputMode="decimal"
                placeholder={`${rules.maxPE}×`}
                value={filters.maxPE}
                onChange={(e) => setFilters({ ...filters, maxPE: e.target.value })}
              />
            </label>
            <label>
              Dividendo min. %
              <input
                inputMode="decimal"
                placeholder="Tutti"
                value={filters.minYield}
                onChange={(e) => setFilters({ ...filters, minYield: e.target.value })}
              />
            </label>
          </div>
        </details>
      )}
      <div className="idea-status" role="status">
        <p>{status()}</p>
        {filtered && ideas.length > 0 && (
          <button className="text-button" onClick={() => setFilters(noFilters)}>
            Azzera filtri
          </button>
        )}
      </div>
      {excluded.stale > 0 && excluded.stale < total && (
        <small className="amber">Esclusi per chiusura non aggiornata: {excluded.stale}.</small>
      )}
      {picks.length > 0 && (
        <div className="idea-grid">
          {picks.map((idea, index) => (
            <Card key={idea.code} idea={idea} rank={index + 1} {...actions} />
          ))}
        </div>
      )}
    </div>
  )
}
