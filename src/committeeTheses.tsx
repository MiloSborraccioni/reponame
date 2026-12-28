import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Download } from 'lucide-react'
import type { Book, Position } from './book'
import { blank, saveFile } from './forms'
import { portfolioTheses, proposalsText, type ThesisProposal } from './portfolioTheses'

export function CommitteeTheses({
  book,
  open,
  ai,
}: {
  book: Book
  open: (s: Position) => void
  ai: boolean
}) {
  const panel = useRef<HTMLElement>(null)
  const [result, update] = useState<{ book: Book; rows: ThesisProposal[] }>()
  const rows = result?.book === book ? result.rows : []
  const total = book.stocks.length
  const complete = rows.length === total
  const supported = rows.filter((row) => row.supported).length
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'start' })
  }, [])
  useEffect(() => {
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
    return () => cancelAnimationFrame(frame)
  }, [book, total])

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
            ? `${total}/${total} bozze pronte · ${supported} con modello o bilancio verificato in archivio.`
            : `Elaborazione · ${rows.length}/${total} bozze pronte`}
      </p>
      {!!total && (
        <small>
          {book.demo ? 'Simulazione' : 'Analisi locale'} · Bozze basate su regole, non risposte AI. Nessun
          invio o salvataggio automatico. Verifica le ipotesi. Nel dossier scegli «Proposta locale» e conferma
          i singoli campi prima di salvare.
          {ai &&
            ' Per approfondire un titolo, scegli «Anteprima proposta per OpenAI» nel dossier. Ogni invio a pagamento richiede conferma separata.'}
        </small>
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
