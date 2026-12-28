import { measuredFetch } from './meter.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  AudioLines,
  Bell,
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  Crosshair,
  ExternalLink,
  Globe2,
  Layers,
  Plus,
  ScanEye,
  Send,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { dateLabel, fmt, pct, tone, type Analysis, type Book, type Position } from './book'
import {
  impact,
  marketBrief,
  percent,
  portfolioBrief,
  questionLimit,
  type Brief,
  type Markets,
} from './brief'
import { Modal } from './forms'
import { flag } from './priorities'
import type ecb from './ecb.json'
import type releases from './news.json'
import './analyst.css'
import './briefMixer.css'
import { analystModel, deskNames, type Desk } from './analystModel'
import { committeeContext, committeeEvidence, deskBrief } from './committee'
import { CommitteeAnswer, CommitteePanel, ModelReferences } from './committeePanel'
import { CommitteeRoom } from './committeeRoom'
import './committee.css'

function Topic({
  icon: Icon,
  question,
  metric,
  summary,
  children,
}: {
  icon: LucideIcon
  question: string
  metric: ReactNode
  summary: string
  children: ReactNode
}) {
  return (
    <details className="brief-topic">
      <summary>
        <Icon size={17} />
        <strong>{question}</strong>
        <b>{metric}</b>
        <ChevronDown size={15} />
        <span>{summary}</span>
      </summary>
      <div className="brief-detail">{children}</div>
    </details>
  )
}

function References({ markets }: { markets: Markets }) {
  return (
    <div className="brief-list">
      {markets.indicators.map((m, i) => (
        <a key={m.key} href={m.link} target="_blank" rel="noreferrer">
          <span>
            [M{i + 1}] {m.name} <small>BCE · {m.date}</small>
          </span>
          <b>
            {m.value}
            <small>{m.change || '—'}</small>
          </b>
          <ExternalLink size={14} />
        </a>
      ))}
      {markets.headlines.map((n, i) => (
        <a key={n.source} href={n.link} target="_blank" rel="noreferrer">
          <span>
            [N{i + 1}] {n.title}
            <small>
              {n.source} · {dateLabel(n.date)}
            </small>
          </span>
          <ExternalLink size={14} />
        </a>
      ))}
      {!markets.indicators.length && !markets.headlines.length && (
        <small>Nessuna fonte macro disponibile.</small>
      )}
    </div>
  )
}

function Briefing({ b, book, markets }: { b: Brief; book: Book; markets: Markets }) {
  const first = b.holdings[0]
  const sector = b.sectors[0]
  const estimate = b.valued[0]
  const last = b.tactical[0]
  const fx = markets.indicators.find((m) => m.unit === 'USD')
  const quoteDate = book.quoteDate ?? book.asOf
  const live = b.holdings.filter(({ s }) => s.marketMark).length
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>Briefing locale</h2>
        <small>
          {live
            ? `${live === b.holdings.length ? 'Intraday' : 'Misto'} · ${live}/${b.holdings.length} entro 15 min`
            : `${book.demo ? 'Demo' : 'Archivio'} · ${dateLabel(quoteDate)}`}
        </small>
      </div>
      {!first ? (
        <p className="caption">
          Nessuna posizione aperta. Importa i titoli da Dati per analizzare rischi, tesi e valutazioni.
        </p>
      ) : (
        <>
          <Topic
            icon={Layers}
            question="Dove si concentra il rischio?"
            metric={percent(sector.weight)}
            summary={`${sector.name} è il primo settore per peso. Se perdesse il 10%, l’impatto sul portafoglio sarebbe ${impact(sector.weight, -10)}.`}
          >
            <p>
              {b.holdings
                .slice(0, 3)
                .map(({ s }) => s.symbol)
                .join(' · ')}
              : {percent(b.top)} del totale. Posizione maggiore: {first.s.id} ({percent(first.s.weight)}).
            </p>
            <div className="brief-list">
              {b.sectors.map((item) => (
                <div key={item.name}>
                  <span>{item.name}</span>
                  <span className="brief-track">
                    <i style={{ width: `${item.weight}%` }} />
                  </span>
                  <b>{percent(item.weight)}</b>
                </div>
              ))}
            </div>
            <small>
              Portafoglio · Pesi in euro sui soli titoli aperti. Simulazione a cambi e altri prezzi invariati.
            </small>
          </Topic>
          <Topic
            icon={Bell}
            question="Quali tesi rivedere?"
            metric={
              <span className={b.alerts.length ? 'amber' : ''}>
                {b.alerts.length === 1 ? '1 avviso' : `${b.alerts.length} avvisi`}
              </span>
            }
            summary={
              b.alerts.length
                ? `${b.alerts[0].s.id} · ${b.alerts[0].alert}. Peso complessivo delle posizioni con avvisi: ${percent(b.alertWeight)}.`
                : `Nessun avviso attivo. Il ${percent(b.undefinedWeight)} del portafoglio non ha una tesi scritta.`
            }
          >
            {b.alerts.length > 0 && (
              <div className="brief-list">
                {b.alerts.map(({ s, alert }) => (
                  <div key={s.id}>
                    <span>
                      {s.id}
                      <small>{alert}</small>
                    </span>
                    <b>{percent(s.weight)}</b>
                  </div>
                ))}
              </div>
            )}
            <p>
              Tesi · Peso senza tesi scritta: {percent(b.undefinedWeight)}. Verifica le condizioni di
              invalidazione e fissa una data di revisione nei dossier.
            </p>
            <small>
              Un avviso per posizione, su stato, soglie di prezzo o data. Nessun controllo dei prezzi in tempo
              reale.
            </small>
          </Topic>
          <Topic
            icon={ChartNoAxesCombined}
            question="Quanto coprono le valutazioni?"
            metric={percent(b.coverage)}
            summary={
              estimate
                ? `Copertura per peso. Scarto base più basso: ${estimate.s.id} (${pct(estimate.estimates[1].gap)} rispetto al prezzo).`
                : 'Nessun modello valido salvato. In Valutazioni inserisci EPS e fonte per confrontare gli scenari.'
            }
          >
            {estimate && (
              <>
                <p>
                  Il {percent(b.belowPrice)} del portafoglio ha una stima base inferiore al prezzo. Le
                  posizioni senza stima non entrano nel confronto.
                </p>
                <div className="brief-list">
                  {b.valued.map(({ s, estimates }) => (
                    <div key={s.id}>
                      <span>
                        {s.id}
                        <small>
                          Prudente {pct(estimates[0].gap)} · Espansivo {pct(estimates[2].gap)}
                        </small>
                      </span>
                      <b className={tone(estimates[1].gap)}>Base {pct(estimates[1].gap)}</b>
                    </div>
                  ))}
                </div>
              </>
            )}
            <small>
              Valutazioni · Valore attuale / prezzo − 1, senza dividendi. Gli scenari modificano la crescita
              di ±5 punti e il multiplo di ±20%. Non sono previsioni.
            </small>
          </Topic>
        </>
      )}
      <Topic
        icon={BookOpen}
        question="Come vanno le tattiche?"
        metric={b.tactical.length}
        summary={
          last
            ? `Ultima registrazione: ${last.type.toLowerCase()} · ${last.symbol} · ${dateLabel(last.date)}. ${b.saleReturn == null ? 'Nessuna vendita valutabile.' : `P/L sulle vendite: ${pct(b.saleReturn)}.`}`
            : 'Nessuna operazione contrassegnata come tattica. Le posizioni aperte da sole non descrivono gli eseguiti.'
        }
      >
        {last && (
          <p>
            Acquisti: {b.buys} · Vendite: {b.sales} · Dividendi: {b.tactical.length - b.sales - b.buys}.
          </p>
        )}
        <small>
          Diario · Solo registrazioni tattiche. P/L realizzato sulle vendite diviso per il carico ceduto, al
          cambio di ogni eseguito. Esclude dividendi e posizioni aperte: non misura il rendimento della
          strategia.
        </small>
      </Topic>
      <Topic
        icon={Globe2}
        question="Quanto conta il dollaro?"
        metric={first ? `${percent(b.usd)} USD` : 'Macro'}
        summary={`${fx ? `EUR/USD BCE: ${fx.value} (${fx.date}).` : 'Cambio BCE non disponibile.'} ${b.usd ? `Se il dollaro perde il 5% in euro, impatto stimato: ${impact(b.usd, -5)}.` : 'Nessuna posizione quotata in USD.'}`}
      >
        {first && (
          <p>
            EUR/USD applicato: {fmt(book.fx, 4)} · {dateLabel(book.fxDate)}. Lo scenario tiene fissi i prezzi
            locali e non include i ricavi in valuta o eventuali coperture.
          </p>
        )}
        <small>
          Macro · Variazioni rispetto alla rilevazione precedente e ultimo comunicato per fonte. Confronta il
          rendimento AAA a 10 anni con le ipotesi di sconto, senza equipararli.
        </small>
        <References markets={markets} />
      </Topic>
      <p className="caption">
        Dati e stime possono contenere errori. Verifica date e fonti prima di decidere. Nessuna consulenza
        finanziaria.
      </p>
    </section>
  )
}

type StockResearch = { b: Brief; id: string; select: (id: string) => void; open: (s: Position) => void }
function ThesisSelector({ b, id, select, open }: StockResearch) {
  const chosen = b.holdings.find((h) => h.s.id === id) ?? b.holdings[0]
  if (!chosen) return null
  const { s } = chosen
  return (
    <section className="panel pad thesis-selector">
      <div>
        <h2>
          <Crosshair /> Comitato tesi
        </h2>
        <small>
          Confronta la tesi con bilanci e valutazione. Metti alla prova la controtesi e scegli cosa aggiungere
          alla bozza.
        </small>
      </div>
      <select aria-label="Titolo per il comitato tesi" value={s.id} onChange={(e) => select(e.target.value)}>
        {b.holdings.map(({ s }) => (
          <option key={s.id} value={s.id}>
            {s.id} · {s.name}
          </option>
        ))}
      </select>
      <button type="button" className="primary" onClick={() => open(s)}>
        Analizza {s.symbol} <ArrowRight size={16} />
      </button>
    </section>
  )
}
function Focus({ b, book, id, select, open }: StockResearch & { book: Book }) {
  const [shock, setShock] = useState(-10)
  const chosen = b.holdings.find((h) => h.s.id === id) ?? b.holdings[0]
  if (!chosen) return null
  const { s, alert, estimates, defined } = chosen
  const thesis = book.theses[s.id]
  return (
    <section className="panel pad">
      <h2>
        <Crosshair /> Focus sul titolo
      </h2>
      <select aria-label="Titolo da analizzare" value={s.id} onChange={(e) => select(e.target.value)}>
        {b.holdings.map(({ s }) => (
          <option key={s.id} value={s.id}>
            {s.id} · {s.name}
          </option>
        ))}
      </select>
      <div className="statusrow">
        <small>
          {s.sector} · Peso {percent(s.weight)}
        </small>
        <small>
          Dal carico <b className={tone(s.ret)}>{pct(s.ret)}</b>
        </small>
      </div>
      <div className="brief-scenario">
        <label>
          {s.symbol} · Variazione simulata: {shock > 0 ? '+' : ''}
          {shock}%
          <input type="range" min="-50" max="50" value={shock} onChange={(e) => setShock(+e.target.value)} />
        </label>
        <div className="statusrow">
          <small>Impatto sul portafoglio</small>
          <strong className={tone(shock)}>{impact(s.weight, shock)}</strong>
        </div>
        <small>A cambi e altri prezzi invariati.</small>
      </div>
      <p>
        <b className={alert ? 'amber' : ''}>{alert || (defined ? thesis.state : 'Tesi da definire')}</b>
        {thesis?.watch ? ` · Da monitorare: ${thesis.watch}` : ' · Specifica nel dossier cosa monitorare.'}
      </p>
      <small>
        {estimates.length
          ? `Scarto base ${pct(estimates[1].gap)} · Modello del ${dateLabel(book.models![s.id].date)}`
          : 'Nessuna valutazione salvata utilizzabile.'}
      </small>
      <button type="button" className="text-button" onClick={() => open(s)}>
        Rivedi la tesi di {s.symbol} →
      </button>
    </section>
  )
}

type RequestData = { desk: Desk; question: string; context: string }

function Review({ data, close, send }: { data: RequestData; close: () => void; send: () => void }) {
  const [consent, setConsent] = useState(false)
  return (
    <Modal title="Anteprima per OpenAI" onClose={close}>
      <div className="brief-review">
        <b>
          {deskNames[data.desk]} · {analystModel.name} · Ragionamento alto
        </b>
        <p>
          Una richiesta a pagamento sul tuo account API OpenAI. Controlla domanda e contesto e rimuovi ogni
          informazione privata. Il server richiede store: false, che non garantisce conservazione zero.
        </p>
        <b>Domanda</b>
        <pre tabIndex={0}>{data.question}</pre>
        <b>Contesto</b>
        <pre tabIndex={0}>{data.context}</pre>
        <label className="check">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          Autorizzo l’invio a OpenAI di questa domanda e del solo contesto mostrato.
        </label>
        <div className="statusrow">
          <button className="secondary" onClick={close}>
            Modifica
          </button>
          <button className="primary" disabled={!consent} onClick={() => consent && send()}>
            <Send /> Invia a OpenAI
          </button>
        </div>
      </div>
    </Modal>
  )
}

const questions = [
  [
    'Concentrazione',
    'Quali rischi comuni potrebbero collegare le prime tre posizioni? Distingui dati disponibili, ipotesi e verifiche necessarie.',
  ],
  [
    'Dollaro',
    'Simula un calo del 10% del dollaro in euro sui soli titoli quotati in USD. Distingui il rischio di cambio diretto da quello operativo.',
  ],
  [
    'Tesi growth',
    'Quali dati di bilancio e quali revisioni delle stime dovrei controllare per mettere alla prova le tesi growth? Non inventare i dati mancanti.',
  ],
  [
    'BCE e Fed',
    'Confronta i segnali di BCE e Fed usando solo le fonti datate disponibili. Quali ipotesi sui tassi dovrei mettere alla prova?',
  ],
]

type Draft = { text: string; busy: boolean; update: (text: string) => void }

function SignalMixer({ b, draft }: { b: Brief; draft?: Draft }) {
  const [channel, tune] = useState(0)
  if (!b.holdings.length) return null
  // Evidence is local. Only the fixed question, never a readout, can enter the draft.
  const signals = [
    {
      name: `Top ${Math.min(3, b.holdings.length)}`,
      value: b.top,
      title: 'Concentrazione',
      detail: `Calo del 10% ${b.holdings.length === 1 ? 'del titolo' : `dei primi ${Math.min(3, b.holdings.length)} titoli`}: ${impact(b.top, -10)} sul totale a cambi e altri prezzi invariati.`,
      prompt: 'Come verificare se le posizioni principali sono esposte agli stessi rischi?',
    },
    {
      name: 'USD',
      value: b.usd,
      title: 'Quotazioni in dollari',
      detail: b.usd
        ? `Dollaro a −5% in euro: ${impact(b.usd, -5)} sul totale a prezzi locali invariati. Ricavi e coperture esclusi.`
        : 'Nessun titolo quotato in dollari. Il rischio sui ricavi in valuta resta da verificare.',
      prompt: 'Come distinguere il rischio di cambio diretto da quello sui ricavi?',
    },
    {
      name: 'Avvisi',
      value: b.alertWeight,
      title: 'Tesi con avvisi',
      detail: b.alerts.length
        ? `Posizioni da verificare: ${b.alerts.length} su ${b.holdings.length}. Controlla stato, soglie e date nel briefing.`
        : 'Nessun avviso attivo su stato, soglie o date. Il controllo usa gli ultimi prezzi disponibili.',
      prompt:
        'Come ordinare per priorità gli avvisi senza confondere un movimento di prezzo con una tesi invalidata?',
    },
    {
      name: 'Lacune',
      value: b.undefinedWeight,
      title: 'Senza tesi scritta',
      detail: `Dossier con un’idea scritta: ${b.holdings.filter((h) => h.defined).length} su ${b.holdings.length}. La quota misura il peso dei dossier ancora da completare.`,
      prompt:
        'Suggerisci una traccia per una tesi verificabile, con indicatori e condizioni di invalidazione.',
    },
    {
      name: 'Stime',
      value: b.coverage,
      title: 'Copertura delle stime',
      detail: b.valued.length
        ? `Modelli validi: ${b.valued.length}. Le stime base inferiori al prezzo riguardano il ${percent(b.belowPrice)} del totale.`
        : 'Nessun modello valido. Senza stime non si può confrontare il prezzo con lo scenario base.',
      prompt: 'Quali ipotesi di crescita e di sconto conviene verificare per prime in una valutazione?',
    },
  ]
  const active = signals[channel]
  const added = draft?.text.includes(active.prompt)
  const next = draft?.text ? `${draft.text}\n${active.prompt}` : active.prompt
  const tooLong = next.length > questionLimit
  return (
    <section className="brief-mixer" aria-label="Mixer del briefing">
      <div className="bm-console">
        <div className="bm-title">
          <h2>
            <AudioLines size={18} /> Mixer del briefing
          </h2>
          <small>{b.demo ? 'Demo' : 'Locale'}</small>
        </div>
        <small>Peso sul totale · Seleziona un canale</small>
        <div className="bm-channels" role="group" aria-label="Peso delle posizioni per tema">
          {signals.map(({ name, value, title }, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={channel === i}
              aria-label={`${title}: ${percent(value)}`}
              onClick={() => tune(i)}
            >
              <b>{percent(value)}</b>
              <span className="bm-meter" aria-hidden="true">
                <i style={{ height: `${value}%` }} />
                <strong style={{ bottom: `${value}%` }} />
              </span>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="bm-readout">
        <div aria-live="polite" aria-atomic="true">
          <div className="bm-title">
            <b>{active.title}</b>
            <strong>{percent(active.value)}</strong>
          </div>
          <small>{active.detail}</small>
          <p>{active.prompt}</p>
        </div>
        {draft && (
          <button type="button" disabled={draft.busy || added || tooLong} onClick={() => draft.update(next)}>
            {!added && !tooLong && <Plus size={16} />}
            {added
              ? 'Domanda in bozza'
              : tooLong
                ? 'Spazio insufficiente nella bozza'
                : 'Aggiungi alla bozza'}
          </button>
        )}
      </div>
    </section>
  )
}

function Assistant({
  b,
  markets,
  evidence,
  desk,
  prompt,
}: {
  b: Brief
  markets: Markets
  evidence: ReturnType<typeof committeeEvidence>
  desk: Desk
  prompt: string
}) {
  const [drafts, setDrafts] = useState<Partial<Record<Desk, string>>>({})
  const question = drafts[desk] ?? prompt
  const setQuestion = (text: string) => setDrafts({ ...drafts, [desk]: text })
  const editor = useRef<HTMLTextAreaElement>(null)
  const [symbols, setSymbols] = useState(false)
  const [focus, focusOn] = useState('')
  const [shareChecks, share] = useState(false)
  const [review, setReview] = useState<RequestData>()
  const [result, setResult] = useState<{ data: RequestData; answer: string; model: string }>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState<Desk>()
  const [panelBusy, lock] = useState(false)
  const busy = !!pending || panelBusy
  const request = useRef<AbortController | null>(null)
  const context = committeeContext(b, markets, symbols, desk, evidence, focus, shareChecks)
  useEffect(() => () => request.current?.abort(), [])

  async function send(data: RequestData) {
    if (
      request.current ||
      data.desk !== desk ||
      data.context !== context ||
      data.question !== question.trim()
    )
      return
    const controller = new AbortController()
    request.current = controller
    const timer = setTimeout(() => controller.abort('timeout'), analystModel.timeoutMs + 10_000)
    setReview(undefined)
    setError('')
    setResult(undefined)
    setPending(data.desk)
    focusOn('')
    share(false)
    setSymbols(false)
    try {
      const response = await measuredFetch('OpenAI', '/api/analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: controller.signal,
        redirect: 'error',
      })
      const reply = await response.json()
      controller.signal.throwIfAborted()
      if (typeof reply?.error === 'string' && reply.error) setError(reply.error)
      else if (
        response.ok &&
        typeof reply?.answer === 'string' &&
        reply.answer.trim() &&
        typeof reply.model === 'string'
      )
        setResult({ data, answer: reply.answer, model: reply.model })
      else setError('Risposta non valida. Riprova più tardi.')
    } catch {
      setError(
        !controller.signal.aborted
          ? 'Servizio non raggiungibile.'
          : controller.signal.reason === 'timeout'
            ? 'Tempo di attesa scaduto.'
            : 'Richiesta interrotta. Se già elaborata, potrebbe essere addebitata.',
      )
    } finally {
      clearTimeout(timer)
      request.current = null
      setPending(undefined)
    }
  }
  return (
    <>
      <section className="panel pad cm-online">
        <div className="statusrow">
          <h2>
            <Sparkles /> Consulta online · {deskNames[desk]}
          </h2>
          <small>OpenAI · {analystModel.name} · Ragionamento alto</small>
        </div>
        <small>
          {desk === 'committee'
            ? 'Consulta online: cinque prospettive in una risposta. Per pareri separati apri Comitato esteso, con limite e consenso dedicati.'
            : 'Un solo specialista.'}{' '}
          Ogni invio è a pagamento e richiede autorizzazione. Invia domanda, percentuali aggregate, indicatori
          e titoli dei comunicati. Note, spunte, quantità e importi restano sul dispositivo: non inserirli
          nella domanda.
        </small>
        {!!b.holdings.length && (
          <label>
            Approfondimento facoltativo
            <select
              value={focus}
              disabled={busy}
              onChange={(event) => {
                focusOn(event.target.value)
                share(false)
              }}
            >
              <option value="">Solo portafoglio</option>
              {b.holdings.map(({ s }) => (
                <option key={s.id} value={s.id}>
                  {s.id} · {s.name}
                </option>
              ))}
            </select>
            {focus && (
              <small>
                Includi per questo titolo peso, valuta, stress e, se disponibili, scarti e crescita implicita.{' '}
                {symbols
                  ? 'Sarà incluso anche il codice completo.'
                  : 'Senza codice o nome; i dati potrebbero comunque renderlo riconoscibile.'}
              </small>
            )}
          </label>
        )}
        {!!evidence.supporting.get(focus)?.length && (
          <label className="check">
            <input
              type="checkbox"
              checked={shareChecks}
              disabled={busy}
              onChange={(e) => share(e.target.checked)}
            />
            Includi le verifiche salvate disponibili (DCF, variazioni dei rapporti di bilancio e soglie).
            Confermo i diritti di condivisione.
          </label>
        )}
        {!question && !busy && (
          <div className="analyst-prompts" role="group" aria-label="Prepara una domanda">
            {questions.map(([name, text]) => (
              <button key={name} onClick={() => setQuestion(text)}>
                {name} <ArrowRight size={14} />
              </button>
            ))}
          </div>
        )}
        <label>
          <span className="statusrow">
            Domanda · {deskNames[desk]}
            <span>
              {question.length}/{questionLimit}
            </span>
          </span>
          <textarea
            ref={editor}
            placeholder={prompt}
            rows={3}
            value={question}
            maxLength={questionLimit}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
        <div className="statusrow">
          {!!b.holdings.length && (
            <label className="check">
              <input
                type="checkbox"
                checked={symbols}
                disabled={busy}
                onChange={(e) => setSymbols(e.target.checked)}
              />
              Includi simboli, settori e pesi (massimo 15 posizioni)
            </label>
          )}
          {!busy && question !== prompt && (
            <button className="text-button" onClick={() => setQuestion(prompt)}>
              Ripristina suggerimento
            </button>
          )}
          {pending ? (
            <button className="secondary" onClick={() => request.current?.abort()}>
              Interrompi · {deskNames[pending]}
            </button>
          ) : (
            <button
              className="secondary"
              disabled={busy || !question.trim() || question.length > questionLimit}
              onClick={() => setReview({ question: question.trim(), context, desk })}
            >
              <ScanEye /> Rivedi prima di inviare <ArrowRight />
            </button>
          )}
        </div>
        {pending && <small role="status">In attesa di OpenAI · {deskNames[pending]}…</small>}
        {desk === 'committee' && (
          <CommitteeRoom
            key={JSON.stringify([question, focus, symbols, b.demo, shareChecks])}
            packet={{ scope: 'analyst', question: question.trim(), context }}
            disabled={!!pending || !!review}
            lock={lock}
          />
        )}
        {review &&
          review.desk === desk &&
          review.question === question.trim() &&
          review.context === context && (
            <Review data={review} close={() => setReview(undefined)} send={() => send(review)} />
          )}
        {error && (
          <p className="error" role="alert">
            {error} Il briefing locale resta disponibile.
          </p>
        )}
        {result && (
          <div className="brief-answer" role="status">
            <h2>Risposta · {deskNames[result.data.desk]}</h2>
            <b>{result.data.question}</b>
            <small>Modello restituito da OpenAI: {result.model}</small>
            <small className="amber">
              L’IA può sbagliare o inventare riferimenti. Controlla i dati e le fonti.
            </small>
            <CommitteeAnswer answer={result.answer} />
            <details>
              <summary>Contesto inviato e riferimenti</summary>
              <pre>{result.data.context}</pre>
              {result.data.context === context && <References markets={markets} />}
            </details>
            <button
              className="text-button"
              onClick={() => {
                setResult(undefined)
                setDrafts({ ...drafts, [result.data.desk]: '' })
              }}
            >
              Cancella risposta e domanda
            </button>
          </div>
        )}
      </section>
      <SignalMixer
        b={b}
        draft={{
          text: question,
          busy,
          update: (text) => {
            setQuestion(text)
            editor.current?.focus()
          },
        }}
      />
    </>
  )
}

export function Analyst({
  book,
  stats,
  series,
  news,
  enabled,
  open,
}: {
  book: Book
  stats: Analysis
  series: typeof ecb
  news: typeof releases
  enabled: boolean
  open: (s: Position) => void
}) {
  const [desk, select] = useState<Desk>('committee')
  const [id, pick] = useState(() => stats.rows[0]?.id ?? '')
  const b = portfolioBrief(book, stats, flag)
  const research = { b, id, select: pick, open }
  const markets = marketBrief(series, news)
  const evidence = committeeEvidence(book, b)
  const report = deskBrief(desk, b, book, evidence)
  return (
    <>
      <ThesisSelector {...research} />
      <div className="analyst">
        <CommitteePanel {...{ desk, select, book, report }}>
          {desk === 'macro' && <References markets={markets} />}
          {desk !== 'macro' && desk !== 'risk' && (
            <ModelReferences book={book} desk={desk} models={evidence.models} />
          )}
        </CommitteePanel>
        {enabled ? (
          <Assistant {...{ b, markets, evidence, desk }} prompt={report.prompt} />
        ) : (
          <>
            <section className="panel pad cm-online">
              <h2>
                <ShieldCheck /> Modalità locale
              </h2>
              <small>
                Le cinque prospettive e la sintesi sono calcoli locali, non risposte IA. Per consultare{' '}
                {analystModel.name} serve una chiave API OpenAI abilitata.
              </small>
            </section>
            <SignalMixer b={b} />
          </>
        )}
        <Briefing b={b} book={book} markets={markets} />
        <div className="brief-side">
          <Focus {...research} book={book} />
        </div>
      </div>
    </>
  )
}
