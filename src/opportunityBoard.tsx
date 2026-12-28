import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Bookmark, Radar } from 'lucide-react'
import { analyze, dateLabel, fmt, pct, type Analysis, type Book } from './book'
import { CompareIdeas, IdeaScenarios, portfolioFit, SectorChecks } from './opportunityTools'
import { marketDate, validCode, venues, type Candidate, type Report } from './market'
import { MarketError } from './marketData'
import { Intraday } from './intraday'
import { incompleteScreen, researchReport, preferEuler } from './sourcePriority'
import { statementNote } from './statementNote'
import { validIsin } from './isin'
import { strategies } from './opportunityStrategies'
import {
  missingMetrics,
  missingSector,
  noFilters,
  opportunities,
  rules,
  shortlist,
  type Idea,
  type Strategy,
} from './opportunities'
import { OpportunityOutcomes, reasons, ScreenReasons } from './opportunityOutcomes'
import { modelLimit, reviewOpportunity, sameListing, sectorEvidence, type Review } from './opportunityReview'
import { conflict, type Pair } from './reconciliation'
import './opportunities.css'

type Props = {
  book?: Book
  strategy?: Strategy
  chooseStrategy?: (strategy: Strategy) => void
  rows?: Candidate[]
  euler?: boolean
  retryEuler?: (code: string) => void
  missing?: Record<string, string>
  savePair?: (pair: Pair) => void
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
  error: 'Errore di caricamento',
  excluded: 'Criteri non superati',
}

function PartialAnalysis({ report }: { report: Report }) {
  const note = statementNote(report, !!report.yearly.length)
  return (
    <span className="quality-note">
      <small>
        {report.source ?? 'EODHD'} · {note.context}
      </small>
      <b>{note.title}</b>
      {note.positives.slice(0, 2).map((text) => (
        <small key={text}>{text}</small>
      ))}
      {note.risks.slice(0, 2).map((text) => (
        <small className="amber" key={text}>
          {text}
        </small>
      ))}
      <small>Da verificare · {note.watch}</small>
    </span>
  )
}

function Card({
  idea,
  holdings,
  review,
  rank,
  saved,
  busy,
  toggle,
  report,
  source,
  radar,
}: {
  idea: Idea
  holdings?: Analysis
  rank: number
  source?: string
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
          <small>{[code, sector, source && idea.isin, source].filter(Boolean).join(' · ')}</small>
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
          Storico · Chiusura rett. {fmt(price, price < 1 ? 4 : 2)} {code.endsWith('.US') ? '$' : '€'} ·{' '}
          {dateLabel(date)}
        </small>
        {source && <Intraday code={code} isin={idea.isin} />}
      </div>
      <div className="idea-analysis">
        <p>{review.operations}</p>
        <p>{review.cash}</p>
        <p>
          <b className="green">Catalizzatore da verificare · </b>
          {review.catalyst}
        </p>
        <p>
          <b className="amber">Rischio · </b>
          {review.risk}
        </p>
        <details>
          <summary>Ultimi risultati e prova di tenuta</summary>
          <p>{review.interim}</p>
          <p>{review.stress}</p>
        </details>
        <p>{review.watch}</p>
        {holdings && (
          <p className="idea-fit">
            <b>Nel portafoglio · </b>
            {portfolioFit(idea, holdings)}
          </p>
        )}
        <IdeaScenarios idea={idea} />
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
  book,
  strategy: controlledStrategy,
  chooseStrategy,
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
  missing = {},
  savePair,
  ...actions
}: Props) {
  const [localStrategy, chooseLocal] = useState<Strategy>('core')
  const holdings = useMemo(() => (book && !book.demo && !demo ? analyze(book) : undefined), [book, demo])
  const strategy = controlledStrategy ?? localStrategy
  const [filters, setFilters] = useState(noFilters)
  const [now, setNow] = useState(Date.now)
  const [progress, setProgress] = useState('')
  const [failure, setFailure] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  async function verify(batch: { code: string }[]) {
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
          const idea = ideas.find((i) => i.code === code)
          const firstEuler = !!euler || (!!savePair && preferEuler(code))
          const result = await researchReport(code, idea, firstEuler, !!savePair, asOf, queue.signal)
          if (queue.signal.aborted) break
          const previous = checks[code]
          if (result.pair) savePair?.(result.pair)
          else if (typeof previous === 'object' && previous.source !== result.report.source)
            savePair?.({ base: previous, other: result.report })
          record(code, result.report)
          if (result.note) {
            setFailure(`${code} · ${result.note}`)
            if (result.stop) break
          }
        } catch (e) {
          if (!queue.signal.aborted) {
            const message = (e as Error).message
            if (typeof checks[code] !== 'object') record(code, message)
            if (e instanceof MarketError && [400, 422].includes(e.status)) continue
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
  const lens = strategies[strategy]
  const { ideas, excluded, rejected: screenFailures } = opportunities(rows ?? [], venue, asOf, strategy)
  const { picks, matched, invalid } = shortlist(ideas, filters)
  const selected: {
    idea: Idea
    review: Extract<Review, { status: 'qualified' }>
  }[] = []
  const pending: Idea[] = []
  const rejected: { idea: Idea; reason: string; issue: keyof typeof issues }[] = []
  const partial: { code: string; reason: string; name?: string; idea?: Idea }[] = []
  const economic = { ...excluded }
  let qualityRows = 0
  for (const key of Object.keys(excluded) as (keyof typeof excluded)[]) {
    if (!incompleteScreen.has(key)) continue
    qualityRows += excluded[key]
    economic[key] = 0
  }
  for (const [code, reason] of screenFailures) {
    if (!incompleteScreen.has(reason)) continue
    const row = rows?.find((r) => r.code === code)
    const gaps = row && reason === 'missing' ? missingMetrics(row) : []
    partial.push({
      code,
      reason: gaps.length ? `Da recuperare: ${gaps.join(', ')}.` : reasons[reason],
      name: row?.name,
    })
  }
  const extras = Object.entries(missing).filter(([code]) => !rows?.some((r) => r.code === code))
  for (const [code, reason] of extras) partial.push({ code, reason })
  const screenOnly = qualityRows + extras.length
  const anonymous = rows?.filter((row) => !row?.code).length ?? 0
  for (const idea of picks) {
    const result = checks[idea.code]
    const unsupported = modelLimit(idea)
    if (unsupported) {
      partial.push({ code: idea.code, idea, reason: unsupported })
    } else if (!idea.isin || !validIsin(idea.isin)) {
      partial.push({
        code: idea.code,
        idea,
        reason: 'ISIN del titolo non verificabile. Riesamina la quotazione prima di confermare il bilancio.',
      })
    } else if (typeof result === 'string') partial.push({ code: idea.code, idea, reason: issues.error })
    else if (!result) pending.push(idea)
    else {
      const review = reviewOpportunity(idea, result, asOf)
      const discrepancy = conflict(result, pairs?.[idea.code], asOf)
      if (discrepancy) partial.push({ code: idea.code, idea, reason: discrepancy })
      else if (review.status === 'incomplete') partial.push({ code: idea.code, idea, reason: review.reason })
      else if (review.status === 'qualified') selected.push({ idea, review })
      else rejected.push({ idea, reason: review.reason, issue: review.status })
    }
  }
  const qualityCount = screenOnly + partial.filter((item) => item.idea).length
  const canLoad = (code: string) => validCode(code) && code.endsWith(`.${venue}`)
  const research = partial.filter(({ code }) => canLoad(code) && !checks[code]).slice(0, 4)
  const batch = pending.slice(0, euler || savePair ? 4 : 8)
  const filtered = Object.values(filters).some(Boolean)
  const total = (rows?.length ?? 0) + extras.length
  function status() {
    if (progress) return `Verifica bilanci · ${progress}`
    if (actions.busy) return 'Analisi in corso…'
    if (qualityCount && !selected.length && !pending.length)
      return 'Analisi aperte: i dati mancanti non sono un giudizio negativo sul titolo.'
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
        <b>Chiusure giornaliere storiche, non quotazioni intraday.</b> Il prezzo e il dividendo servono a
        trovare candidati. In selezione entrano solo le aziende che superano anche i controlli su crescita,
        margini, cassa, debito e tenuta della valutazione.
      </p>
      {children}
      <section className="strategy-deck" aria-label="Strategie di ricerca">
        <div className="strategy-choice">
          {(Object.keys(strategies) as Strategy[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === strategy}
              disabled={actions.busy}
              onClick={() => (chooseStrategy ?? chooseLocal)(key)}
            >
              <strong>{strategies[key].name}</strong>
              <small>{strategies[key].focus}</small>
            </button>
          ))}
        </div>
        <div aria-live="polite">
          <b>{lens.name} · </b>
          {lens.criteria}
          <small>Ipotesi da verificare · {lens.catalyst}</small>
          <small>Invalidazione · {lens.invalid}</small>
        </div>
      </section>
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
            Il confronto usa soltanto i titoli esaminati della stessa fonte, non tutto il listino. Prezzo ed
            EPS provengono da Eulerpool o, in caso di recupero, entrambi da EODHD. Se il bilancio è incompleto
            si prova l’altra fonte, se disponibile. Il secondo P/E è quello del bilancio indicato nella
            scheda. La variazione usa le ultime sei chiusure definitive disponibili in un massimo di dieci
            giorni, senza ricostruire eventuali sedute mancanti.
          </p>
        )}
        <p>
          <b>Multiplo contenuto.</b> P/E da {rules.minPE} a {rules.valuePE}×. Solo la Selezione richiede
          rialzo o dividendo; la Tattica richiede forza del prezzo. Le altre strategie non richiedono slancio.
        </p>
        <p>
          <b>Confronto settoriale.</b> P/E oltre {rules.valuePE} e fino a {rules.maxPE}×, non superiore alla
          mediana di almeno {rules.minPeers} altri titoli con utili positivi dello stesso settore, listino e
          data nel campione. Nella Selezione serve un rialzo di almeno +{rules.momentum}% in 5 sedute.
        </p>
        <p>
          P/E = chiusura rettificata di non oltre {rules.days} giorni di calendario / utile per azione
          positivo. Variazione a 5 sedute obbligatoria tra {rules.minWeek}% e +{rules.maxWeek}%. Esclusi i
          rendimenti da dividendo oltre l’{rules.maxYield}%.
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
          Finanziari e immobiliari restano in ricerca: le soglie settoriali sono ipotesi di lavoro, non minimi
          normativi. Una conferma richiede ISIN valido e coincidente e stesso listino.
        </p>
        <p>
          <b>Tenuta del prezzo.</b> Il P/E dei fondamentali deve differire al massimo del 15% da quello dello
          screener. Anche con EPS −10% a prezzo invariato, il più alto dei due deve restare entro 16× o 35×
          secondo la fascia e, quando disponibile, entro la mediana del settore.
        </p>
        {!demo && (
          <p>
            I bilanci vengono verificati separatamente, senza combinare le voci. In caso di confronto la
            conferma viene sospesa in questa sessione se non si possono verificare identità e periodo, non ci
            sono voci confrontabili o uno scarto supera il 2%. Le voci mancanti non sono zeri.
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
      {qualityCount > 0 && !demo && (
        <small>
          Analisi da completare · Esamina i bilanci anche senza prezzo o multipli affidabili. La conferma
          resta sospesa finché mancano riscontri.
        </small>
      )}
      {!demo && savePair && (batch.length > 0 || qualityCount > 0) && (
        <small>
          Recupero automatico se necessario · fino a 4 richieste Eulerpool e 1 EODHD per titolo, senza sommare
          o mediare i dati.
        </small>
      )}
      {!demo && !progress && research.length > 0 && (
        <button className="secondary" disabled={actions.busy} onClick={() => void verify(research)}>
          Analizza anche con dati parziali · {research.length}
        </button>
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
              {savePair
                ? ''
                : euler
                  ? 'Fino a 4 richieste Eulerpool per titolo.'
                  : 'Una richiesta EODHD per titolo.'}{' '}
              Solo per i candidati filtrati.{' '}
              {pending.length > batch.length && `Puoi proseguire a gruppi di ${batch.length}.`}
            </small>
          </div>
        )
      )}
      {total > 0 && (
        <OpportunityOutcomes
          key={strategy}
          total={total}
          invalid={invalid}
          counts={{
            screened: total - ideas.length - screenOnly,
            quality: qualityCount,
            pending: pending.length,
            rejected: rejected.length,
            selected: selected.length,
          }}
        >
          {(active) => {
            if (active === 'screened') return <ScreenReasons excluded={economic} rejected={screenFailures} />
            if (active === 'quality')
              return (
                <>
                  {anonymous > 0 && (
                    <small>{anonymous} righe senza codice identificabile. Verifica il listino.</small>
                  )}
                  <ul className="outcome-list">
                    {partial.map(({ code, reason, idea, name }) => {
                      const report = checks[code]
                      const ready = typeof report === 'object'
                      const listing = idea ?? rows?.find((row) => row.code === code)
                      const title = idea?.name || name || (ready && report.name)
                      return (
                        <li key={`${code}:${listing?.isin}:${listing?.sector}`}>
                          <span>
                            <b>{code}</b> {title && `· ${title}`}
                            <small>{reason}</small>
                            {idea && (
                              <small>
                                P/E {fmt(idea.pe)}× · 5 sedute {pct(idea.week)} · {dateLabel(idea.date)}
                              </small>
                            )}
                            {ready && idea && modelLimit(idea) && !missingSector(idea.sector) ? (
                              <small className="quality-note">{sectorEvidence(idea, report, asOf)}</small>
                            ) : (
                              ready &&
                              (!idea || sameListing(idea, report)) && <PartialAnalysis report={report} />
                            )}
                            {typeof report === 'string' && <small className="amber">{report}</small>}
                          </span>
                          {listing?.sector && screenFailures.get(code) !== 'duplicate' && (
                            <SectorChecks sector={listing.sector} />
                          )}
                          {!demo && canLoad(code) && (
                            <>
                              {ready && (
                                <button
                                  className="text-button"
                                  disabled={actions.busy}
                                  onClick={() => actions.report(code)}
                                >
                                  Bilancio
                                </button>
                              )}
                              <button
                                className="text-button"
                                disabled={actions.busy}
                                onClick={() => void verify([{ code }])}
                              >
                                {report ? 'Riprova' : 'Analizza bilancio'}
                              </button>
                              {retryEuler && (
                                <button
                                  className="text-button"
                                  disabled={actions.busy}
                                  onClick={() => retryEuler(code)}
                                >
                                  Riesamina con Eulerpool
                                </button>
                              )}
                            </>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </>
              )
            if (active === 'selected')
              return (
                <>
                  {selected.length > 1 && <CompareIdeas ideas={selected.map((x) => x.idea)} />}
                  <div className="idea-grid">
                    {selected.map(({ idea, review }, index) => (
                      <Card
                        key={`${idea.code}:${idea.isin}:${idea.date}:${idea.pe}`}
                        idea={idea}
                        holdings={holdings}
                        review={review}
                        rank={index + 1}
                        source={
                          demo
                            ? undefined
                            : `Prezzo ${idea.recoveredBy ?? (euler ? 'Eulerpool' : 'EODHD')} · Bilancio ${(checks[idea.code] as Report).source ?? 'EODHD'}`
                        }
                        {...actions}
                      />
                    ))}
                  </div>
                </>
              )
            const items =
              active === 'pending' ? pending.map((idea) => ({ idea, issue: null, reason: null })) : rejected
            return (
              <ul className="outcome-list">
                {items.map(({ idea, reason, issue }) => (
                  <li key={idea.code}>
                    <div>
                      {idea.name} · {idea.code}
                      {issue ? (
                        <small>
                          <strong>{issues[issue]}</strong> · {reason}
                        </small>
                      ) : (
                        <small>
                          P/E {fmt(idea.pe)}× · 5 sedute {pct(idea.week)} · Dividendo{' '}
                          {idea.yieldPct === null ? 'n.d.' : `${fmt(idea.yieldPct)}%`} · Chiusura del{' '}
                          {dateLabel(idea.date)}
                        </small>
                      )}
                      {!demo && <Intraday code={idea.code} isin={idea.isin} />}
                    </div>
                    {!demo && issue && typeof checks[idea.code] === 'object' && (
                      <button
                        className="text-button"
                        disabled={actions.busy}
                        onClick={() => actions.report(idea.code)}
                      >
                        Bilancio
                      </button>
                    )}
                    {!demo && !issue && (
                      <button
                        className="text-button"
                        disabled={actions.busy}
                        onClick={() => void verify([idea])}
                      >
                        Verifica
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
          <summary>Dati di mercato · {rows.length} titoli analizzati</summary>
          <small>
            Bilancio anche fuori selezione: fino a 4 richieste Eulerpool{savePair && ' e 1 EODHD'} per titolo.
            Aprirlo non modifica i criteri.
          </small>
          <ul>
            {rows.map((r) => {
              const reason = screenFailures.get(r.code)
              const result = checks[r.code]
              const ready = result && typeof result !== 'string'
              return (
                <li key={r.code}>
                  <span>
                    <b>{r.code}</b> · {r.name} · {r.sector || 'Settore non disponibile'} ·{' '}
                    {r.recoveredBy ? 'Recuperato da EODHD' : 'Eulerpool'}
                    <small>
                      Chiusura del {dateLabel(r.date)} · {fmt(r.price)} € · P/E{' '}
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
