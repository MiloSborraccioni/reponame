import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Download } from 'lucide-react'
import type { Book, Position } from './book'
import { blank, saveFile } from './forms'
import { portfolioTheses, proposalsText, type ThesisProposal } from './portfolioTheses'
import { PortfolioReview } from './portfolioReview'
import { checkStatements, reportCode, type Statements } from './thesisEvidence'
import { prioritizedReport } from './sourcePriority'
import { MarketError } from './marketData'
import { marketDate } from './market'

export function CommitteeTheses({
  book,
  open,
  ai,
  feeds,
}: {
  book: Book
  open: (s: Position) => void
  ai: boolean
  feeds: { market: boolean; eulerpool: boolean }
}) {
  const panel = useRef<HTMLElement>(null)
  const [result, update] = useState<{ book: Book; rows: ThesisProposal[] }>()
  const rows = result?.book === book ? result.rows : []
  const total = book.stocks.length
  const complete = rows.length === total
  const supported = rows.filter((row) => row.supported).length
  const eligible = rows.filter(({ s }) => reportCode(s))
  const [progress, note] = useState('')
  const [refreshing, wait] = useState(false)
  const [reviewing, lock] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'start' })
  }, [])
  useEffect(() => {
    note('')
    wait(false)
    lock(false)
    const proposals = portfolioTheses(book, blank)
    const ready: ThesisProposal[] = []
    // Publish real results between frames, bounding renders on large ledgers.
    const batch = Math.ceil(total / 40)
    let frame = requestAnimationFrame(step)
    function step() {
      for (let i = 0; i < batch; i++) {
        const row = proposals.next()
        if (row.done) break
        ready.push(row.value)
      }
      update({ book, rows: [...ready] })
      if (ready.length < total) frame = requestAnimationFrame(step)
    }
    return () => {
      cancelAnimationFrame(frame)
      pending.current?.abort()
      pending.current = null
    }
  }, [book, total])

  async function refresh() {
    if (pending.current || book.demo) return
    const controller = new AbortController()
    pending.current = controller
    wait(true)
    const verified = new Map<string, Statements>()
    let stopped = false
    for (const [i, { s }] of eligible.entries()) {
      if (controller.signal.aborted) break
      const code = reportCode(s)
      note(`Controllo bilanci ${i + 1}/${eligible.length} · ${code}`)
      try {
        const response = await prioritizedReport(
          code,
          feeds,
          AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
        )
        const data = checkStatements(s, response, marketDate(code, Date.now()))
        if (!data.conflict && (data.annual || data.quarter)) verified.set(s.id, data)
        if (response.stop) {
          stopped = true
          break
        }
      } catch (e) {
        if (e instanceof MarketError && [401, 402, 403, 429].includes(e.status)) {
          stopped = true
          break
        }
      }
    }
    if (pending.current !== controller) return
    pending.current = null
    wait(false)
    update({ book, rows: [...portfolioTheses(book, blank, undefined, verified)] })
    note(
      `${stopped || controller.signal.aborted ? 'Controllo interrotto. ' : ''}${verified.size}/${total} bilanci aggiornati. Le altre bozze restano basate sull’archivio.`,
    )
  }

  return (
    <section className="team-stage committee-theses" ref={panel} aria-label="Tesi del portafoglio">
      <div className="statusrow">
        <h2>Comitato · Tesi del portafoglio</h2>
        {complete && total > 0 && (
          <button
            className="secondary"
            onClick={() => saveFile('tesi-portafoglio.txt', proposalsText(rows, book.demo))}
          >
            <Download size={16} /> Scarica tutte le bozze
          </button>
        )}
      </div>
      <p role="status">
        {!total
          ? 'Nessuna posizione aperta. Importa i titoli in Dati.'
          : complete
            ? `${total}/${total} bozze pronte · ${supported} con modello o bilancio verificato.`
            : `Elaborazione · ${rows.length}/${total} bozze pronte`}
      </p>
      {!!total && (
        <small>
          {book.demo ? 'Simulazione' : 'Analisi locale'} · Bozze basate su regole, non risposte AI. Nessun
          invio o salvataggio automatico. Verifica le ipotesi. Nel dossier scegli «Proposta locale» e conferma
          i singoli campi prima di salvare.
          {ai && ' Per una revisione a pagamento verifica prima il testo e conferma l’invio.'}
        </small>
      )}
      {complete && !book.demo && total > 0 && (
        <>
          {(feeds.market || feeds.eulerpool) && !progress && !reviewing && (
            <div className="tl-stack">
              <small>
                {eligible.length}/{total} sedi con ISIN. Per titolo fino a{' '}
                {Number(feeds.market) + 4 * Number(feeds.eulerpool)} richieste agli abbonamenti. Per i titoli
                mancanti collega l’ISIN in Mercati → Titoli.
              </small>
              {!!eligible.length && (
                <button className="secondary" onClick={refresh}>
                  Verifica bilanci e aggiorna bozze
                </button>
              )}
            </div>
          )}
          {progress && <p role="status">{progress}</p>}
          {refreshing ? (
            <button className="secondary" onClick={() => pending.current?.abort()}>
              Interrompi verifica
            </button>
          ) : (
            ai && <PortfolioReview rows={rows} lock={lock} />
          )}
        </>
      )}
      {rows.map(({ s, sections, existing, supported }, i) => (
        <details key={s.id} open={i === 0}>
          <summary>
            {s.id} · {s.name}
            <small>
              {supported ? 'Con riscontri' : 'Ipotesi senza modello né bilancio'}
              {existing && ' · Tesi salvata invariata'}
            </small>
          </summary>
          {sections.map(([label, value]) => (
            <p key={label}>
              <b>{label} · </b>
              {value}
            </p>
          ))}
          <button className="secondary" onClick={() => open(s)}>
            {ai ? 'Dossier e anteprima AI' : 'Rivedi nel dossier'} · {s.symbol} <ArrowRight size={15} />
          </button>
        </details>
      ))}
    </section>
  )
}
