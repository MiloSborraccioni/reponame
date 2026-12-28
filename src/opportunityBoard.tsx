import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Bookmark, Radar } from 'lucide-react'
import { dateLabel, fmt, pct } from './book'
import { marketDate, venues, type Candidate, type Report } from './market'
import { marketData, MarketError } from './marketData'
import { noFilters, opportunities, rules, shortlist, type Idea } from './opportunities'
import { OpportunityOutcomes, reasons, ScreenReasons } from './opportunityOutcomes'
import { modelLimit, reviewOpportunity, type Review } from './opportunityReview'
import { conflict, type Pair } from './reconciliation'
import './opportunities.css'

type Props = {
  rows?: Candidate[]
  euler?: boolean
  retryEuler?: (code: string) => void
  venue: string
  demo: boolean
  busy: boolean
  children: ReactNode
  checks: Record<string, Report | string>
  pairs?: Record<string, Pair>
  record: (code: string, result: Report | string) => void
  checking: (busy: boolean) => void
  saved: string[]
  toggle: (code: string) => void
  report: (code: string) => void
  radar?: (code: string) => void
}

const issues = {
  discrepancy: 'Confronto fonti da verificare',
  unsupported: 'Modello non applicabile',
  error: 'Errore di caricamento',
  incomplete: 'Dati insufficienti',
  excluded: 'Criteri non superati',
}

function Card({
  idea,
  review,
  rank,
  saved,
  busy,
  toggle,
  report,
  radar,
}: {
  idea: Idea
  rank: number
  review: Extract<Review, { status: 'qualified' }>
} & Pick<Props, 'saved' | 'busy' | 'toggle' | 'report' | 'radar'>) {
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
        <strong>{review.thesis}</strong>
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
      <div className="idea-analysis">
        <p>{review.operations}</p>
        <p>{review.cash}</p>
        <p>
          <b className="amber">Rischio · </b>
          {review.risk}
        </p>
        <details>
          <summary>Ultimi risultati e prova di tenuta</summary>
          <p>{review.interim}</p>
          <p>{review.stress}</p>
          <p>
            <b>Quando rivedere la tesi · </b>
            {review.watch}
          </p>
        </details>
      </div>
      <div className="idea-links">
        <button className="secondary" disabled={busy} onClick={() => report(code)}>
          Bilanci <ArrowUpRight aria-hidden />
        </button>
        {radar && (
          <button className="secondary" disabled={busy} onClick={() => radar(code)}>
            <Radar aria-hidden /> Radar
          </button>
        )}
      </div>
    </article>
  )
}

export function Opportunities({
  rows,
  venue,
  demo,
  children,
  checks,
  pairs,
  record,
  checking,
  euler,
  retryEuler,
  ...actions
}: Props) {
  const [filters, setFilters] = useState(noFilters)
  const [now, setNow] = useState(Date.now)
  const [progress, setProgress] = useState('')
  const [failure, setFailure] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  async function verify(batch: Candidate[]) {
    if (controller.current || demo || !batch.length) return
    const queue = new AbortController()
    controller.current = queue
    checking(true)
    setFailure('')
    try {
      for (const [i, { code }] of batch.entries()) {
        if (queue.signal.aborted) break
        setProgress(`${code} · ${i + 1} di ${batch.length}`)
        try {
          const result = await marketData<Report>(
            { action: euler ? 'eulerReport' : 'report', code },
            queue.signal,
          )
          if (
            result?.code !== code ||
            (euler && result.source !== 'Eulerpool') ||
            !Array.isArray(result.yearly) ||
            !Array.isArray(result.quarterly)
          )
            throw Error('Bilancio non riconducibile al titolo.')
          if (!queue.signal.aborted) record(code, result)
        } catch (e) {
          if (!queue.signal.aborted) {
            const message = (e as Error).message
            record(code, message)
            if (euler && e instanceof MarketError && e.status === 422) continue
            setFailure(`Verifica interrotta su ${code}: ${message}`)
          }
          break
        }
      }
    } finally {
      controller.current = null
      setProgress('')
      checking(false)
    }
  }
  // Expire yesterday's results even when the tab stays open. No network refresh.
  useEffect(() => {
    setFailure('')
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
  const { ideas, excluded, rejected: screenFailures } = opportunities(rows ?? [], venue, asOf)
  const { picks, matched, invalid } = shortlist(ideas, filters)
  const selected: {
    idea: Idea
    review: Extract<Review, { status: 'qualified' }>
  }[] = []
  const pending: Idea[] = []
  const rejected: { idea: Idea; reason: string; issue: keyof typeof issues }[] = []
  for (const idea of picks) {
    const result = checks[idea.code]
    const unsupported = modelLimit(idea)
    if (unsupported || typeof result === 'string') {
      rejected.push({
        idea,
        reason: unsupported ?? String(result),
        issue: unsupported ? 'unsupported' : 'error',
      })
    } else if (!result) pending.push(idea)
    else {
      const review = reviewOpportunity(idea, result, asOf)
      const discrepancy = conflict(result, pairs?.[idea.code], asOf)
      if (discrepancy) rejected.push({ idea, reason: discrepancy, issue: 'discrepancy' })
      else if (review.status === 'qualified') selected.push({ idea, review })
      else rejected.push({ idea, reason: review.reason, issue: review.status })
    }
  }
  const batch = pending.slice(0, euler ? 4 : 8)
  const filtered = Object.values(filters).some(Boolean)
  const total = rows?.length ?? 0
  function status() {
    if (progress) return `Verifica bilanci · ${progress}`
    if (actions.busy) return 'Analisi in corso…'
    if (!rows) return euler ? '' : 'Seleziona un listino e tocca Analizza.'
    if (!total)
      return euler
        ? 'Non ci sono ancora dati utilizzabili per la selezione.'
        : 'Nessun dato disponibile per questo listino. Non è possibile valutare i titoli.'
    if (excluded.stale === total)
      return 'Tutte le chiusure sono datate. Aggiorna i dati prima di valutare nuove idee.'
    if (!ideas.length) return 'Nessun titolo supera la preselezione.'
    if (invalid) return 'Inserisci un P/E positivo e un dividendo non negativo.'
    if (!matched) return 'Nessun candidato corrisponde ai filtri.'
    if (!selected.length)
      return pending.length
        ? 'Nessuna conferma finora. Restano bilanci da verificare.'
        : 'Nessuna opportunità confermata dai dati disponibili.'
    return ''
  }
  return (
    <div className="opportunities">
      <div className="panel-title">
        <h2>{euler ? `${venues[venue as keyof typeof venues]} · Eulerpool` : 'Opportunità dai bilanci'}</h2>
        {demo && <small>Simulazione al {dateLabel(asOf)}</small>}
      </div>
      <p>
        Il prezzo e il dividendo servono a trovare candidati. In selezione entrano solo le aziende che
        superano anche i controlli su crescita, margini, cassa, debito e tenuta della valutazione.
      </p>
      {children}
      {!demo && !euler && (
        <small>
          EODHD · fino ai 100 titoli a maggiore capitalizzazione del listino. Lo screener e i bilanci
          consumano quota solo su richiesta. Filtri locali.
        </small>
      )}
      <details>
        <summary>Metodo{total > 0 && ` · ${ideas.length} candidati su ${total} titoli`}</summary>
        {euler && (
          <p>
            Il confronto usa soltanto i titoli esaminati in questa prova, non tutto il listino. Il P/E
            calcolato da prezzo ed EPS e il P/E dichiarato provengono entrambi da Eulerpool. La variazione usa
            le ultime sei chiusure definitive disponibili in un massimo di dieci giorni, senza ricostruire
            eventuali sedute mancanti.
          </p>
        )}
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
          <b>Risultati.</b> Due esercizi confrontabili in valuta di quotazione, ultimo entro 550 giorni.
          Ricavi e utile non in calo (almeno +10% entrambi sopra 16×), margine operativo positivo e in calo di
          massimo 1 punto. Se c’è un trimestre successivo, si controlla anche quello su base annua, senza
          pretendere il +10%. Ultimo periodo entro 210 giorni.
        </p>
        <p>
          <b>Cassa e debito.</b> Cassa libera positiva in entrambi gli esercizi. Nell’ultimo, cassa operativa
          positiva, cassa libera almeno al 60% dell’utile e debito netto non superiore al patrimonio positivo.
          Modello non applicato a finanziari, immobiliari o settori ignoti.
        </p>
        <p>
          <b>Tenuta del prezzo.</b> Il P/E dei fondamentali deve differire al massimo del 15% da quello dello
          screener. Anche con EPS −10% a prezzo invariato, il più alto dei due deve restare entro 16× o 35×
          secondo la fascia e, quando disponibile, entro la mediana del settore.
        </p>
        {!demo && (
          <p>
            La conferma riguarda la fonte selezionata. Se richiedi il confronto tra i bilanci, la conferma
            viene sospesa in questa sessione se non si possono verificare identità e periodo, non ci sono voci
            confrontabili o uno scarto supera il 2%. Le voci mancanti non sono zeri.
          </p>
        )}
        <p>
          Prima i titoli con entrambe le conferme di mercato, poi P/E più basso, data più recente e ticker.
          Soglie indicative, non raccomandazioni. Verifica classe, ADR, periodo degli utili ed eventi
          straordinari. La data del prezzo non è la data del bilancio.
        </p>
      </details>
      {ideas.length > 0 && (
        <details>
          <summary>Filtra i candidati{filtered && ' · filtri attivi'}</summary>
          <div className="idea-filters">
            <label>
              Titolo o settore
              <input
                type="search"
                disabled={actions.busy}
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              />
            </label>
            <label>
              P/E massimo
              <input
                inputMode="decimal"
                disabled={actions.busy}
                placeholder={`${rules.maxPE}×`}
                value={filters.maxPE}
                onChange={(e) => setFilters({ ...filters, maxPE: e.target.value })}
              />
            </label>
            <label>
              Dividendo min. %
              <input
                inputMode="decimal"
                disabled={actions.busy}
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
          <button className="text-button" disabled={actions.busy} onClick={() => setFilters(noFilters)}>
            Azzera filtri
          </button>
        )}
      </div>
      {failure && (
        <p role="alert" className="error">
          {failure}
        </p>
      )}
      {excluded.stale > 0 && excluded.stale < total && (
        <small className="amber">Esclusi per chiusura non aggiornata: {excluded.stale}.</small>
      )}
      {progress ? (
        <button className="secondary" onClick={() => controller.current?.abort()}>
          Interrompi verifica
        </button>
      ) : (
        batch.length > 0 &&
        !demo && (
          <div className="idea-verify">
            <button className="primary" disabled={actions.busy} onClick={() => void verify(batch)}>
              Verifica {batch.length} {batch.length === 1 ? 'bilancio' : 'bilanci'}
            </button>
            <small>
              {euler ? 'Fino a 4 richieste Eulerpool per titolo.' : 'Una richiesta EODHD per titolo.'} Solo
              per i candidati filtrati.{' '}
              {pending.length > batch.length && `Puoi proseguire a gruppi di ${batch.length}.`}
            </small>
          </div>
        )
      )}
      {total > 0 && (
        <OpportunityOutcomes
          total={total}
          invalid={invalid}
          counts={{
            screened: total - ideas.length,
            pending: pending.length,
            rejected: rejected.length,
            selected: selected.length,
          }}
        >
          {(active) => {
            if (active === 'screened') return <ScreenReasons excluded={excluded} rejected={screenFailures} />
            if (active === 'selected')
              return (
                <div className="idea-grid">
                  {selected.map(({ idea, review }, index) => (
                    <Card key={idea.code} idea={idea} review={review} rank={index + 1} {...actions} />
                  ))}
                </div>
              )
            const items =
              active === 'pending' ? pending.map((idea) => ({ idea, issue: null, reason: null })) : rejected
            return (
              <ul className="outcome-list">
                {items.map(({ idea, reason, issue }) => (
                  <li key={idea.code}>
                    <span>
                      {idea.name} · {idea.code}
                      {issue ? (
                        <small>
                          <strong>{issues[issue]}</strong> · {reason}
                        </small>
                      ) : (
                        <small>
                          P/E {fmt(idea.pe)}× · 5 sedute {pct(idea.week)} · Dividendo{' '}
                          {idea.yieldPct === null ? 'n.d.' : `${fmt(idea.yieldPct)}%`}
                        </small>
                      )}
                    </span>
                    {retryEuler && (issue === 'incomplete' || issue === 'error') && (
                      <button
                        className="text-button"
                        disabled={actions.busy}
                        onClick={() => retryEuler(idea.code)}
                      >
                        Riesamina con Eulerpool
                      </button>
                    )}
                    {!demo && issue && issue !== 'error' && typeof checks[idea.code] === 'object' && (
                      <button
                        className="text-button"
                        disabled={actions.busy}
                        onClick={() => actions.report(idea.code)}
                      >
                        Bilancio
                      </button>
                    )}
                    {!demo && (!issue || issue === 'error') && (
                      <button
                        className="text-button"
                        disabled={actions.busy}
                        onClick={() => void verify([idea])}
                      >
                        {issue ? 'Riprova' : 'Verifica'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )
          }}
        </OpportunityOutcomes>
      )}
      {euler && rows && rows.length > 0 && (
        <details className="euler-results" open={rows.length <= 6}>
          <summary>Dati Eulerpool · {rows.length} titoli analizzati</summary>
          <small>
            Bilancio anche fuori selezione: fino a 4 richieste per titolo. Aprirlo non modifica i criteri.
          </small>
          <ul>
            {rows.map((r) => {
              const reason = screenFailures.get(r.code)
              const result = checks[r.code]
              const ready = result && typeof result !== 'string'
              return (
                <li key={r.code}>
                  <span>
                    <b>{r.code}</b> · {r.name} · {r.sector || 'Settore non disponibile'}
                    <small>
                      {dateLabel(r.date)} · {fmt(r.price)} € · P/E{' '}
                      {r.eps && r.eps > 0 ? `${fmt(r.price / r.eps)}×` : 'n.d.'} · 5 sedute{' '}
                      {r.week !== null ? pct(r.week) : 'n.d.'} · EPS{' '}
                      {r.eps !== null ? `${fmt(r.eps)} €` : 'n.d.'} · Dividendo{' '}
                      {r.yieldPct !== null ? `${fmt(r.yieldPct)}%` : 'n.d.'}
                    </small>
                    <small>
                      {reason ? reasons[reason] : 'Supera la preselezione'}
                      {typeof result === 'string' ? ` · ${result}` : ''}
                    </small>
                  </span>
                  <button
                    className="text-button"
                    disabled={actions.busy}
                    onClick={() => (ready ? actions.report(r.code) : void verify([r]))}
                  >
                    {ready ? 'Apri bilancio' : result ? 'Riprova' : 'Carica bilancio'}
                  </button>
                </li>
              )
            })}
          </ul>
        </details>
      )}
    </div>
  )
}
