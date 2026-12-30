import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, ChartNoAxesCombined, Sparkles } from 'lucide-react'
import { dateLabel, pct, signed } from './book'
import { lastSession } from './session'
import {
  minimumSectors,
  reversal,
  rotationEvidence,
  rotationSectors,
  rotationSymbols,
  type RotationReport,
  type WindowSize,
} from './rotation'
import { rotationSession as session, rotationExample, type RotationProgress } from './rotationData'
import './rotation.css'

type Props = {
  market: boolean
  ai: boolean
  demo: boolean
  interpret: (evidence: string, signal: AbortSignal) => Promise<string>
}
const sides = { eu: 'Europa', us: 'USA' }
const regions = ['eu', 'us'] as const
const periods = [5, 21, 63] as const
const pp = (n: number) => signed(Math.abs(n) < 0.005 ? 0 : n) + ' pp'

function Method({ report }: { report?: RotationReport }) {
  return (
    <details className="rt-method">
      <summary>Società, fonti e metodo</summary>
      <p>
        EODHD · storico giornaliero rettificato in USD, listino .US. Europa indica società europee tramite
        certificati quotati negli USA (ADR), non i listini europei. Il cambio incide sui rendimenti. Gli
        emittenti sono globali e le attività non sono identiche: il gruppo industriale comprende trasporto
        aereo, disinfestazione e acciaio, con Tenaris esposta all’energia.
      </p>
      <p>
        Stesso peso iniziale per titolo e per settore in ogni finestra. Si confrontano solo coppie con 3
        titoli per lato e 64 chiusure valide nelle stesse sedute USA, fino all’ultima attesa. Nessun
        riempimento dei buchi. Una sola serie assente esclude il settore da entrambe le aree e da tutti i
        periodi. Per le medie regionali e l’IA servono almeno {minimumSectors} settori completi.
      </p>
      <p>
        Un’inversione richiede il passaggio da almeno 1 punto percentuale di svantaggio ad almeno 1 di
        vantaggio, o viceversa, fra due periodi consecutivi di 21 sedute. È una soglia descrittiva, non un
        test statistico.
      </p>
      <div className="rt-grid">
        {rotationSectors.map((sector) => (
          <div key={sector.name}>
            <b>{sector.name}</b>
            {regions.map((region) => (
              <div key={region} data-side={region}>
                <strong>{sides[region]} · </strong>
                {Object.entries(sector[region]).map(([ticker, name], i) => {
                  const data = report?.observations.get(ticker)
                  return (
                    <span key={ticker}>
                      {i > 0 && ' · '}
                      {name} ({ticker})
                      {report && typeof data !== 'object' && <em> — {data ?? 'non letto'}</em>}
                    </span>
                  )
                })}
              </div>
            ))}
          </div>
        ))}
      </div>
    </details>
  )
}

type Row = RotationReport['rows'][number]
function SectorCard({ row, period, scale }: { row: Row; period: WindowSize; scale: number }) {
  const { gap, relative } = row
  const change = reversal(gap)
  return (
    <article className="rt-card">
      <div className="rt-line">
        <b>{row.sector.name}</b>
        <span>{pp(gap[period])}</span>
      </div>
      {regions.map((key) => {
        const value = row[key][period]
        const size = (50 * Math.abs(value)) / scale
        return (
          <div key={key} className="rt-bar" data-side={key}>
            <strong>{sides[key]}</strong>
            <span aria-hidden="true">
              <i style={{ left: `${value < 0 ? 50 - size : 50}%`, width: `${size}%` }} />
            </span>
            <strong>{pct(value)}</strong>
          </div>
        )
      })}
      {relative && (
        <small>
          Rispetto all’area · Europa {pp(relative.eu[period])} · USA {pp(relative.us[period])}
        </small>
      )}
      <small>
        Battono la media dello stesso settore nell’altra area: Europa {row.breadth.eu[period]}/3 · USA{' '}
        {row.breadth.us[period]}/3
      </small>
      <details>
        <summary>
          {change
            ? `Sorpasso ${change > 0 ? 'Europa' : 'USA'} a 21 sedute`
            : 'Confronta le due finestre di 21'}
        </summary>
        <div>
          Divario: {pp(gap.prior)} → {pp(gap[21])}
        </div>
        {regions.map((key) => {
          const rel = relative?.[key]
          const flip = rel && reversal(rel)
          return (
            <div key={key} data-side={key}>
              <strong>{sides[key]}</strong> {pct(row[key].prior)} → {pct(row[key][21])}
              {rel && (
                <div>
                  Scarto dall’area: {pp(rel.prior)} → {pp(rel[21])}
                  {flip ? ` · passa ${flip > 0 ? 'sopra' : 'sotto'} la media` : ''}
                </div>
              )}
            </div>
          )
        })}
      </details>
    </article>
  )
}

function Comparison({ report }: { report: RotationReport }) {
  const [period, select] = useState<WindowSize>(21)
  const [order, sort] = useState<'eu' | 'us' | 'gap'>('gap')
  const { regional, rows, dates } = report
  const scale = Math.max(1, ...rows.flatMap((row) => regions.map((key) => Math.abs(row[key][period]))))
  const ordered = [...rows].sort((a, b) => b[order][period] - a[order][period])
  const flips = regions.flatMap((key) =>
    rows.flatMap(({ relative, sector }) => {
      const direction = relative && reversal(relative[key])
      return direction
        ? [`${sector.name} (${sides[key]}) passa ${direction > 0 ? 'sopra' : 'sotto'} la media`]
        : []
    }),
  )
  const gap = regional?.gap
  const shift = gap && reversal(gap)
  return (
    <>
      <div className="rt-line">
        <b>
          {report.demo ? 'Esempio' : 'Chiusura USA'} · {dateLabel(dates[0])}
        </b>
        <small>
          {rows.length}/{rotationSectors.length} settori completi
        </small>
      </div>
      {report.missing.length > 0 && (
        <small className="rt-warning">
          Campione parziale. Serie escluse o non lette: {report.missing.join(', ')}. Vedi società e fonti.
        </small>
      )}
      {!regional && (
        <small>
          Servono {minimumSectors} coppie complete per confrontare le aree e chiedere la lettura IA.
        </small>
      )}
      {rows.length > 0 && (
        <>
          <div className="rt-picks" role="group" aria-label="Sedute di confronto">
            {periods.map((n) => (
              <button key={n} type="button" aria-pressed={n === period} onClick={() => select(n)}>
                {n} sedute
              </button>
            ))}
          </div>
          <small>
            {dateLabel(dates[period])} → {dateLabel(dates[0])} · Rendimenti in USD
          </small>
          {regional && gap && (
            <div className="rt-overview">
              <div className="rt-line">
                {regions.map((key) => (
                  <div key={key} data-side={key}>
                    <small>{sides[key]}</small>
                    <strong>{pct(regional[key][period])}</strong>
                  </div>
                ))}
                <div>
                  <small>Divario</small>
                  <strong>{pp(gap[period])}</strong>
                </div>
              </div>
              <small>
                Europa avanti in {rows.filter((r) => r.gap[period] > 0).length} settori · USA in{' '}
                {rows.filter((r) => r.gap[period] < 0).length}
              </small>
              <b>Rotazioni · 21 sedute contro le 21 precedenti</b>
              <small>
                {dateLabel(dates[42])} → {dateLabel(dates[21])} → {dateLabel(dates[0])}
              </small>
              <p>
                {shift ? `Sorpasso ${shift > 0 ? 'Europa' : 'USA'}` : 'Nessun sorpasso tra aree oltre soglia'}
                . Divario: {pp(gap.prior)} → {pp(gap[21])}.
              </p>
              <p>
                {flips.length
                  ? flips.join(' · ') + '.'
                  : 'Nessun cambio di lato oltre soglia rispetto alla propria area.'}
              </p>
            </div>
          )}
          <label className="rt-line">
            Ordina per
            <select value={order} onChange={(e) => sort(e.target.value as typeof order)}>
              <option value="gap">Divario Europa − USA</option>
              <option value="eu">Rendimento Europa</option>
              <option value="us">Rendimento USA</option>
            </select>
          </label>
          <small>Divario = Europa meno USA in punti percentuali (pp). Scala comune, zero al centro.</small>
          <div className="rt-grid">
            {ordered.map((row) => (
              <SectorCard key={row.sector.name} row={row} period={period} scale={scale} />
            ))}
          </div>
        </>
      )}
    </>
  )
}

export function RotationDesk(props: Props) {
  // A change of permissions or demo context must abort work and clear the old narrative.
  return <Desk key={`${props.market}:${props.ai}:${props.demo}`} {...props} />
}

function Desk({ market, ai, demo, interpret }: Props) {
  const [report, show] = useState(() => (demo ? rotationExample() : market ? session.current() : undefined))
  const [progress, update] = useState<RotationProgress>()
  const [note, describe] = useState('')
  const [warning, warn] = useState('')
  const active = useRef<AbortController | null>(null)
  const missing = report?.missing.length ?? rotationSymbols.length
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (!report || demo) return
    function expire() {
      if (report?.dates[0] === lastSession('.US', Date.now())) return
      active.current?.abort()
      show(undefined)
      describe('')
      warn('Nuova chiusura USA: ricarica i dati.')
    }
    const timer = setInterval(expire, 30000)
    window.addEventListener('focus', expire)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', expire)
    }
  }, [report, demo])

  async function run(withAI: boolean) {
    if (active.current || demo || !market || (withAI && !ai)) return
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    warn('')
    describe('')
    try {
      const { report: next, stopped } = await session.load(signal, update)
      signal.throwIfAborted()
      show(next)
      if (stopped) return warn(stopped)
      if (!next || !withAI) return
      const evidence = rotationEvidence(next)
      if (!evidence) return warn('Campione insufficiente o scaduto. Nessun invio a OpenAI.')
      update({ done: 0, total: 0, message: 'OpenAI · interpretazione dei confronti' })
      const text = await interpret(evidence, signal)
      signal.throwIfAborted()
      if (next.dates[0] !== lastSession('.US', Date.now())) {
        show(undefined)
        return warn('Nuova chiusura USA: ricarica i dati.')
      }
      if (!text.trim()) throw Error()
      describe(text)
    } catch {
      if (!signal.aborted) warn('Lettura non disponibile. Controlla le fonti e riprova.')
    } finally {
      if (active.current === controller) {
        active.current = null
        update(undefined)
      }
    }
  }
  function cancel() {
    active.current?.abort()
    active.current = null
    update(undefined)
    show(session.current())
    warn('Interrotto. Le serie complete restano disponibili per questa chiusura.')
  }
  return (
    <section className="panel rotation-desk" aria-label="Rotazioni settoriali">
      <div className="rt-title">
        <small>
          <ArrowLeftRight aria-hidden="true" size={15} /> ROTAZIONI · USD
        </small>
        <h2>Europa e USA a confronto</h2>
        <p>
          Sei settori, 36 società. ADR europei e azioni USA, indipendenti dal portafoglio. Il cambio incide
          sui risultati. Misuriamo rendimenti relativi, non flussi di capitale.
        </p>
      </div>
      {demo ? (
        <b className="rt-warning">
          Demo · Rendimenti e rotazioni simulati, non dati di mercato. Nessun invio.
        </b>
      ) : !market ? (
        <p>Attiva EODHD in Fonti per confrontare le chiusure dei due panieri.</p>
      ) : (
        <>
          <small>
            {missing
              ? `Fino a ${missing} richieste EODHD, con pause per la quota.`
              : 'EODHD · serie già caricate.'}{' '}
            Riuso fino alla prossima chiusura USA.{' '}
            {ai
              ? 'Con IA: una richiesta a consumo a OpenAI con panieri, date, indicatori e la domanda inserita o predefinita (max 400 caratteri). Non inserire dati personali.'
              : 'OpenAI non disponibile.'}
          </small>
          {!progress && (
            <div className="rt-actions">
              {ai && (
                <button className="primary" type="button" onClick={() => run(true)}>
                  <Sparkles aria-hidden="true" size={17} />
                  {missing ? 'Carica e interpreta con IA' : 'Interpreta con IA'}
                </button>
              )}
              {missing > 0 && (
                <button className={ai ? 'secondary' : 'primary'} type="button" onClick={() => run(false)}>
                  <ChartNoAxesCombined aria-hidden="true" size={17} />
                  {report ? 'Completa senza IA' : 'Carica senza IA'}
                </button>
              )}
            </div>
          )}
          {progress && (
            <div className="rt-loading">
              <div role="status">
                {progress.message}
                {progress.total > 0 && ` · ${progress.done}/${progress.total}`}
              </div>
              <button type="button" className="secondary" onClick={cancel}>
                Annulla
              </button>
              {progress.total > 0 && <progress value={progress.done} max={progress.total} />}
            </div>
          )}
          {warning && (
            <div className="rt-warning" role="status">
              {warning}
            </div>
          )}
          {note && (
            <div className="rt-note">
              <b>Lettura IA · OpenAI</b>
              <p>{note}</p>
              <small>Verifica i confronti qui sotto. Non è una raccomandazione.</small>
            </div>
          )}
        </>
      )}
      {report && <Comparison report={report} />}
      <Method report={report} />
    </section>
  )
}
