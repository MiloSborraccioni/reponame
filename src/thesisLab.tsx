import { measuredFetch } from './meter.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ClipboardCheck } from 'lucide-react'
import { analystModel } from './analystModel'
import { CommitteeRoom } from './committeeRoom'
import { tokenUsage } from './committeeProtocol'
import { usageSummary, type Usage } from './committeeRun'
import { fmt, pct, type Book, type Position, type Thesis } from './book'
import { marketDate } from './market'
import type { Services } from './procurement'
import { prioritizedReport } from './sourcePriority'
import { archivedStatements, statementDelta, statementKey, statementSnapshot } from './statementHistory'
import { StatementMap } from './statementMap'
import type { Report } from './market'
import { changes, metrics, monitor } from './thesisMonitor'
import { editSection, outline, sectionText } from './thesisLabFields'
import { savedScenarios } from './valuationPaths'
import {
  archivedPriceDate,
  checkStatements,
  draftFields,
  ratioLines,
  reportCode,
  thesisEvidence,
  type Draft,
  type Statements,
} from './thesisEvidence'
import {
  draftLimit,
  perspectives,
  previewInput,
  reviewTokenCap,
  validateRequest,
  validReview,
  type Review,
} from './thesisProtocol'
import './thesisLab.css'

type Props = {
  book: Book
  expanded?: boolean
  onRecord?: (reports: Statements | undefined) => void
  s: Position
  thesis: Thesis
  apply: (next: Thesis) => void
  services: Pick<Services, 'market' | 'eulerpool' | 'ai'>
}
type Field = keyof Draft
type Answer = { review: Review; model: string; input: string; usage: Usage }

function Outline({ thesis, apply, busy }: Pick<Props, 'thesis' | 'apply'> & { busy: boolean }) {
  const filled = outline.filter((section) => sectionText(thesis, section).trim()).length
  return (
    <details>
      <summary>
        Traccia guidata · {filled}/{outline.length} voci
      </summary>
      <div className="tl-stack">
        <small>
          Scrivi i tuoi criteri, non ordini. Ogni voce aggiorna una riga della bozza in «Tesi» o «Indicatori».
          Solo «Salva tesi» crea una revisione.
        </small>
        {outline.map((section) => {
          const [field, label, hint] = section
          return (
            <label key={label} className="tl-field">
              {label} · {draftFields[field]}
              <small>{hint}</small>
              <textarea
                rows={2}
                autoComplete="off"
                spellCheck={false}
                value={sectionText(thesis, section)}
                disabled={busy}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault()
                }}
                onChange={(e) => apply(editSection(thesis, section, e.target.value))}
              />
            </label>
          )
        })}
        <small>
          Aggiorna la voce trimestrale a ogni pubblicazione e confrontala nel monitor con la revisione
          precedente.
        </small>
      </div>
    </details>
  )
}

function Monitor({
  book,
  s,
  thesis,
  apply,
  reports,
  busy,
  modeled,
}: Omit<Props, 'services'> & {
  reports?: Statements
  busy: boolean
  modeled: boolean
}) {
  const revisions = book.revisions?.[s.id] ?? []
  const [index, select] = useState(() =>
    revisions.length > 1 && !changes(revisions[0], thesis).length ? 1 : 0,
  )
  const before = revisions[index]
  const delta = before ? changes(before, thesis) : []
  const scenario = modeled ? savedScenarios(book.models?.[s.id], s.price) : []
  const state = monitor(thesis, reports, scenario[0]?.gap < 0, before?.date)
  const [period, setPeriod] = useState('Trimestre')
  const [metric, setMetric] = useState<string>(metrics.salesYoY)
  const [value, setValue] = useState('0')
  const line = `[Test] ${period} · ${metric} < ${value.replace('.', ',')}%`
  return (
    <div className="tl-monitor tl-stack">
      <div aria-live="polite">
        <small>Monitor locale · Bozza</small>
        <strong>{state.status}</strong>
        {state.pressure.map((item) => (
          <small key={String(item)} className="amber">
            {item}
          </small>
        ))}
      </div>
      <small>
        {reports?.conflict
          ? 'Fonti discordanti · Test sospesi'
          : reports
            ? `${reports.source} al ${reports.asOf} · ${reports.gaps.length ? 'Copertura parziale' : 'Periodi disponibili'}`
            : 'Bilanci non caricati'}{' '}
        · Il prezzo e le parole chiave non invalidano la tesi. Conferma ogni condizione manualmente.
      </small>
      {scenario.length > 0 && (
        <div>
          <div className="tl-paths">
            {scenario.map((p) => (
              <div key={p.name}>
                <small>{p.name}</small>
                <b className={p.gap < 0 ? 'red' : 'green'}>{pct(p.gap)}</b>
              </div>
            ))}
          </div>
          <small>
            Scarto valore/prezzo · Crescita ±5 pp e P/E ±20% · Fonte locale: {book.models![s.id].source}
          </small>
        </div>
      )}
      {state.rules.map((r, i) => (
        <div key={i}>
          <b>{r.line}</b>
          <small className={r.breached ? 'amber' : ''}>{r.status}</small>
        </div>
      ))}
      <details>
        <summary>Aggiungi test di invalidazione</summary>
        <div className="tl-stack">
          <small>
            Una riga per test. Confronto con l’ultimo periodo verificato, senza interpretare le altre
            condizioni. Salva la tesi per conservarlo.
          </small>
          <label>
            Periodo
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option>Trimestre</option>
              <option>Esercizio</option>
            </select>
          </label>
          <label>
            Indicatore
            <select value={metric} onChange={(e) => setMetric(e.target.value)}>
              {Object.values(metrics).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Inferiore a (%)
            <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          <button
            type="button"
            className="secondary"
            disabled={
              busy || !/^-?\d{1,5}([.,]\d{1,2})?$/.test(value) || state.rules.some((r) => r.line === line)
            }
            onClick={() =>
              apply({
                ...thesis,
                invalid: [thesis.invalid, line].filter(Boolean).join('\n'),
              })
            }
          >
            Aggiungi alla bozza
          </button>
        </div>
      </details>
      {before ? (
        <div>
          <label>
            Confronta la bozza con
            <select value={index} onChange={(e) => select(Number(e.target.value))}>
              {revisions.map((r, i) => (
                <option key={i} value={i}>
                  {r.date} · Revisione {revisions.length - i}
                </option>
              ))}
            </select>
          </label>
          {delta.length ? (
            delta.map((d) => (
              <p key={d.field}>
                <b>{d.field}</b> · {d.before || '—'} → {d.after || '—'}
              </p>
            ))
          ) : (
            <small>Nessuna modifica alla tesi.</small>
          )}
          <small>Le revisioni conservano il testo e le soglie, non i bilanci o i prezzi storici.</small>
        </div>
      ) : (
        <small>Salva una prima revisione per confrontare le modifiche.</small>
      )}
    </div>
  )
}

function Proposal({
  draft,
  thesis,
  apply,
  busy,
}: {
  draft: Draft
  thesis: Thesis
  apply: Props['apply']
  busy: boolean
}) {
  function insert(field: Field) {
    if (thesis[field] && !window.confirm(`Sostituire il testo di «${draftFields[field]}» nella bozza?`))
      return
    apply({ ...thesis, [field]: draft[field] })
  }
  return (
    <div className="tl-stack">
      <small>Modifica un campo per volta. Solo «Salva tesi» crea una revisione.</small>
      {(Object.keys(draftFields) as Field[]).map((field) => {
        const same = thesis[field] === draft[field]
        return (
          <div className="tl-field" key={field}>
            <strong>{draftFields[field]}</strong>
            {thesis[field] && !same && <small>Ora: {thesis[field]}</small>}
            <p>{draft[field]}</p>
            <button type="button" className="secondary" disabled={busy || same} onClick={() => insert(field)}>
              {same ? 'Già in bozza' : `Usa in bozza · ${draftFields[field]}`}
            </button>
          </div>
        )
      })}
    </div>
  )
}

function Figures({ reports }: { reports: Statements }) {
  return (
    <div className="tl-stack">
      <strong>
        {reports.source} · fonte al {reports.asOf}
      </strong>
      {[reports.annual, reports.quarter].map(
        (row, i) =>
          row && (
            <div key={i}>
              <b>
                {i ? '[T] Trimestre' : '[A] Esercizio'} · {row.date}
              </b>
              <small>{row.previous ? `Omologo: ${row.previous}` : 'Senza omologo'}</small>
              {ratioLines(row).map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          ),
      )}
      <small>
        a/a: stesso periodo un anno prima (±7 giorni). pp: punti percentuali. FCF: cassa libera. — dato
        assente, non confrontabile o base non significativa. Nessuna conversione valutaria.
      </small>
    </div>
  )
}

export function ThesisLab(props: Props) {
  const { s, book, services } = props
  // A reused ticker is not proof of continuity. Remount before any previous answer can paint.
  const key = JSON.stringify([
    s.id,
    s.isin,
    s.name,
    s.opened,
    s.exchange,
    s.currency,
    s.sector,
    book.demo,
    services.market,
    services.eulerpool,
    services.ai,
  ])
  return <Session key={key} {...props} />
}

function Session({ book, s, thesis, apply, services, expanded, onRecord }: Props) {
  const [reports, setReports] = useState<Statements>()
  const [originals, setOriginals] = useState<Report[]>([])
  const history = book.statementHistory?.[statementKey(s)] ?? []
  const snapshot = reports && statementSnapshot(s, reports, thesis.invalid)
  const latest = snapshot ?? history[0]
  const [when, select] = useState('')
  const older = history.filter((x) => x !== latest)
  const baseline = older.find((x) => x.captured === when) ?? older[0]
  const deltas = latest && baseline ? statementDelta(baseline, latest) : []
  const online = useRef<HTMLDetailsElement>(null)
  const [draftSource, chooseDraft] = useState<'proposal' | 'personal'>()
  const [shareReports, setShareReports] = useState(false)
  const choices = { shareDraft: !!draftSource, shareReports }
  const [consent, setConsent] = useState('')
  const [answer, setAnswer] = useState<Answer>()
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<'report' | 'ai'>()
  const running = useRef<AbortController | null>(null)
  const inserted = useRef<Thesis | null>(null)
  const [panelBusy, lock] = useState(false)
  const busy = !!pending || panelBusy
  const code = reportCode(s)
  const priceDate = archivedPriceDate(book, s)
  // Only the local proposal may reuse dated archive evidence. An online
  // preview still requires a new verification and separate sharing consent.
  const archived = reports ? undefined : archivedStatements(book, s)
  const evidence = thesisEvidence(book, s, thesis, reports ?? archived)
  const { style, model, gaps } = evidence
  const input = previewInput(
    { strategy: style, currency: s.currency, demo: book.demo },
    model,
    reports,
    draftSource === 'proposal' ? evidence.reviewDraft : thesis,
    choices,
  )
  const request = { consent: true, ...choices, input }
  const context = validateRequest(request)
  const fingerprint = JSON.stringify([thesis, s.price, book.quoteDate, book.asOf, book.models?.[s.id]])

  function resetConsent() {
    chooseDraft(undefined)
    setShareReports(false)
    setConsent('')
  }
  function previewProposal() {
    if (busy || !online.current) return
    resetConsent()
    chooseDraft('proposal')
    online.current.open = true
    online.current.scrollIntoView({ block: 'start' })
  }
  function cancel(reason: string) {
    running.current?.abort()
    running.current = null
    setPending(undefined)
    setMessage(reason)
  }
  useLayoutEffect(() => {
    if (running.current)
      cancel('Dossier modificato: risposta scartata. Un invio già elaborato può essere addebitato.')
    else setMessage('')
    resetConsent()
    // Keep the other two suggestions available after an explicit one-field insertion.
    if (inserted.current !== thesis) setAnswer(undefined)
    inserted.current = null
    return () => running.current?.abort()
  }, [fingerprint])

  function start(task: 'report' | 'ai') {
    const controller = new AbortController()
    running.current = controller
    setPending(task)
    setAnswer(undefined)
    setMessage('')
    resetConsent()
    return controller
  }

  async function load() {
    if (running.current || !code || book.demo || !(services.market || services.eulerpool)) return
    const controller = start('report')
    setReports(undefined)
    setOriginals([])
    onRecord?.(undefined)
    try {
      const result = await prioritizedReport(
        code,
        services,
        AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
      )
      if (!controller.signal.aborted) {
        const verified = checkStatements(s, result, marketDate(code, Date.now()))
        setReports(verified)
        setOriginals(result.pair ? [result.pair.base, result.pair.other] : [result.report])
        if (statementSnapshot(s, verified, thesis.invalid)) onRecord?.(verified)
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(error instanceof Error ? error.message : 'Bilancio non disponibile.')
    } finally {
      if (!controller.signal.aborted) {
        running.current = null
        setPending(undefined)
      }
    }
  }

  async function review() {
    if (running.current || !services.ai || consent !== input || !context) return
    const controller = start('ai')
    try {
      const res = await measuredFetch('OpenAI', '/api/thesis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        mode: 'same-origin',
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(analystModel.timeoutMs + 5000)]),
        body: JSON.stringify(request),
      })
      const data = await res.json()
      if (controller.signal.aborted) return
      if (!res.ok || typeof data?.model !== 'string' || !validReview(data.review, context)) {
        setMessage(typeof data?.error === 'string' ? data.error : 'Revisione incompleta o non verificabile.')
        return
      }
      setAnswer({ review: data.review, model: data.model, input, usage: tokenUsage(data.usage) })
    } catch {
      if (!controller.signal.aborted) setMessage('Revisione non disponibile. Nessun tentativo automatico.')
    } finally {
      if (!controller.signal.aborted) {
        running.current = null
        setPending(undefined)
      }
    }
  }

  const proposal = (draft: Draft) => (
    <Proposal
      draft={draft}
      thesis={thesis}
      busy={busy}
      apply={(next) => {
        inserted.current = next
        apply(next)
      }}
    />
  )
  const canShare = !reports?.conflict && !!(reports?.annual || reports?.quarter)
  const fields = (Object.keys(draftFields) as Field[]).map((field) => thesis[field])
  const tooLong = fields.some((text) => text.length > draftLimit)
  const stop = (
    <button
      type="button"
      className="secondary"
      onClick={() => cancel('Richiesta interrotta. Un invio già elaborato può essere addebitato.')}
    >
      Interrompi
    </button>
  )
  return (
    <details className="thesis-lab" open={expanded}>
      <summary>
        <ClipboardCheck size={19} />
        <span>
          Comitato tesi
          <small>
            {book.demo ? 'Simulazione' : 'Analisi locale'} · {style} ·{' '}
            {gaps.length ? 'Parziale' : 'Con bilanci'}
          </small>
        </span>
        <ChevronDown size={16} />
      </summary>
      <div className="tl-stack">
        <div>
          <strong>
            [P] {s.id} · {style}
          </strong>
          <p>
            Prezzo archiviato: {fmt(s.price, 3)} {s.currency} · {priceDate || 'data non disponibile'}
          </p>
          <small>Il comitato usa il registro, anche se la testata mostra la quotazione in diretta.</small>
        </div>
        {services.ai && (
          <button type="button" className="secondary" disabled={busy} onClick={previewProposal}>
            Anteprima proposta per OpenAI · Nessun invio
          </button>
        )}
        <Monitor {...{ book, s, thesis, apply, reports, busy }} modeled={!!model} />
        <Outline {...{ thesis, apply, busy }} />
        {evidence.alerts.length > 0 && (
          <small className="amber">{evidence.alerts.join(' · ')}. Avvisi, non prove di invalidazione.</small>
        )}
        {evidence.missing.length > 0 && <small>Da completare: {evidence.missing.join(', ')}.</small>}
        <div>
          <b>Aspettative e riscontri</b>
          {archived && (
            <small>
              Riscontri e proposta locale: archivio {archived.source} al {archived.asOf}. Nessun nuovo
              controllo.
            </small>
          )}
          <p>
            {evidence.hurdle} {evidence.contrast}
          </p>
        </div>
        {model && (
          <details>
            <summary>[V] Ipotesi e stress del multiplo</summary>
            <p>
              Modello del {model.date} · prezzo del {model.priceDate} · {model.years}{' '}
              {model.years === 1 ? 'anno' : 'anni'}.
            </p>
            <p>Con P/E finale −20% serve una crescita EPS annua del {pct(model.compressed)}.</p>
            <p>
              Scarto valore/prezzo: base {pct(model.baseGap)}, prudente {pct(model.prudentGap)} (crescita −5
              pp, P/E −20%).
            </p>
            <small>Sconto invariato, dividendi esclusi. Ipotesi locali, non consenso.</small>
          </details>
        )}
        {book.demo ? (
          <small>Posizione simulata: bilanci reali esclusi.</small>
        ) : !s.isin ? (
          <small>
            Anche senza ISIN puoi creare o aggiornare la tesi: apri «Proposta locale», scegli i campi e
            controllali prima di salvare. Per i bilanci, usa «Cerca società e listino» in alto, verifica la
            sede e conferma l’ISIN per {s.id} in Titoli.
          </small>
        ) : !code ? (
          <small>Prima verifica ISIN, simbolo, sede e valuta della posizione.</small>
        ) : !services.market && !services.eulerpool ? (
          <small>Fonti di bilancio non configurate.</small>
        ) : (
          <>
            <button type="button" className="secondary" disabled={busy} onClick={load}>
              {reports ? 'Aggiorna bilanci' : 'Verifica bilanci'} · {code}
            </button>
            <small>
              Invia solo il codice alle fonti attive (
              {[services.market && 'EODHD', services.eulerpool && 'Eulerpool'].filter(Boolean).join(', ')}
              ). Controllo locale: {s.isin} · {s.currency}.
            </small>
          </>
        )}
        {pending === 'report' && (
          <>
            <small role="status">Verifica dei bilanci…</small>
            {stop}
          </>
        )}
        {reports && <Figures reports={reports} />}
        {originals.length > 0 && <StatementMap reports={originals} isin={s.isin} />}
        {latest && (
          <details className="filing-dossier">
            <summary>
              Evoluzione dei fondamentali · {latest.source} · {latest.captured}
            </summary>
            {snapshot && (
              <small>
                Salva la tesi per conservare questa verifica. Una per giorno, ultime 12. Nessun invio
                automatico all’AI.
              </small>
            )}
            {reports && !snapshot && (
              <small>Ultima verifica salvata. I nuovi dati non sono archiviabili.</small>
            )}
            {latest.rules.map((r) => (
              <small key={r.line}>
                {r.line} ·{' '}
                {r.breached === null ? 'non verificabile' : r.breached ? 'soglia violata' : 'nei limiti'}
              </small>
            ))}
            {baseline ? (
              <>
                <select
                  aria-label="Verifica di riferimento"
                  value={baseline.captured}
                  onChange={(e) => select(e.target.value)}
                >
                  {older.map((x) => (
                    <option key={x.captured} value={x.captured}>
                      {x.captured} · {x.source}
                    </option>
                  ))}
                </select>
                {deltas.length === 0 ? (
                  <small>Fonte diversa o periodi non confrontabili.</small>
                ) : (
                  deltas.map((d) => (
                    <small key={d.period + d.metric}>
                      {d.period === 'annual' ? 'Anno' : 'Trimestre'} · {d.metric} ·{' '}
                      {d.from === d.to ? 'revisione ' + d.from : `${d.from} → ${d.to}`} · {fmt(d.delta)} punti
                      %
                    </small>
                  ))
                )}
              </>
            ) : (
              <small>Occorrono due verifiche per misurare una variazione.</small>
            )}
          </details>
        )}
        {gaps.length > 0 && (
          <div className="tl-gaps">
            <b>Analisi parziale</b>
            {gaps.map((gap, i) => (
              <small key={i}>{gap}</small>
            ))}
          </div>
        )}
        {message && (
          <small role="alert" className="amber">
            {message}
          </small>
        )}
        {fields.some((v) => v.trim()) && (
          <div>
            <b>Confronto con la bozza</b>
            {evidence.checks.map((check) => (
              <p key={check}>{check}</p>
            ))}
            <small>
              Riscontro per parole chiave. Verifica manualmente soglie, periodi e condizioni scritte.
            </small>
          </div>
        )}
        <div>
          <b>Controtesi</b>
          <p>{evidence.counter}</p>
        </div>
        <div>
          <b>Prossima verifica</b>
          <p>{evidence.next}</p>
        </div>
        <details>
          <summary>Proposta locale · tre campi</summary>
          {proposal(evidence.draft)}
        </details>
        {services.ai ? (
          <details ref={online}>
            <summary>Revisione facoltativa · OpenAI</summary>
            <div className="tl-stack">
              <small>
                {analystModel.name} · un solo modello, più mandati. Una richiesta API a pagamento, massimo{' '}
                {reviewTokenCap} token in uscita incluso il ragionamento. Anche l’ingresso incide sul costo.
                Conservazione disattivata (store: false), non garanzia di conservazione zero.
              </small>
              <small>
                Profilo e rapporti del modello, senza importi, note o identificativi automatici. I dati
                possono essere riconoscibili. Controlla i testi prima di inviare.
              </small>
              <label className="check">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={draftSource === 'proposal'}
                  onChange={(e) => {
                    setConsent('')
                    chooseDraft(e.target.checked ? 'proposal' : undefined)
                  }}
                />
                Includi [D] la proposta locale senza nome né dati di bilancio, al posto dei testi personali
              </label>
              {draftSource === 'proposal' && !model && !shareReports && (
                <small className="amber">
                  Senza modello o bilanci, l’AI può discutere solo l’ipotesi, non verificare i risultati della
                  società.
                </small>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  disabled={busy || tooLong || !fields.some((v) => v.trim())}
                  checked={draftSource === 'personal'}
                  onChange={(e) => {
                    setConsent('')
                    chooseDraft(e.target.checked ? 'personal' : undefined)
                  }}
                />
                Includi [D] tesi, indicatori e invalidazione personali al posto della proposta
              </label>
              {tooLong && <small>Testi esclusi: massimo {draftLimit} caratteri per campo.</small>}
              {canShare && (
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={choices.shareReports}
                    onChange={(e) => {
                      setConsent('')
                      setShareReports(e.target.checked)
                    }}
                  />
                  Includi rapporti e date dei bilanci. Confermo i diritti di elaborazione con AI esterna.
                </label>
              )}
              {!choices.shareReports && (
                <small>Bilanci esclusi. Non trascrivere dati senza autorizzazione nei testi.</small>
              )}
              {pending === 'ai' ? (
                <>
                  <small role="status">Revisione in corso…</small>
                  {stop}
                </>
              ) : (
                <>
                  <strong>Anteprima esatta dei dati per OpenAI</strong>
                  <pre tabIndex={0}>{input}</pre>
                  {!context && (
                    <small className="amber">
                      {!model && !choices.shareDraft && !choices.shareReports
                        ? 'Per una revisione specifica, includi la bozza o i rapporti verificati, oppure salva un modello in Valutazioni. Il solo profilo non basta.'
                        : 'Contesto fuori limite o non verificabile.'}
                    </small>
                  )}
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={busy || !context}
                      checked={consent === input}
                      onChange={(e) => setConsent(e.target.checked ? input : '')}
                    />
                    Ho controllato l’anteprima e autorizzo un invio a pagamento a OpenAI per questo titolo.
                  </label>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || !context || consent !== input}
                    onClick={review}
                  >
                    Invia per revisione
                  </button>
                </>
              )}
              {message && <small className="amber">{message}</small>}
              <CommitteeRoom
                key={JSON.stringify([fingerprint, input, choices])}
                packet={{ scope: 'thesis', input, ...choices }}
                dossier={JSON.stringify([s.id, s.isin, s.name, s.opened, s.exchange, s.currency])}
                disabled={!!pending || !context}
                lock={lock}
              />
              {answer && (
                <>
                  <strong>Revisione · {answer.model}</strong>
                  <small>{usageSummary([answer.usage])}</small>
                  <small>Ipotesi da verificare. Si riferiscono alla bozza al momento dell’invio.</small>
                  <details>
                    <summary>Dati e riferimenti inviati</summary>
                    <pre tabIndex={0}>{answer.input}</pre>
                  </details>
                  {(Object.keys(perspectives) as (keyof typeof perspectives)[]).map((key) => (
                    <div key={key}>
                      <b>{perspectives[key]}</b>
                      <p>{answer.review[key]}</p>
                    </div>
                  ))}
                  {proposal(answer.review)}
                </>
              )}
            </div>
          </details>
        ) : (
          <small>Revisione OpenAI non configurata. La proposta locale è disponibile senza AI.</small>
        )}
      </div>
    </details>
  )
}
