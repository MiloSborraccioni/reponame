import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, FileText } from 'lucide-react'
import { dateLabel, fmt, signed, stockKey, type Book, type Stock } from './book'
import { Consob } from './consob'
import {
  documentUrl,
  evidenceKey,
  readFred,
  sameClass,
  series,
  withEvidence,
  type EvidenceBook,
  type Result,
} from './filings'
import './filings.css'

type Cite = (label: string, url: string) => void
const external = { target: '_blank', rel: 'noopener noreferrer' }
const resources = [
  [
    'UE · ESMA / registri nazionali',
    'https://www.esma.europa.eu/publications-and-data/databases-and-registers',
  ],
  ['Italia · 1INFO', 'https://www.1info.it/PORTALE1INFO/'],
  ['Italia · eMarket Storage', 'https://www.emarketstorage.it/it/documenti'],
  ['ASML · IR / ESEF 2025', 'https://investor.asml.com/annual-reports/2025/downloads'],
  [
    'ASML · relazione IFRS 2025',
    'https://investor.asml.com/static-files/83312e78-477d-471a-8b35-202495aced62',
  ],
]

function Edgar({ stock, cite }: { stock?: Stock; cite: Cite }) {
  const [input, set] = useState(stock?.currency === 'USD' ? stock.symbol : '')
  const ticker = input.trim().toUpperCase()
  const valid = /^[A-Z][A-Z0-9-]{0,14}$/.test(ticker)
  const [result, show] = useState<Result>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  async function load() {
    wait(true)
    show(undefined)
    warn('')
    try {
      const res = await fetch('/api/filings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker }),
      })
      const data = await res.json()
      if (!res.ok) {
        warn(data.error || 'Servizio non disponibile.')
        return
      }
      if (data.ticker !== ticker || !Array.isArray(data.items)) throw Error()
      show(data)
    } catch {
      warn('Accesso non disponibile. Usa la ricerca EDGAR.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="filing-block">
      <strong>SEC · EDGAR</strong>
      <small>
        Solo ticker USA, incluse le classi (es. BRK-B). Alla ricerca il server riceve solo il ticker.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (valid && !busy) void load()
        }}
      >
        <input
          value={input}
          aria-label="Ticker SEC"
          placeholder="MSFT"
          maxLength={15}
          disabled={busy}
          onChange={(e) => {
            set(e.target.value)
            show(undefined)
            warn('')
          }}
        />
        <button className="primary" disabled={!valid || busy}>
          {busy ? 'Ricerca…' : 'Cerca depositi'}
        </button>
      </form>
      <a
        {...external}
        href={valid ? `https://www.sec.gov/edgar/browse/?CIK=${ticker}` : 'https://www.sec.gov/edgar/search/'}
      >
        Apri EDGAR {valid ? ticker : ''}
        <ArrowUpRight size={14} />
      </a>
      <small role="status">{error}</small>
      {result && (
        <>
          <b>
            {result.name} · CIK {result.cik}
          </b>
          <small>
            {ticker} / {result.exchange} · ISIN da catalogo: {result.isin}.{' '}
            {stock && sameClass(stock, result)
              ? 'Classe coerente con il dossier.'
              : 'Abbinamento al dossier non verificato.'}{' '}
            Depositi dell’emittente, non della singola classe.
          </small>
          {!result.items.length && <small>Nessun documento recente idoneo.</small>}
          {result.items.map(({ type, date, url }) => (
            <div className="filing-line" key={url}>
              <a {...external} href={url}>
                {type} · {dateLabel(date)}
                <ArrowUpRight size={14} />
              </a>
              <button
                className="secondary"
                onClick={() => cite(`SEC ${ticker} · CIK ${result.cik} · deposito ${type} del ${date}`, url)}
              >
                Cita
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

function Fred({ cite, id }: { cite: Cite; id: keyof typeof series }) {
  const [points, set] = useState<ReturnType<typeof readFred>>([])
  const [error, warn] = useState(false)
  const [busy, wait] = useState(false)
  const values = points.map((p) => p.value)
  const min = Math.min(...values),
    range = Math.max(...values) - min
  const last = points.at(-1)
  const url = `https://fred.stlouisfed.org/series/${id}`
  async function open(file: File) {
    set([])
    warn(false)
    wait(true)
    try {
      if (file.size > 1_000_000) throw Error()
      set(readFred(await file.text(), id))
    } catch {
      warn(true)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="filing-line">
        <a {...external} href={url}>
          {id} · FRED <ArrowUpRight size={14} />
        </a>
        <a {...external} href={`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`}>
          1. Scarica CSV ↓
        </a>
      </div>
      <label>
        2. Apri CSV originale · solo sul dispositivo
        <input
          type="file"
          accept=".csv"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void open(f)
          }}
        />
      </label>
      {error && <small role="alert">Verifica intestazione, date e valori del CSV {id} (max 1 MB).</small>}
      {last && (
        <>
          <strong>
            {fmt(last.value)}% · {dateLabel(last.date)}
          </strong>
          <svg viewBox="0 0 300 68" role="img" aria-label={`${id} · ${points.length} osservazioni`}>
            <polyline
              points={values
                .map(
                  (v, i) =>
                    `${2 + (i * 296) / (values.length - 1)},${range ? 64 - ((v - min) * 60) / range : 34}`,
                )
                .join(' ')}
              stroke="var(--mint)"
              fill="none"
              strokeWidth="2"
            />
          </svg>
          <small>
            {signed(last.value - values[0])} pp dal {dateLabel(points[0].date)} · fino a 60 osservazioni
            valide, equidistanti. Date di osservazione, non di rilascio. File non autenticato.
          </small>
          <button
            className="secondary"
            onClick={() => cite(`FRED ${id} · CSV locale · ${last.date}: ${fmt(last.value)}%`, url)}
          >
            Cita osservazione
          </button>
        </>
      )}
    </>
  )
}

export function EvidenceReview({ text }: { text: string }) {
  return (
    <div className="filing-review">
      {text.split('\n').map((line, i) => {
        const url = line.trim().startsWith('https://') ? documentUrl(line.trim()) : ''
        return (
          <div key={i}>
            {url ? (
              <a {...external} href={url}>
                {new URL(url).hostname}
                <ArrowUpRight size={14} />
              </a>
            ) : (
              line || '\u00a0'
            )}
          </div>
        )
      })}
    </div>
  )
}

type Draft = { value: string; base: string }
type Props = {
  book: EvidenceBook
  onChange: (next: Book) => void
  initial?: string
  openDossier?: (id: string) => void
}

export function FilingsDesk({ book, onChange, initial, openDossier }: Props) {
  const [key, select] = useState(initial ?? '')
  const stock = book.stocks.find((s) => stockKey(s) === key) ?? book.stocks[0]
  const token = stock ? stockKey(stock) : ''
  const scope = stock ? evidenceKey(stock) : ''
  const thesis = book.theses[token]
  const [id, seriesId] = useState<keyof typeof series>('DGS10')
  const [drafts, save] = useState<Record<string, Draft>>({})
  const [review, preview] = useState(false)
  const [pending, saving] = useState(false)
  const archived = book.evidence?.[scope] ?? ''
  const draft = drafts[scope]
  const note = draft?.value ?? archived
  const dirty = note !== archived
  const conflict = dirty && draft?.base !== archived
  // A rejected archive write must not discard the user's draft or show a success state.
  useEffect(() => {
    save((previous) => {
      const entries = Object.entries(previous).filter(([key, d]) => d.value !== (book.evidence?.[key] ?? ''))
      return entries.length === Object.keys(previous).length ? previous : Object.fromEntries(entries)
    })
  }, [book.evidence])
  function edit(value: string) {
    preview(false)
    const next = { ...drafts }
    if (value === archived) delete next[scope]
    else next[scope] = { value, base: draft?.base ?? archived }
    save(next)
  }
  async function persist(value: string | null) {
    if (!stock || pending || conflict) return
    if (value === null && !window.confirm(`Eliminare la nota di ${scope} dall’archivio?`)) return
    saving(true)
    try {
      await onChange(withEvidence(book, stock, value))
    } finally {
      saving(false)
    }
  }
  const editor = useRef<HTMLTextAreaElement>(null)
  const cite: Cite = (label, url) => {
    if (pending) return
    edit(`${note ? note + '\n\n' : ''}${label}\n${url}\nFatto e pagina: \nEffetto sulla tesi: `)
    requestAnimationFrame(() => {
      const field = editor.current
      if (!field) return
      field.focus({ preventScroll: true })
      const cursor = field.value.lastIndexOf('\n')
      if (cursor >= 0) field.setSelectionRange(cursor, cursor)
      field.scrollIntoView({ block: 'center' })
    })
  }
  const [raw, set] = useState('')
  const url = documentUrl(raw)
  return (
    <section className="panel pad filings" aria-label="Fonti primarie">
      <div className="filing-head">
        <div>
          <small>INTELLIGENCE / DOSSIER</small>
          <h2>Fonti primarie</h2>
        </div>
        <FileText aria-hidden size={36} />
      </div>
      {stock && (
        <select
          aria-label="Dossier per la revisione"
          value={token}
          onChange={(e) => {
            select(e.target.value)
            preview(false)
            set('')
          }}
        >
          {book.stocks.map((s) => (
            <option key={stockKey(s)} value={stockKey(s)}>
              {s.name} · {stockKey(s)}
            </option>
          ))}
        </select>
      )}
      <div className="filing-grid">
        <Edgar key={scope} stock={stock} cite={cite} />
        <div className="filing-block">
          <strong>Europa · ESEF e Investor Relations</strong>
          <small>
            Risorse esterne, non dati acquisiti. Cerca la ragione sociale e confronta LEI, periodo e versione
            del bilancio. ASML è un esempio.
          </small>
          {resources.map(([name, href]) => (
            <a key={href} href={href} {...external}>
              {name}
              <ArrowUpRight size={14} />
            </a>
          ))}
          <input
            type="url"
            aria-label="Link al documento IR"
            placeholder="https://… documento IR pubblico"
            value={raw}
            onChange={(e) => set(e.target.value)}
          />
          <button
            className="secondary"
            disabled={!url}
            onClick={() => {
              cite('Documento indicato · non verificato', url)
              set('')
            }}
          >
            Cita {url ? new URL(url).hostname : 'link HTTPS'}
          </button>
        </div>
        <div className="filing-block">
          <strong>Macro USA · FRED</strong>
          <select aria-label="Serie FRED" value={id} onChange={(e) => seriesId(e.target.value as typeof id)}>
            {Object.entries(series).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
          <Fred key={id} id={id} cite={cite} />
        </div>
      </div>
      <details>
        <summary>CONSOB · consulta le posizioni nette corte</summary>
        <Consob isin={stock?.isin ?? ''} />
      </details>
      <div className="filing-line">
        <b>Revisione della tesi · {stock?.symbol ?? 'Appunti'}</b>
        <small role="status">
          {pending
            ? 'Salvataggio…'
            : dirty
              ? stock
                ? 'Bozza non salvata · usa «Salva in archivio» per conservarla'
                : 'Appunti non salvati · nessun titolo aperto'
              : archived
                ? 'Nota in archivio'
                : 'Nessuna nota salvata'}
        </small>
      </div>
      {stock && (
        <small>
          {stock.exchange} · {stock.isin || 'Senza ISIN: nota associata solo a sede e ticker.'}
        </small>
      )}
      {thesis?.idea && <small>Tesi: {thesis.idea}</small>}
      {thesis?.watch && <small>Indicatori: {thesis.watch}</small>}
      {thesis?.invalid && <small>Invalidazione: {thesis.invalid}</small>}
      {review && note ? (
        <EvidenceReview text={note} />
      ) : (
        <textarea
          ref={editor}
          rows={5}
          disabled={pending}
          aria-label="Appunti con fonti"
          value={note}
          onChange={(e) => edit(e.target.value)}
          placeholder="Cita una fonte, poi annota cosa conferma o smentisce la tesi."
        />
      )}
      {conflict && (
        <div role="alert">
          La nota in archivio è cambiata. Copia la bozza prima di ricaricare.
          <EvidenceReview text={archived || 'Nota rimossa'} />
        </div>
      )}
      <div className="filing-line">
        {note && (
          <button className="secondary" onClick={() => preview(!review)}>
            {review ? 'Modifica' : 'Anteprima e fonti'}
          </button>
        )}
        {dirty && (
          <button className="secondary" disabled={pending} onClick={() => edit(archived)}>
            {conflict ? 'Ricarica archivio' : 'Scarta bozza'}
          </button>
        )}
        {archived && !dirty && (
          <button className="secondary" disabled={pending} onClick={() => void persist(null)}>
            Elimina nota
          </button>
        )}
        <button
          className="primary"
          disabled={!stock || pending || !dirty || !note.trim() || conflict}
          onClick={() => void persist(note)}
        >
          Salva in archivio
        </button>
        {stock && openDossier && (
          <button className="secondary" disabled={pending || dirty} onClick={() => openDossier(token)}>
            Apri tesi · {stock.symbol}
          </button>
        )}
      </div>
      <small>
        Le bozze restano nel pannello fino alla chiusura. Solo le note salvate seguono l’archivio e la sua
        sincronizzazione, se attiva. Nessun invio all’IA né modifica alla tesi.
      </small>
    </section>
  )
}
