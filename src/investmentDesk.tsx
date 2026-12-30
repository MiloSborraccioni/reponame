import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Microscope, Sparkles } from 'lucide-react'
import {
  investigate,
  interpretFindings,
  interpretResearch,
  type Finding,
  type Investigation,
  type Target,
} from './investment'
import { batchSize, lenses, type CompanyView } from './investmentProtocol'
import { validCode } from './market'
import { rotationEvidence, rotationSymbols } from './rotation'
import { rotationSession } from './rotationData'
import { RotationDesk } from './rotationDesk'
import type { Position } from './book'
import './investment.css'

type Access = { market: boolean; eulerpool: boolean; ai: boolean }
type Props = { services: Access; targets: Target[]; question?: string; disabled?: boolean }

export function Sectors({
  market,
  ai,
  demo,
  question = '',
}: {
  market: boolean
  ai: boolean
  demo: boolean
  question?: string
}) {
  return (
    <RotationDesk
      market={market}
      ai={ai}
      demo={demo}
      interpret={async (evidence, signal) =>
        (
          await interpretResearch(
            { kind: 'rotation', evidence },
            question.trim() ||
              'Quali cambi di leadership geografica e settoriale emergono? Dove manca una conferma?',
            signal,
          )
        ).summary
      }
    />
  )
}

function CompanyCard({ finding: f, expanded }: { finding: Finding; expanded: boolean }) {
  const view = f.view
  return (
    <details className="iv-card" open={expanded}>
      <summary>
        <b>{f.code}</b> · {view ? 'OpenAI' : f.observations.length ? 'Indicatori' : 'Da verificare'}
        {f.profile && <small>{f.profile}</small>}
      </summary>
      {view && (
        <div className="iv-lens">
          <b>Ipotesi · {lenses.case}</b>
          <p className="iv-thesis">{view.case}</p>
        </div>
      )}
      {!!f.observations.length && <b className="iv-heading">Indicatori calcolati e fonti</b>}
      {!!f.observations.length && (
        <div className="iv-grid">
          {f.observations.map(({ label, value }) => (
            <div key={label}>
              <small>{label}</small>
              <b>{value}</b>
            </div>
          ))}
        </div>
      )}
      {!!f.details?.length && (
        <details>
          <summary>Approfondisci i dati · {f.details.length} indicatori</summary>
          <div className="iv-grid">
            {f.details.map(({ label, value }) => (
              <div key={label}>
                <small>{label}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
        </details>
      )}
      {f.sources.map((s) => (
        <small key={s}>{s}</small>
      ))}
      {f.limits.map((s) => (
        <small key={s} className="iv-limit">
          {s}
        </small>
      ))}
      {view && <b className="iv-heading">Ipotesi e verifiche proposte da OpenAI</b>}
      {view &&
        (Object.keys(lenses) as (keyof CompanyView)[])
          .filter((k) => k !== 'case')
          .map((k) => (
            <div className="iv-lens" data-lens={k} key={k}>
              <b>{lenses[k]}</b>
              <p>{view[k]}</p>
            </div>
          ))}
      {!!f.tests.length && (
        <section className="iv-lens">
          <b>Verifiche locali</b>
          {f.tests.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </section>
      )}
    </details>
  )
}

function InvestigationPanel({ targets, services, question: external, disabled }: Props) {
  const [draft, edit] = useState('')
  const question = external ?? draft
  const [results, display] = useState<Investigation>()
  const [status, progress] = useState('')
  const [error, warn] = useState('')
  const [asked, setAsked] = useState('')
  const [includeSectors, include] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const ai = services.ai
  const rotation = services.market ? rotationSession.current() : undefined
  const combined = rotation && rotationEvidence(rotation)
  async function start(withAI: boolean, reuse = false) {
    if (pending.current || disabled || !targets.length) return
    const controller = new AbortController()
    pending.current = controller
    if (!reuse) display(undefined)
    warn('')
    try {
      let context = combined ? rotation : undefined
      if (withAI && services.market && includeSectors && !context) {
        const { report, stopped } = await rotationSession.load(
          controller.signal,
          ({ message, done, total }) => progress(`Settori ${done}/${total} · ${message}`),
        )
        controller.signal.throwIfAborted()
        if (stopped) return warn(stopped)
        if (report && rotationEvidence(report)) context = report
        else warn('Settori incompleti: proseguo con le sole evidenze aziendali.')
      }
      const sectors = context ? () => rotationEvidence(context) ?? undefined : undefined
      const show = (result: Investigation) => {
        setAsked(question.trim())
        display(result)
      }
      if (reuse && results)
        return await interpretFindings(results.findings, question, controller.signal, progress, show, sectors)
      await investigate(targets, services, question, withAI, controller.signal, progress, show, sectors)
    } catch {
      warn(
        controller.signal.aborted
          ? 'Interrotto. Restano i risultati già ottenuti.'
          : 'Verifica i codici e la disponibilità delle fonti.',
      )
    } finally {
      pending.current = null
      progress('')
    }
  }
  const calls = Math.ceil(targets.length / batchSize)
  return (
    <section className="iv-panel" aria-label="Ricerca sulle imprese">
      <div className="iv-heading">
        <Microscope size={19} />
        <b>Qualità e opportunità</b>
      </div>
      <p>
        Quanto è difendibile il vantaggio? Incrocio bilanci, margini negli anni, valutazione e rischio di
        mercato.
      </p>
      <small>{targets.map((t) => t.code).join(' · ')}</small>
      {ai && external === undefined && (
        <input
          aria-label="Domanda sull’impresa"
          placeholder="Domanda facoltativa per OpenAI"
          maxLength={400}
          value={draft}
          disabled={disabled || !!status}
          onChange={(e) => edit(e.target.value)}
        />
      )}
      {status ? (
        <div role="status" className="iv-busy">
          <b>{status}</b>
          <button type="button" className="secondary" onClick={() => pending.current?.abort()}>
            Interrompi
          </button>
        </div>
      ) : (
        <>
          <small>
            Storico e bilanci a consumo.{' '}
            {ai
              ? `Con AI: fino a ${calls} ${calls === 1 ? 'richiesta' : 'richieste'} OpenAI a pagamento, con domanda, ticker, profilo pubblico, indicatori, date e fonti. Non aggiungo quantità, carichi o note salvate. Non scrivere dati privati.`
              : 'OpenAI non disponibile. Calcolo gli indicatori e i controlli sul dispositivo.'}
          </small>
          {ai && services.market && !combined && (
            <label className="check iv-context">
              <input
                type="checkbox"
                checked={includeSectors}
                disabled={disabled}
                onChange={(e) => include(e.target.checked)}
              />
              <span>
                Incrocia i settori Europa / USA con OpenAI
                <small>
                  Fino a {rotation?.missing.length ?? rotationSymbols.length} letture EODHD aggiuntive. Invio
                  anche panieri e rendimenti in USD.
                </small>
              </span>
            </label>
          )}
          {ai && combined && (
            <small className="iv-heading">
              <ArrowLeftRight size={16} />
              Includo anche le rotazioni già calcolate al {rotation.dates[0]}.
            </small>
          )}
          <div className="iv-actions">
            {ai &&
              results &&
              !results.issue &&
              results.findings.some((f) => f.observations.length) &&
              (!results.summaries.length || (question.trim() && question.trim() !== asked)) && (
                <button
                  type="button"
                  className="primary"
                  disabled={disabled}
                  onClick={() => start(true, true)}
                >
                  Chiedi a OpenAI sugli stessi dati aziendali
                </button>
              )}
            {ai && (
              <button type="button" className="primary" disabled={disabled} onClick={() => start(true)}>
                <Sparkles size={16} />{' '}
                {results
                  ? 'Aggiorna e studia con OpenAI'
                  : targets.length === 1
                    ? 'Studia con OpenAI'
                    : 'Confronta con OpenAI'}
              </button>
            )}
            <button
              type="button"
              className={ai ? 'secondary' : 'primary'}
              disabled={disabled}
              onClick={() => start(false)}
            >
              Solo indicatori
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="iv-limit" role="status">
          {error}
        </p>
      )}
      {results && (
        <>
          {asked && <small>Domanda analizzata · {asked}</small>}
          {results.issue && (
            <p role="status" className="iv-limit">
              {results.issue}
            </p>
          )}
          {results.summaries.map(({ codes, text }) => (
            <article className="iv-answer" key={codes.join()}>
              <b>OpenAI · {codes.join(' / ')}</b>
              <p>{text}</p>
            </article>
          ))}
          {results.summaries.length > 0 && (
            <small>
              Ipotesi da verificare. Margini e cassa persistenti non provano un fossato economico.
            </small>
          )}
          {results.findings.map((f, i) => (
            <CompanyCard key={f.code} finding={f} expanded={i === 0} />
          ))}
        </>
      )}
    </section>
  )
}

export function InvestmentDesk(props: Props) {
  const { services, targets } = props
  if (!services.market && !services.eulerpool)
    return <small>Per studiare le imprese abilita una fonte di bilanci in Mercati → Fonti.</small>
  if (!targets.length || targets.some((t) => !validCode(t.code)))
    return <small>Scegli un titolo e un listino verificabile.</small>
  if (new Set(targets.map((t) => t.code)).size !== targets.length)
    return <small>Seleziona codici distinti per il confronto.</small>
  const id = JSON.stringify([
    targets.map((t) => [t.code, t.isin]),
    services.market,
    services.eulerpool,
    services.ai,
  ])
  return <InvestigationPanel key={id} {...props} />
}

export function PortfolioStudy({
  rows,
  services,
  question,
  focus,
  codes,
}: {
  rows: Position[]
  services: Access
  question: string
  focus: Position[]
  codes: Record<string, string>
}) {
  const [selection, select] = useState('')
  const matched = focus.length > 0 && focus.length <= 15
  const choice = selection || (matched ? 'matched' : '0')
  const batch =
    choice === 'matched'
      ? focus
      : /^\d+$/.test(choice)
        ? rows.slice(+choice, +choice + 15)
        : rows.filter((s) => s.id === choice)
  const targets = batch.map((s) => ({ code: codes[s.id], isin: s.isin })).filter((t) => validCode(t.code))
  const excluded = batch.filter((s) => !validCode(codes[s.id]))
  return (
    <div className="ma-panel">
      <label>
        Titoli da studiare
        <select value={choice} onChange={(e) => select(e.target.value)}>
          {matched && <option value="matched">{focus.map((s) => s.id).join(' + ')}</option>}
          {Array.from({ length: Math.ceil(rows.length / 15) }, (_, i) => i * 15).map((n) => (
            <option key={n} value={n}>
              {rows.length <= 15
                ? `Intero portafoglio · ${rows.length}`
                : `Per peso · ${n + 1}–${Math.min(n + 15, rows.length)} di ${rows.length}`}
            </option>
          ))}
          {rows.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.id}
            </option>
          ))}
        </select>
      </label>
      {!!excluded.length && (
        <small className="iv-limit">Listino da verificare · {excluded.map((s) => s.id).join(', ')}</small>
      )}
      <InvestmentDesk targets={targets} services={services} question={question} />
    </div>
  )
}
