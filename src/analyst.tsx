import { measuredFetch } from './meter.ts'
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { priceSummary } from './portfolioPrices'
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
import { analystNotice, useServiceStatus } from './serviceStatus'
import { committeeContext, committeeEvidence, deskBrief } from './committee'
import { CommitteeAnswer, CommitteePanel, ModelReferences } from './committeePanel'
import { CommitteeRoom } from './committeeRoom'
import { CommitteeTheses } from './committeeTheses'
import { councilIntent, localDestination, matchHoldings } from './navigationIntent'
import type { CouncilView } from './councilDesk'
import { PortfolioStudy, Sectors } from './investmentDesk'
import { researchMode } from './investmentProtocol'
import { mandates, order, type Role } from './committeeProtocol'
import { statementKey } from './statementHistory'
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
  const prices = priceSummary(b.holdings.map(({ s }) => s))
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>Briefing locale</h2>
        <small>
          {prices.live || prices.closed || prices.estimated
            ? `${prices.label} · ${prices.detail}`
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
type Prepare = (id: string, role: Role) => boolean
function TeamStage({
  book,
  b,
  id,
  open,
  evidence,
  enabled,
  select,
  prepare,
  onTheses,
}: StockResearch & {
  book: Book
  evidence: ReturnType<typeof committeeEvidence>
  enabled: boolean
  prepare: Prepare
  onTheses: () => void
}) {
  const [role, choose] = useState<Role>('research')
  const [locked, warn] = useState(false)
  const holding = b.holdings.find((h) => h.s.id === id) ?? b.holdings[0]
  const s = holding?.s
  const thesis = s && book.theses[s.id]
  const report = s && book.statementHistory?.[statementKey(s)]?.[0]
  const latest =
    report &&
    (report.quarter && (!report.annual || report.quarter.date >= report.annual.date)
      ? report.quarter
      : report.annual)
  const model = evidence.models.find((m) => m.id === s?.id)
  const verified = report?.rules.filter((r) => r.breached !== null)
  const facts: Record<Role, string> = {
    research: thesis?.idea || 'Manca la motivazione scritta per detenere il titolo.',
    growth:
      latest?.salesYoY != null
        ? `Ricavi ${pct(latest.salesYoY)} a/a al ${latest.date}. Controlla quanta crescita è organica.`
        : 'Nessun confronto dei ricavi su base annua salvato.',
    forensic:
      latest?.fcfToIncome != null
        ? `FCF / utile ${fmt(latest.fcfToIncome)}% al ${latest.date}. Verifica capitale circolante e componenti non ricorrenti.`
        : 'Conversione dell’utile in cassa non verificata.',
    valuation: model
      ? `Crescita richiesta ${pct(model.required)}; con multiplo ridotto del 20% ${pct(model.compressed)}. Ipotesi del modello, non consenso.`
      : 'Nessun modello EPS valido. Verifica il metodo adatto al settore.',
    macro:
      s?.currency === 'USD'
        ? `Dollaro −10% in euro: ${impact(s.weight, -10)} sul portafoglio a parità di prezzo locale.`
        : 'Quotazione in euro: verifica comunque le valute dei ricavi e dei costi.',
    risk: s
      ? `Peso ${percent(s.weight)}. Perdita del titolo del 20%: ${impact(s.weight, -20)} sul totale a cambi e altri prezzi invariati.`
      : '',
    tactical:
      thesis?.watch ||
      'Nessun catalizzatore o indicatore annotato. Non confondere un ribasso con una finestra di ingresso.',
    contrarian:
      thesis?.invalid || 'Manca un criterio per smentire la tesi. Definisci una soglia e la relativa fonte.',
    cio:
      holding?.alert ||
      (thesis?.review ? `Revisione prevista il ${dateLabel(thesis.review)}.` : 'Revisione non pianificata.'),
    synthesis: verified?.length
      ? `${verified.filter((r) => r.breached).length} soglie violate su ${verified.length} verificabili all’ultimo controllo. Verifica le modifiche successive alla tesi.`
      : 'Nessun test quantitativo salvato e verificabile.',
  }
  return (
    <section className="team-stage" id="committee-stage">
      <div className="statusrow">
        <h2>
          <Layers size={19} /> Comitato esteso
        </h2>
        {s && (
          <select aria-label="Dossier del comitato" value={s.id} onChange={(e) => select(e.target.value)}>
            {b.holdings.map((h) => (
              <option key={h.s.id} value={h.s.id}>
                {h.s.id} · {h.s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="cr-desks" role="group" aria-label="Mandati del comitato">
        {order.map((key, i) => (
          <button key={key} aria-pressed={key === role} onClick={() => choose(key)}>
            <span>{String(i + 1).padStart(2, '0')}</span>
            {mandates[key][0]}
          </button>
        ))}
      </div>
      <article aria-live="polite">
        <small>
          {mandates[role][0]} · Verifica locale {s && ` / ${s.symbol}`} · Nessun invio
        </small>
        <p>{s ? facts[role] : 'Portafoglio vuoto.'}</p>
        <small>{mandates[role][1]}</small>
        {report && (
          <small>
            Ultima verifica: {report.source} · {dateLabel(report.captured)}
            {report.partial ? ' · parziale' : ''}
          </small>
        )}
      </article>
      <div className="statusrow">
        {s && (
          <button className="secondary" onClick={() => open(s)}>
            Apri tesi e bilanci <ArrowRight size={15} />
          </button>
        )}
        <button className="secondary" onClick={onTheses}>
          Prepara le tesi di tutti i titoli · Locale
        </button>
        {enabled && s && (
          <button className="primary" onClick={() => warn(!prepare(s.id, role))}>
            Prepara domanda · {mandates[role][0]}
          </button>
        )}
        <small>
          {enabled
            ? 'Solo bozza, senza testo della tesi. Per tutti i pareri: Consulta online → Comitato esteso. Otto analisi, CIO e sintesi sullo stesso modello.'
            : 'OpenAI non disponibile in questa sessione · nessun parere AI generato.'}
        </small>
        {locked && <small role="status">Termina la sessione in corso prima di cambiare domanda.</small>}
      </div>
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
  council,
  prepare,
  onTheses,
  feeds,
  codes,
  b,
  markets,
  evidence,
  desk,
  prompt,
}: {
  council: CouncilView
  prepare: Ref<Prepare>
  onTheses: () => void
  feeds: { market: boolean; eulerpool: boolean }
  codes: Record<string, string>
  b: Brief
  markets: Markets
  evidence: ReturnType<typeof committeeEvidence>
  desk: Desk
  prompt: string
}) {
  const [drafts, setDrafts] = useState<Partial<Record<Desk, string>>>({})
  const question = drafts[desk] ?? prompt
  const batch = localDestination(question) === 'tesiPortafoglio'
  const setQuestion = (text: string) => {
    setReview(undefined)
    setDrafts({ ...drafts, [desk]: text })
  }
  const editor = useRef<HTMLTextAreaElement>(null)
  const [symbols, setSymbols] = useState(false)
  const [focus, focusOn] = useState('')
  const reviewing =
    !b.demo && !!b.holdings.length && question !== prompt && question.length <= 400 && councilIntent(question)
  const study =
    !reviewing && !b.demo && !batch && question !== prompt && question.length <= 400 && researchMode(question)
  const rows = b.holdings.map(({ s }) => s)
  const selected = focus ? rows.filter((s) => s.id === focus) : matchHoldings(rows, question)
  const [shareChecks, share] = useState(false)
  const [review, setReview] = useState<RequestData>()
  const [result, setResult] = useState<{ data: RequestData; answer: string; model: string }>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState<Desk>()
  const [panelBusy, lock] = useState(false)
  const busy = !!pending || panelBusy
  const request = useRef<AbortController | null>(null)
  const context = committeeContext(b, markets, symbols, desk, evidence, focus, shareChecks)
  useImperativeHandle(prepare, () => (id, role) => {
    if (busy || review) return false
    if (drafts.committee && !window.confirm('Sostituire la domanda del comitato con il mandato selezionato?'))
      return true
    setDrafts({
      ...drafts,
      committee: `Focus sulla posizione [T] · ${mandates[role][0]}. ${mandates[role][1]} Usa solo le evidenze incluse. Se mancano pareri o dati, dichiaralo. Indica un controllo misurabile e la fonte da consultare.`,
    })
    focusOn(id)
    share(false)
    setSymbols(false)
    requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'center' }))
    return true
  })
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
        {!batch && !!b.holdings.length && (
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
        {!batch && !!evidence.supporting.get(focus)?.length && (
          <label className="check">
            <input
              type="checkbox"
              checked={shareChecks}
              disabled={busy}
              onChange={(e) => share(e.target.checked)}
            />
            Includi le verifiche salvate disponibili (DCF, rapporti di bilancio, variazioni e soglie).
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
            onKeyDown={(e) => {
              if (batch && !busy && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                onTheses()
              }
            }}
          />
        </label>
        {reviewing && council(question, batch ? [] : selected)}
        {study === 'rotation' && <Sectors market={feeds.market} ai demo={false} question={question} />}
        {study === 'companies' && rows.length > 0 && (
          <PortfolioStudy
            key={selected.map((s) => s.id).join()}
            rows={rows}
            focus={selected}
            services={{ ...feeds, ai: true }}
            codes={codes}
            question={question}
          />
        )}
        {study && <small>In alternativa, consulta il comitato con il solo contesto già disponibile.</small>}
        <div className="statusrow">
          {batch && <small>Alternativa locale: usa solo l’archivio, senza invii a OpenAI.</small>}
          {!batch && !!b.holdings.length && (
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
          ) : batch ? (
            <button
              className="secondary"
              aria-label="Prepara tutte le tesi"
              disabled={busy}
              onClick={onTheses}
            >
              Prepara tutte le tesi in locale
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
        {!batch && desk === 'committee' && (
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

function LocalNotice() {
  const status = useServiceStatus()
  return (
    <small>
      Le cinque prospettive e la sintesi sono calcoli locali, non risposte IA. {analystNotice(status)}
    </small>
  )
}

export function Analyst({
  council,
  book,
  archive,
  thesisRequest,
  feeds,
  codes,
  stats,
  series,
  news,
  enabled,
  open,
}: {
  council: CouncilView
  book: Book
  archive: Book
  thesisRequest: number
  feeds: { market: boolean; eulerpool: boolean }
  codes: Record<string, string>
  stats: Analysis
  series: typeof ecb
  news: typeof releases
  enabled: boolean
  open: (s: Position) => void
}) {
  const [desk, select] = useState<Desk>('committee')
  const [localRequest, setLocalRequest] = useState(0)
  const onTheses = () => setLocalRequest((n) => n + 1)
  const prepare = useRef<Prepare>(null)
  const [id, pick] = useState(() => stats.rows[0]?.id ?? '')
  const b = portfolioBrief(book, stats, flag)
  const research = { b, id, select: pick, open }
  const markets = marketBrief(series, news)
  const evidence = committeeEvidence(book, b)
  const report = deskBrief(desk, b, book, evidence)
  return (
    <>
      {(thesisRequest > 0 || localRequest > 0) && (
        <CommitteeTheses
          key={`${thesisRequest}:${localRequest}`}
          book={archive}
          open={open}
          ai={enabled}
          feeds={feeds}
        />
      )}
      <TeamStage
        {...research}
        book={book}
        onTheses={onTheses}
        evidence={evidence}
        enabled={enabled}
        prepare={(id, role) => {
          if (!prepare.current?.(id, role)) return false
          select('committee')
          return true
        }}
      />
      <div className="analyst">
        <CommitteePanel {...{ desk, select, book, report }}>
          {desk === 'macro' && <References markets={markets} />}
          {desk !== 'macro' && desk !== 'risk' && (
            <ModelReferences book={book} desk={desk} models={evidence.models} />
          )}
        </CommitteePanel>
        {enabled ? (
          <Assistant
            {...{ b, markets, evidence, desk, prepare, onTheses, feeds, codes, council }}
            prompt={report.prompt}
          />
        ) : (
          <>
            <section className="panel pad cm-online">
              <h2>
                <ShieldCheck /> Modalità locale
              </h2>
              <LocalNotice />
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
