import { ScanEye, Target } from 'lucide-react'

export type Note = {
  context: string
  title: string
  summary?: string
  positives: string[]
  risks: string[]
  watch: string
}

export function AnalystNote({ context, title, summary, positives, risks, watch }: Note) {
  return (
    <section className="analyst-note" aria-label={`Lettura dell’analista · ${context}`}>
      <div className="an-byline">
        <span>
          <ScanEye size={16} aria-hidden /> Analista Meridian · analisi locale
        </span>
        <small>{context}</small>
      </div>
      <h3>{title}</h3>
      {summary && <div className="an-summary">{summary}</div>}
      {(positives.length > 0 || risks.length > 0) && (
        <div className="an-evidence">
          {[positives, risks].map(
            (lines, i) =>
              lines.length > 0 && (
                <div key={i} className={i ? 'an-risk' : 'an-strength'}>
                  <b>{i ? 'Punti di attenzione' : 'Punti di forza'}</b>
                  <ul>
                    {lines.map((line, j) => (
                      <li key={j}>{line}</li>
                    ))}
                  </ul>
                </div>
              ),
          )}
        </div>
      )}
      <div className="an-watch">
        <Target size={16} aria-hidden />
        <span>
          <b>Da monitorare · </b>
          {watch}
        </span>
      </div>
    </section>
  )
}
