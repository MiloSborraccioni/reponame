import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { askOnline } from './askOnline'
import type { Position } from './book'
import { localDestination, matchHoldings, parseDestination, type Destination } from './navigationIntent'

export function Navigator({
  rows,
  ai,
  visit,
}: {
  rows: Position[]
  ai: boolean
  visit: (dest: Destination, row?: Position) => void
}) {
  const [question, setQuestion] = useState('')
  const [message, report] = useState('')
  const [busy, setBusy] = useState(false)
  const [pick, choose] = useState<Destination>()
  const pending = useRef<AbortController | null>(null)
  const matches = matchHoldings(rows, question)
  useEffect(() => () => pending.current?.abort(), [])
  function navigate(dest: Destination) {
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
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy && question.trim()) navigate(localDestination(question))
        }}
      >
        <Sparkles size={20} />
        <input
          autoFocus
          aria-label="Chiedi a Meridian"
          value={question}
          disabled={busy}
          maxLength={400}
          placeholder="Mostrami la seduta…"
          onChange={(e) => {
            setQuestion(e.target.value)
            report('')
            choose(undefined)
          }}
        />
        <button aria-label="Apri vista" disabled={busy || !question.trim()}>
          <ArrowRight size={18} />
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      {pick ? (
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
        <>
          <small>La freccia apre la vista con comandi locali. Non modifica il portafoglio.</small>
          {[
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
        </>
      )}
    </div>
  )
}
