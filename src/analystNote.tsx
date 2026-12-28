import { ChevronDown, ScanEye, Target } from "lucide-react";

export type Note = {
  context: string;
  title: string;
  summary?: string;
  limit?: string;
  checks?: { growth: string; tactical: string };
  positives: string[];
  risks: string[];
  watch: string;
};

// Use the panel width, not the viewport: notes also live in narrow desktop columns.
// Only initialize on mount so moving a chart cursor never undoes a reader's choice.
function initialDisclosure(node: HTMLDetailsElement | null) {
  if (node && node.clientWidth >= 600) node.open = true;
}

export function AnalystNote({
  context,
  title,
  summary,
  limit,
  checks,
  positives,
  risks,
  watch,
}: Note) {
  const count = positives.length + risks.length;
  return (
    <section
      className="analyst-note"
      aria-label={`Lettura dell’analista · ${context}`}
    >
      <div className="an-byline">
        <span>
          <ScanEye size={16} aria-hidden /> Analista Meridian · analisi locale
        </span>
        <small>{context}</small>
      </div>
      <h3>{title}</h3>
      {summary && <div className="an-summary">{summary}</div>}
      {limit && (
        <div className="an-limit">
          <b>Limite · </b>
          {limit}
        </div>
      )}
      {count > 0 && (
        <details className="an-fold" ref={initialDisclosure}>
          <summary>
            <span>
              {[
                positives.length && `Punti di forza (${positives.length})`,
                risks.length && `Punti di attenzione (${risks.length})`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <ChevronDown size={18} aria-hidden />
          </summary>
          <div className="an-evidence">
            {[positives, risks].map(
              (lines, i) =>
                lines.length > 0 && (
                  <div key={i} className={i ? "an-risk" : "an-strength"}>
                    <h4>{i ? "Punti di attenzione" : "Punti di forza"}</h4>
                    <ul>
                      {lines.map((line, j) => (
                        <li key={j}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ),
            )}
          </div>
        </details>
      )}
      <div className="an-watch">
        <Target size={16} aria-hidden />
        <span>
          <b>Prossima verifica · </b>
          {watch}
        </span>
      </div>
      {checks && (
        <details className="an-fold">
          <summary>
            Verifiche per strategia
            <ChevronDown size={18} aria-hidden />
          </summary>
          <dl className="an-evidence">
            <div>
              <dt>Growth</dt>
              <dd>{checks.growth}</dd>
            </div>
            <div>
              <dt>Tattica</dt>
              <dd>{checks.tactical}</dd>
            </div>
          </dl>
        </details>
      )}
    </section>
  );
}
