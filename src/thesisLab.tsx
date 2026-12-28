import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ClipboardCheck } from 'lucide-react'
import { analystModel } from './analystModel'
import { fmt, pct, type Book, type Position, type Thesis } from './book'
import { marketDate } from './market'
import type { Services } from './procurement'
import { prioritizedReport } from './sourcePriority'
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
  validateRequest,
  validReview,
  type Choices,
  type Review,
} from './thesisProtocol'
import './thesisLab.css'

type Props = {
  book: Book
  expanded?: boolean
  s: Position
  thesis: Thesis
  apply: (next: Thesis) => void
  services: Pick<Services, 'market' | 'eulerpool' | 'ai'>
}
type Field = keyof Draft
type Answer = { review: Review; model: string; input: string }
const defaults = { shareDraft: false, shareReports: false }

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

function Session({ book, s, thesis, apply, services, expanded }: Props) {
  const [reports, setReports] = useState<Statements>()
  const [choices, setChoices] = useState<Choices>(defaults)
  const [consent, setConsent] = useState('')
  const [answer, setAnswer] = useState<Answer>()
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<'report' | 'ai'>()
  const running = useRef<AbortController | null>(null)
  const inserted = useRef<Thesis | null>(null)
  const busy = !!pending
  const code = reportCode(s)
  const priceDate = archivedPriceDate(book, s)
  const evidence = thesisEvidence(book, s, thesis, reports)
  const { style, model, gaps } = evidence
  const input = previewInput(
    { strategy: style, currency: s.currency, demo: book.demo },
    model,
    reports,
    thesis,
    choices,
  )
  const request = { consent: true, ...choices, input }
  const context = validateRequest(request)
  const fingerprint = JSON.stringify([thesis, s.price, book.quoteDate, book.asOf, book.models?.[s.id]])

  function resetConsent() {
    setChoices(defaults)
    setConsent('')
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
    try {
      const result = await prioritizedReport(
        code,
        services,
        AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
      )
      if (!controller.signal.aborted) setReports(checkStatements(s, result, marketDate(code, Date.now())))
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
      const res = await fetch('/api/thesis', {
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
      setAnswer({ review: data.review, model: data.model, input })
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
        {evidence.alerts.length > 0 && (
          <small className="amber">{evidence.alerts.join(' · ')}. Avvisi, non prove di invalidazione.</small>
        )}
        {evidence.missing.length > 0 && <small>Da completare: {evidence.missing.join(', ')}.</small>}
        <div>
          <b>Aspettative e riscontri</b>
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
              {[services.market && 'EODHD', services.eulerpool && 'Eulerpool'].filter(Boolean).join(', ')}).
              Controllo locale: {s.isin} · {s.currency}.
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
          <details>
            <summary>Revisione facoltativa · OpenAI</summary>
            <div className="tl-stack">
              <small>
                {analystModel.name} · un solo modello, più mandati. Una richiesta API a pagamento.
                Conservazione disattivata (store: false), non garanzia di conservazione zero.
              </small>
              <small>
                Profilo e rapporti del modello, senza importi, note o identificativi automatici. I dati
                possono essere riconoscibili. Controlla i testi prima di inviare.
              </small>
              <label className="check">
                <input
                  type="checkbox"
                  disabled={busy || tooLong || !fields.some((v) => v.trim())}
                  checked={choices.shareDraft}
                  onChange={(e) => {
                    setConsent('')
                    setChoices({ ...choices, shareDraft: e.target.checked })
                  }}
                />
                Includi [D] tesi, indicatori e invalidazione per il confronto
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
                      setChoices({ ...choices, shareReports: e.target.checked })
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
                    Ho controllato l’anteprima e autorizzo questo invio a OpenAI.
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
              {answer && (
                <>
                  <strong>Revisione · {answer.model}</strong>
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
