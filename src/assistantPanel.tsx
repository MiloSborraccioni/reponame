import { useEffect, useRef, useState } from 'react'
import { Sparkles, ArrowRight, ScanLine } from 'lucide-react'
import {
  draftsFor,
  interpretBrief,
  personalize,
  prompts,
  runAnalysis,
  taskFor,
  withNewDrafts,
  type AnalysisInput,
  type Brief,
} from './assistant'
import { groupSize, tasks, type Task } from './assistantProtocol'
import { AssistedRiskView } from './assistedRiskView'
import { AssistedFactsView } from './assistedFactsView'
import type { Book, Position } from './book'
import { matchHoldings } from './navigationIntent'
import './assistant.css'

export type AssistantProps = AnalysisInput & {
  ai: boolean
  last?: Brief
  remember: (brief: Brief) => void
  commit: (book: Book) => void
}
const descriptions: Record<Task, string> = {
  complete: 'Seduta, ultimi bilanci, tesi per titolo e simulazione Monte Carlo.',
  session: 'Variazioni per titolo, orari e fonti. Totale solo se verificabile.',
  accounts: 'Confronto annuale e trimestrale di ricavi, utili, margini e cassa.',
  theses: 'Una bozza per titolo con indicatori e condizioni di invalidazione, dopo il controllo dei bilanci.',
  risk: 'Stress, VaR e 1.000 scenari Monte Carlo se lo storico è sufficiente.',
}

function Followup({ brief }: { brief: Brief }) {
  const [question, setQuestion] = useState('')
  const [response, setResponse] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  async function send() {
    if (pending.current || !question.trim()) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setResponse('')
    try {
      const { summary, next } = await interpretBrief(brief, question.trim(), controller.signal, true)
      setResponse(personalize(`${summary}\nDa verificare · ${next}`, brief.rows))
    } catch {
      setResponse(
        controller.signal.aborted
          ? 'Richiesta interrotta.'
          : 'Risposta non disponibile. I risultati restano invariati.',
      )
    } finally {
      pending.current = null
      setBusy(false)
    }
  }
  return (
    <details className="ma-follow">
      <summary>Chiedi sui dati già raccolti</summary>
      <label>
        Domanda sui risultati
        <input
          value={question}
          maxLength={400}
          disabled={busy}
          placeholder="Qual è il rischio maggiore?"
          onChange={(e) => {
            setQuestion(e.target.value)
            setResponse('')
          }}
        />
      </label>
      <small>
        Nessun aggiornamento delle fonti. Autorizzi una richiesta a pagamento a OpenAI con domanda, pesi %,
        indicatori, date e fonti dell’analisi.
      </small>
      <button
        className="secondary"
        disabled={!question.trim()}
        onClick={() => (busy ? pending.current?.abort() : send())}
      >
        {busy ? 'Interrompi' : 'Chiedi a OpenAI'}
      </button>
      <p role="status">{busy ? 'Analisi in corso…' : response}</p>
    </details>
  )
}

function Results({
  b,
  busy,
  ai,
  open,
  commit,
}: {
  b: Brief
  busy: boolean
  ai: boolean
  open: (s: Position) => void
  commit: (book: Book) => void
}) {
  const drafts = draftsFor(b)
  const missing = drafts.filter(({ s }) => !b.book.theses[s.id])
  const label = (s: string) => personalize(s, b.rows)
  return (
    <div className="ma-results">
      <small>
        {new Date(b.at).toLocaleString('it-IT', {
          timeZone: 'Europe/Rome',
          dateStyle: 'short',
          timeStyle: 'short',
        })}{' '}
        Roma · {b.scope}
      </small>
      {b.reading && (
        <article className="ma-answer">
          <strong>
            <Sparkles size={16} /> Sintesi OpenAI
          </strong>
          <p>{label(b.reading.summary)}</p>
          <p>
            <b>Da verificare · </b>
            {label(b.reading.next)}
          </p>
        </article>
      )}
      {b.issues.map((issue) => (
        <small className="ma-warning" key={issue}>
          {issue}
        </small>
      ))}
      {ai && !busy && <Followup brief={b} />}
      {b.moves && (
        <details open={b.task === 'session'}>
          <summary>Seduta · {b.total}</summary>
          {b.moves.map((move, i) => (
            <p key={b.rows[i].id}>
              <b>{b.rows[i].id}</b> · {move}
            </p>
          ))}
        </details>
      )}
      {b.risk && (
        <>
          <AssistedRiskView data={b.risk} />
          {b.risk.included < b.rows.length && (
            <small className="ma-warning">
              Esclusi dal Monte Carlo ·{' '}
              {b.rows
                .filter((_, i) => !b.risk!.covered.includes(i))
                .map((s) => s.id)
                .join(' · ')}
            </small>
          )}
        </>
      )}
      {!!drafts.length && (
        <details open={b.task === 'theses' || drafts.length === 1}>
          <summary>
            {drafts.length === 1 ? '1 bozza di tesi' : `${drafts.length} bozze di tesi`} ·{' '}
            {b.reading ? 'OpenAI' : drafts.length === 1 ? 'locale' : 'locali'}
          </summary>
          {drafts.map(({ s, idea, watch, invalid }) => (
            <article key={s.id}>
              <strong>
                {s.name} · {s.id}
              </strong>
              {b.book.theses[s.id] && <small>Tesi esistente preservata</small>}
              <p>{idea}</p>
              <p>
                <b>Segui · </b>
                {watch}
              </p>
              <p>
                <b>Rivedi se · </b>
                {invalid}
              </p>
            </article>
          ))}
          {!busy && !!missing.length && (
            <>
              <small>Solo dossier senza tesi. Stato: in revisione.</small>
              <button
                className="secondary"
                onClick={() => {
                  if (
                    window.confirm(
                      `Salvare le bozze in revisione per ${missing.map((d) => d.s.id).join(', ')}? Nessuna tesi esistente sarà modificata.`,
                    )
                  )
                    commit(withNewDrafts(b))
                }}
              >
                Salva bozze mancanti · {missing.length}
              </button>
            </>
          )}
        </details>
      )}
      {b.facts && (
        <details open={b.task === 'accounts'}>
          <summary>
            Bilanci verificati · {b.facts.filter((f) => f.verified).length}/{b.rows.length}
          </summary>
          <AssistedFactsView facts={b.facts} theses={!!drafts.length} open={open} />
        </details>
      )}
    </div>
  )
}

export function AssistantPanel({
  input,
  question,
  setQuestion,
  open,
  lock,
}: {
  input: AssistantProps
  question: string
  setQuestion: (s: string) => void
  open: (p: Position) => void
  lock: (busy: boolean) => void
}) {
  const { book, rows, feeds, last, remember, commit } = input
  const [selected, select] = useState('')
  const [message, report] = useState('')
  const [status, progress] = useState('')
  const [brief, show] = useState<Brief>()
  const pending = useRef<AbortController | null>(null)
  const basket = rows
  const task = taskFor(question)
  const ai = input.ai && !book.demo
  const matches = matchHoldings(basket, question)
  const matchIds = JSON.stringify(matches.map((s) => s.id))
  useEffect(() => {
    if (matchIds !== '[]') select('')
  }, [matchIds])
  const group =
    (selected === 'matches' && !matches.length ? '' : selected) || (matches.length ? 'matches' : 'group:0')
  const offset = Number(group.split(':')[1])
  const subset =
    group === 'matches'
      ? matches
      : group.startsWith('group:')
        ? basket.slice(offset, offset + groupSize)
        : basket.filter((s) => s.id === group)
  const busy = !!status
  const online = !book.demo && (feeds.market || feeds.eulerpool || input.session.canLoad)
  useEffect(() => {
    show(undefined)
    select('')
    return () => pending.current?.abort()
  }, [book])

  async function start(useAI: boolean) {
    if (pending.current || !subset.length || subset.length > groupSize) return
    const controller = new AbortController()
    const { signal } = controller
    pending.current = controller
    lock(true)
    report('')
    progress('Avvio analisi…')
    try {
      const result = await runAnalysis(
        { ...input, rows: subset },
        task,
        question.trim() || prompts[task],
        useAI,
        signal,
        (text) => {
          if (!signal.aborted) progress(text)
        },
        show,
      )
      if (!signal.aborted) remember(result)
    } catch {
      report(
        signal.aborted
          ? 'Analisi interrotta. Le chiamate già inviate possono essere addebitate.'
          : 'Analisi incompleta. Verifica i dati selezionati.',
      )
    } finally {
      pending.current = null
      progress('')
    }
  }
  if (brief)
    return (
      <div className="ma-panel">
        <div className="ma-top">
          <strong>{tasks[brief.task]}</strong>
          {busy ? (
            <button className="secondary" onClick={() => pending.current?.abort()}>
              Interrompi
            </button>
          ) : (
            <button
              className="secondary"
              onClick={() => {
                show(undefined)
                report('')
                lock(false)
              }}
            >
              Nuova analisi
            </button>
          )}
        </div>
        <small>{brief.question}</small>
        {busy && (
          <div className="ma-running" role="status">
            <ScanLine size={18} />
            {status}
          </div>
        )}
        {message && <small role="status">{message}</small>}
        <Results b={brief} busy={busy} ai={ai} open={open} commit={commit} />
      </div>
    )
  if (!basket.length) return <small>Per l’analisi servono posizioni aperte.</small>
  return (
    <div className="ma-panel">
      <div className="ma-options">
        {(Object.keys(tasks) as Task[]).map((key) => (
          <button
            key={key}
            aria-pressed={task === key}
            onClick={() => {
              setQuestion(key === 'complete' ? '' : prompts[key])
              if (!selected && matches.length === 1) select(matches[0].id)
            }}
          >
            {tasks[key]}
          </button>
        ))}
      </div>
      <label>
        Analizza
        <select value={group} onChange={(e) => select(e.target.value)}>
          {!!matches.length && <option value="matches">{matches.map((s) => s.id).join(' + ')}</option>}
          {Array.from({ length: Math.ceil(basket.length / groupSize) }, (_, i) => i * groupSize).map((n) => (
            <option key={n} value={`group:${n}`}>
              {basket.length <= groupSize
                ? `Intero portafoglio · ${basket.length}`
                : `Per peso · ${n + 1}–${Math.min(n + groupSize, basket.length)} di ${basket.length}`}
            </option>
          ))}
          {basket.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.id}
            </option>
          ))}
        </select>
      </label>
      <div className="ma-plan">
        <strong>{descriptions[task]}</strong>
        <small>{subset.map((s) => s.id).join(' · ')}</small>
        {subset.length > groupSize && <small>Seleziona fino a 15 posizioni per volta.</small>}
        <small>
          {book.demo
            ? 'Simulazione locale · nessun invio.'
            : online
              ? 'Consulto le fonti abilitate con i codici dei titoli. Le richieste possono consumare crediti.'
              : 'Uso i dati già presenti sul dispositivo.'}
          {ai &&
            ' Con OpenAI autorizzi anche 1 richiesta a pagamento: domanda integrale, pesi %, indicatori derivati, fonti e date. Non aggiungo nomi, importi o note private.'}
        </small>
        {ai && (
          <button
            className="primary"
            disabled={busy || !subset.length || subset.length > groupSize}
            onClick={() => start(true)}
          >
            <Sparkles size={16} />
            Analizza con OpenAI
          </button>
        )}
        <button
          className={ai ? 'text-button' : 'primary'}
          disabled={busy || !subset.length || subset.length > groupSize}
          onClick={() => start(false)}
        >
          {ai ? 'Solo dati e calcoli' : online ? 'Recupera e analizza' : 'Analizza in locale'}
          <ArrowRight size={16} />
        </button>
      </div>
      {message && <small role="status">{message}</small>}
      {last?.book === book && (
        <button
          className="secondary"
          onClick={() => {
            lock(true)
            show(last)
          }}
        >
          Riapri ultima analisi · {tasks[last.task]}
        </button>
      )}
    </div>
  )
}
