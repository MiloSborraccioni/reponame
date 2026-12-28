import { useEffect, useRef, useState } from 'react'
import { analystModel } from './analystModel'
import { saveFile } from './forms'
import { measuredFetch } from './meter'
import { reviewGroups, type ThesisProposal } from './portfolioTheses'
import { perspectives, reviewTokenCap, validateRequest, validReview } from './thesisProtocol'

// Respect the existing four-per-minute thesis limit, including fast replies.
function pace(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(finish, ms)
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    signal.addEventListener('abort', finish, { once: true })
  })
}
export function PortfolioReview({ rows, lock }: { rows: ThesisProposal[]; lock: (v: boolean) => void }) {
  const [share, include] = useState(false)
  const [preview, prepare] = useState<ReturnType<typeof reviewGroups>>()
  const [answers, save] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, report] = useState('')
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])
  async function run() {
    if (!preview?.length || running.current) return
    const controller = new AbortController()
    const { signal } = controller
    running.current = controller
    setBusy(true)
    let next = 0
    try {
      for (const [i, { titles, request }] of preview.entries()) {
        if (next > Date.now()) await pace(next - Date.now(), signal)
        signal.throwIfAborted()
        const context = validateRequest(request)
        if (!context) throw Error('Anteprima scaduta.')
        report(`Revisione ${i + 1}/${preview.length} · ${titles.join(', ')}`)
        next = Date.now() + 15500
        const res = await measuredFetch('OpenAI', '/api/thesis', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          mode: 'same-origin',
          redirect: 'error',
          signal: AbortSignal.any([signal, AbortSignal.timeout(analystModel.timeoutMs + 5000)]),
          body: JSON.stringify(request),
        })
        const data = await res.json()
        signal.throwIfAborted()
        if (!res.ok || !validReview(data?.review, context))
          throw Error('Risposta assente o non verificabile.')
        const r = data.review
        const text = [
          titles.join(' · '),
          `Tesi: ${r.idea}`,
          `Indicatori: ${r.watch}`,
          `Invalidazione: ${r.invalid}`,
          ...Object.entries(perspectives).map(
            ([k, label]) => `${label}: ${r[k as keyof typeof perspectives]}`,
          ),
        ].join('\n')
        save((old) => [...old, text])
      }
      report('Revisioni completate. Le tesi salvate non sono state modificate.')
    } catch {
      report(
        (signal.aborted ? 'Interrotto.' : 'Revisione non riuscita o limite raggiunto.') +
          ' Nessun nuovo tentativo automatico. Le richieste già inviate possono essere addebitate.',
      )
    } finally {
      running.current = null
      setBusy(false)
      prepare(undefined)
    }
  }
  const count = preview?.length ?? 0
  return (
    <div className="tl-stack">
      {!preview && !message && (
        <>
          {rows.some((row) => row.current) && (
            <label className="check">
              <input type="checkbox" checked={share} onChange={(e) => include(e.target.checked)} />
              Ho i diritti per condividere anche gli indicatori dei bilanci appena verificati con OpenAI.
            </label>
          )}
          <button
            className="secondary"
            onClick={() => {
              lock(true)
              prepare(reviewGroups(rows, share))
            }}
          >
            Anteprima AI · tutte le tesi
          </button>
        </>
      )}
      {preview && (
        <>
          <small>
            Solo ipotesi generate, profilo, eventuali rapporti del modello e indicatori autorizzati. Niente
            nomi, ticker, pesi o note personali nel testo inviato. I dati possono essere riconoscibili. Le
            bozze identiche condividono una revisione. Senza riscontri la revisione è generale.
          </small>
          {preview.map(({ request, titles }, i) => (
            <details key={i}>
              <summary>{titles.join(' · ')} · testo per OpenAI</summary>
              <pre>{request.input}</pre>
            </details>
          ))}
          <small>
            {preview.reduce((n, g) => n + g.titles.length, 0)}/{rows.length} posizioni con anteprima valida ·{' '}
            {analystModel.name} · fino a {count} chiamate a pagamento, massimo {reviewTokenCap} token di
            uscita ciascuna. Anche l’ingresso ha un costo. Nessun salvataggio automatico. Rimani nella sezione
            fino al termine.
          </small>
          {busy ? (
            <button className="secondary" onClick={() => running.current?.abort()}>
              Interrompi revisioni
            </button>
          ) : (
            <>
              <button className="primary" disabled={!count} onClick={run}>
                Confermo e invio a OpenAI · {count} richieste
              </button>
              <button
                className="secondary"
                onClick={() => {
                  lock(false)
                  prepare(undefined)
                }}
              >
                Annulla
              </button>
            </>
          )}
        </>
      )}
      {message && <small role="status">{message}</small>}
      {answers.length > 0 && (
        <button
          className="secondary"
          onClick={() => saveFile('revisioni-comitato.txt', answers.join('\n\n'))}
        >
          Scarica revisioni AI · {answers.length}
        </button>
      )}
      {answers.map((text, i) => (
        <details key={i}>
          <summary>Revisione OpenAI · {text.split('\n')[0]}</summary>
          <p style={{ whiteSpace: 'pre-line' }}>{text}</p>
        </details>
      ))}
    </div>
  )
}
