import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, ArrowRight, Microscope, Sparkles } from 'lucide-react'
import { askOnline } from './askOnline'
import type { Position } from './book'
import { AssistantPanel, type AssistantProps } from './assistantPanel'
import { prompts } from './assistant'
import type { Task } from './assistantProtocol'
import { PortfolioStudy, Sectors } from './investmentDesk'
import { researchMode } from './investmentProtocol'
import type { CouncilView } from './councilDesk'
import {
  councilIntent,
  localDestination,
  matchHoldings,
  parseDestination,
  type Destination,
  type LocalCommand,
} from './navigationIntent'

export function Navigator(
  input: AssistantProps & {
    initial: Task
    council: CouncilView
    initialStudy?: 'companies' | 'rotation'
    codes: Record<string, string>
    visit: (dest: Destination, row?: Position) => void
    onTheses: () => void
  },
) {
  const { rows, ai, visit, onTheses } = input
  const [reading, lock] = useState(false)
  const canReview = !input.book.demo && !!rows.length
  const [mode, switchMode] = useState<'companies' | 'rotation' | 'brief' | 'council'>(
    input.initialStudy ?? (canReview && input.initial === 'theses' ? 'council' : 'brief'),
  )
  const [question, setQuestion] = useState(input.initial === 'complete' ? '' : prompts[input.initial])
  const [message, report] = useState('')
  const [busy, setBusy] = useState(false)
  const [pick, choose] = useState<Destination>()
  const pending = useRef<AbortController | null>(null)
  const matches = matchHoldings(rows, question)
  const command = localDestination(question)
  const batch = command === 'tesiPortafoglio'
  const study = input.book.demo && mode === 'companies' ? 'brief' : mode
  useEffect(() => {
    lock(false)
    return () => pending.current?.abort()
  }, [input.book, ai, input.feeds.market, input.feeds.eulerpool])
  function navigate(dest: LocalCommand) {
    if (dest === 'tesiPortafoglio') return onTheses()
    if (dest === 'nessuna') {
      if (question.trim().toLowerCase() === matches[0]?.symbol.toLowerCase()) dest = 'dossier'
      else {
        report('Non ho riconosciuto la vista. Prova “Mostrami la seduta” o “Grafico di un titolo”.')
        return
      }
    }
    if (
      ['dossier', 'grafico', 'valutazione', 'tesi', 'documenti', 'fondamentali', 'bilanci'].includes(dest)
    ) {
      if (matches.length === 1) {
        visit(dest, matches[0])
        return
      }
      if (
        rows.length &&
        (matches.length > 1 ||
          ['dossier', 'grafico', 'valutazione', 'fondamentali', 'bilanci'].includes(dest))
      ) {
        choose(dest)
        return
      }
    }
    visit(dest)
  }
  async function interpret() {
    if (!ai || pending.current || !question.trim()) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    report('')
    try {
      const result = await askOnline(question, 'navigation', controller.signal, 'route')
      if (!controller.signal.aborted) navigate(parseDestination(result))
    } catch (e) {
      if (!controller.signal.aborted) report((e as Error).message)
    } finally {
      setBusy(false)
      pending.current = null
    }
  }
  return (
    <div className="navigator">
      {!reading && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (
              !busy &&
              study === 'brief' &&
              question.trim() &&
              /^(apri|mostra|vai|portami)/i.test(question.trim())
            )
              navigate(command)
            else
              e.currentTarget.parentElement
                ?.querySelector<HTMLButtonElement>(
                  '.cc-run, .ma-plan .primary, .iv-actions .primary, .rt-actions .primary',
                )
                ?.focus()
          }}
        >
          <Sparkles size={20} />
          <input
            aria-label="Chiedi a Meridian"
            value={question}
            disabled={busy}
            maxLength={400}
            placeholder="Cosa devo sapere oggi?"
            onChange={(e) => {
              setQuestion(e.target.value)
              const text = e.target.value
              const next = researchMode(text)
              if (canReview && councilIntent(text)) switchMode('council')
              else if (next) switchMode(next)
              else if (!text || localDestination(text) !== 'nessuna') switchMode('brief')
              else if (
                /\b(analizza|studia|confronta|esamina)\b/i.test(text) &&
                matchHoldings(rows, text).length
              )
                switchMode('companies')
              report('')
              choose(undefined)
            }}
          />
        </form>
      )}
      {!busy && !reading && (
        <div className="iv-modes" role="group" aria-label="Tipo di analisi">
          <button
            aria-pressed={study === 'brief'}
            onClick={() => {
              switchMode('brief')
              setQuestion('')
            }}
          >
            Portafoglio
          </button>
          {canReview && (
            <button aria-pressed={study === 'council'} onClick={() => switchMode('council')}>
              Comitato tesi
            </button>
          )}
          {!input.book.demo && !!rows.length && (
            <button
              aria-pressed={study === 'companies'}
              onClick={() => {
                switchMode('companies')
                if (question === prompts[input.initial]) setQuestion('')
              }}
            >
              <Microscope size={16} />
              Imprese e fossati
            </button>
          )}
          <button
            aria-pressed={study === 'rotation'}
            onClick={() => {
              switchMode('rotation')
              if (question === prompts[input.initial]) setQuestion('')
            }}
          >
            <ArrowLeftRight size={16} />
            Rotazioni
          </button>
        </div>
      )}
      {study === 'council' && (
        <>
          {input.council(question, batch ? [] : matches)}
          {batch && (
            <button className="secondary" aria-label="Prepara tutte le tesi" onClick={onTheses}>
              Prepara tutte le tesi in locale
            </button>
          )}
        </>
      )}
      {study === 'companies' && (
        <PortfolioStudy
          key={matches.map((s) => s.id).join()}
          rows={rows}
          codes={input.codes}
          services={{ ...input.feeds, ai }}
          question={question}
          focus={matches}
        />
      )}
      {study === 'rotation' && (
        <Sectors market={input.feeds.market} ai={ai} demo={input.book.demo} question={question} />
      )}
      {!busy && study === 'brief' && (
        <AssistantPanel
          key={`${input.book.asOf}:${ai}:${input.feeds.market}:${input.feeds.eulerpool}`}
          input={input}
          question={question}
          setQuestion={(text) => {
            setQuestion(text)
            report('')
            choose(undefined)
          }}
          open={(s) => visit('dossier', s)}
          lock={lock}
        />
      )}
      {!reading && study === 'brief' && (
        <>
          {message && <p role="status">{message}</p>}
          {!!question.trim() && (
            <button
              className="secondary"
              disabled={busy}
              aria-label={batch ? 'Prepara tutte le tesi' : 'Apri vista'}
              onClick={() => navigate(command)}
            >
              {batch ? 'Prepara tutte le tesi in locale' : 'Apri vista senza analisi'}{' '}
              <ArrowRight size={16} />
            </button>
          )}
          {batch ? (
            <>
              <small>
                Il comitato prepara una bozza per ogni posizione aperta. Nessun invio o salvataggio
                automatico.
              </small>
            </>
          ) : pick ? (
            <>
              <small>Quale titolo vuoi vedere?</small>
              {(matches.length ? matches : rows).map((s) => (
                <button className="secondary" key={s.id} onClick={() => visit(pick, s)}>
                  {s.id} · {s.name}
                </button>
              ))}
              {pick === 'grafico' && (
                <button className="text-button" onClick={() => visit('grafico')}>
                  Apri Grafici
                </button>
              )}
            </>
          ) : (
            <details>
              <summary>Scorciatoie e navigazione manuale</summary>
              {[
                'Fammi le tesi di tutti i titoli in portafoglio',
                'Chi guadagna oggi?',
                rows[0] ? `Apri il grafico di ${rows[0].symbol}` : 'Mostrami i grafici',
                rows[0] ? `Storico e bilanci di ${rows[0].symbol}` : 'Mostrami i bilanci',
                'Quanto rischio corro?',
                'Mostrami gli avvisi',
              ].map((text) => (
                <button
                  className="nav-example"
                  key={text}
                  disabled={busy}
                  onClick={() => {
                    setQuestion(text)
                    const dest = localDestination(text)
                    if (dest === 'tesiPortafoglio') return canReview ? switchMode('council') : onTheses()
                    visit(dest, dest === 'grafico' || dest === 'fondamentali' ? rows[0] : undefined)
                  }}
                >
                  {text}
                  <ArrowRight size={16} />
                </button>
              ))}
              {ai ? (
                <>
                  <button
                    className="primary"
                    disabled={!question.trim()}
                    onClick={() => (busy ? pending.current?.abort() : interpret())}
                  >
                    {busy ? 'Interrompi' : 'Interpreta e apri con AI'}
                  </button>
                  <small>
                    Una richiesta OpenAI a pagamento. Invio solo il testo digitato, inclusi eventuali nomi o
                    importi. L’AI può solo scegliere la vista, senza avviare analisi a pagamento.
                  </small>
                </>
              ) : (
                <small>AI online non disponibile in questa sessione. I comandi locali restano attivi.</small>
              )}
            </details>
          )}
        </>
      )}
    </div>
  )
}
