import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Download, FileUp, X } from 'lucide-react'
import {
  type Book,
  type Stock,
  type Position,
  type Thesis,
  type Trade,
  analyze,
  readCSV,
  csv,
  makeBook,
  updated,
  execute,
  stockKey,
  today,
  fmt,
  eur,
  pct,
  dateLabel,
} from './book'
import { Logo } from './visuals'
import { PriceOrigin } from './priceOrigin'
import { sample } from './sample'
import type { exchange } from './sample'
import { device, nativeAction } from './ios'
import { loadOpening, storageKey } from './opening'
import { DossierHistory } from './lotHistory'
import { ThesisLab } from './thesisLab'
import { recordStatement, statementSnapshot } from './statementHistory'
import type { Statements } from './thesisEvidence'
import { evidenceKey } from './filings'
import { EvidenceReview } from './filingsDesk'
import type { Services } from './procurement'

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Show the native dialog before child effects try to focus their input.
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === dialog.current) onClose()
      }}
    >
      <div className="dialog-body">
        <div className="panel-title">
          <h2>{title}</h2>
          <button aria-label="Chiudi" className="icon" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function saveFile(name: string, text: string) {
  // Let spreadsheet applications identify UTF-8 names such as Nestlé on open.
  const csv = name.endsWith('.csv')
  if (csv && !text.startsWith('\uFEFF')) text = '\uFEFF' + text
  if (device) return nativeAction('export', { name, text })
  const url = URL.createObjectURL(
    new Blob([text], { type: csv ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
type Props = { book: Book; commit: (b: Book) => void }
function ErrorLine({ message }: { message: string }) {
  return message ? (
    <p className="error" role="alert">
      {message}
    </p>
  ) : null
}
const numeric = (v: string) => Number(v.replace(',', '.'))
function Num({ label, value, change }: { label: string; value: string; change: (v: string) => void }) {
  return (
    <label>
      {label}
      <input inputMode="decimal" value={value} onChange={(e) => change(e.target.value)} />
    </label>
  )
}
function PhotoRestore({ commit }: Pick<Props, 'commit'>) {
  const [snapshot, preview] = useState<Book>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  async function check() {
    warn('')
    wait(true)
    try {
      const next = await loadOpening(AbortSignal.timeout(15000))
      if (!next) throw Error()
      preview(next)
    } catch {
      warn('Copia non disponibile. Verifica la connessione e l’accesso privato.')
    } finally {
      wait(false)
    }
  }
  return (
    <details className="origin-note">
      <summary>Posizioni originali dalle foto</summary>
      {snapshot ? (
        <>
          <p>
            {snapshot.stocks.length} titoli · {snapshot.stocks.map((s) => s.symbol).join(', ')}. Prezzi senza
            data.
          </p>
          <button
            className="secondary"
            type="button"
            onClick={() => {
              if (
                !window.confirm(
                  'Sostituire posizioni, tesi, diario e storico con la copia delle foto? Verrà salvato un backup locale dell’ultimo archivio.',
                )
              )
                return
              try {
                const raw = localStorage.getItem(storageKey)
                if (raw) localStorage.setItem('meridian.restore.backup', raw)
                commit(snapshot)
              } catch {
                warn('Backup non riuscito. Archivio invariato.')
              }
            }}
          >
            Ripristina posizioni originali
          </button>
        </>
      ) : (
        <button className="secondary" type="button" disabled={busy} onClick={check}>
          {busy ? 'Caricamento…' : 'Mostra anteprima'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
function Backups() {
  return ['demo', 'restore'].map((kind) => {
    try {
      const raw = localStorage.getItem(`meridian.${kind}.backup`)
      return (
        raw && (
          <button
            key={kind}
            type="button"
            className="secondary"
            onClick={() => saveFile(`meridian-${kind}.json`, raw)}
          >
            <Download /> {kind === 'demo' ? 'Demo precedente' : 'Archivio prima del ripristino'} · JSON
          </button>
        )
      )
    } catch {
      return null
    }
  })
}
export function DataForm({
  book,
  commit,
  fx,
  privateOpening,
  importOnly,
}: {
  fx: typeof exchange
  privateOpening?: boolean
  importOnly?: boolean
} & Props) {
  const [tab, setTab] = useState(book.demo ? 'Importa' : 'Quotazioni')
  const [stocks, setStocks] = useState<Stock[]>()
  const [prices, setPrices] = useState(book.stocks.map((s) => String(s.price)))
  const [rate, setRate] = useState(String(book.fx)),
    [date, setDate] = useState(today()),
    [error, setError] = useState('')
  const [fxDate, setFxDate] = useState(book.fxDate)
  const [fresh, setFresh] = useState(book.demo)
  const [confirm, setConfirm] = useState(false)
  async function load(file?: File) {
    setStocks(undefined)
    setError('')
    setConfirm(false)
    if (!file) return
    try {
      if (file.size > 2_000_000) throw Error('Massimo 2 MB.')
      setStocks(readCSV(await file.text()))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    try {
      if (date > today()) throw Error('La data è futura.')
      const rateDate = fxDate || date
      if (tab === 'Quotazioni') {
        if (prices.some((p) => !(numeric(p) > 0 && numeric(p) <= 1e12))) throw Error('Controlla i prezzi.')
        const next = book.stocks.map((s, i) => ({
          ...s,
          price: numeric(prices[i]),
          change: undefined,
          dayEUR: undefined,
        }))
        commit(updated(book, next, numeric(rate), rateDate, date))
      } else if (stocks) {
        if (!confirm) throw Error('Conferma la sostituzione prima di importare.')
        commit(
          fresh
            ? makeBook(stocks, numeric(rate), rateDate, date)
            : updated(book, stocks, numeric(rate), rateDate, date),
        )
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <form onSubmit={submit}>
      {privateOpening && <PhotoRestore commit={commit} />}
      {!importOnly && (
        <div className="tabs">
          {['Importa', 'Quotazioni', 'Esporta'].map((k) => (
            <button
              type="button"
              key={k}
              className={tab === k ? 'selected' : ''}
              onClick={() => {
                setTab(k)
                setError('')
                setConfirm(false)
              }}
            >
              {k}
            </button>
          ))}
        </div>
      )}
      {tab === 'Esporta' ? (
        <>
          <p>
            Le modifiche restano sul dispositivo. Esporta prima di cancellare i dati o cambiare dispositivo.
            Conserva i file in un luogo protetto.
          </p>
          <button
            type="button"
            className="secondary"
            onClick={() => saveFile('posizioni.csv', csv(book.stocks))}
          >
            <Download /> Posizioni CSV
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => saveFile('registro-meridian.json', JSON.stringify(book, null, 2))}
          >
            <Download /> Archivio JSON per consultazione
          </button>
          {privateOpening && <Backups />}
          {!book.demo && !privateOpening && !book.fromPhoto && (
            <>
              <label className="check">
                <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />{' '}
                Elimina il portafoglio salvato nel browser, incluse tesi e diario
              </label>
              <button
                className="secondary red"
                type="button"
                disabled={!confirm}
                onClick={() => commit(sample())}
              >
                Ripristina demo
              </button>
            </>
          )}
        </>
      ) : (
        <>
          {tab === 'Importa' ? (
            <>
              <p>
                Importa tutte le posizioni aperte in CSV, con importi nella valuta di quotazione. La colonna
                change è la variazione di seduta in percentuale, dayEUR quella in euro. Entrambe facoltative.
                Non è un collegamento a Banca Sella.
              </p>
              <button
                type="button"
                className="text-button"
                onClick={() => saveFile('modello.csv', csv(sample().stocks.slice(0, 2)))}
              >
                <Download /> Scarica modello CSV
              </button>
              <label className="upload">
                <FileUp /> Seleziona CSV
                <input type="file" accept=".csv,text/csv" onChange={(e) => load(e.target.files?.[0])} />
              </label>
              {stocks && (
                <p className="green">
                  {stocks.length} posizioni · {stocks.map((s) => s.symbol).join(', ')}
                </p>
              )}
              {!book.demo && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={fresh}
                    onChange={(e) => {
                      setFresh(e.target.checked)
                      setConfirm(false)
                    }}
                  />{' '}
                  Nuovo portafoglio (azzera anche diario, storico e tesi)
                </label>
              )}
            </>
          ) : (
            <>
              <p>
                Aggiorna le ultime quotazioni nella valuta indicata. Una rilevazione per data; sullo stesso
                giorno sostituisce la precedente. Le variazioni della vecchia seduta vengono rimosse.
              </p>
              <div className="fields">
                {book.stocks.map((s, i) => (
                  <Num
                    key={stockKey(s)}
                    label={s.symbol + ' · ' + s.currency}
                    value={prices[i]}
                    change={(p) => setPrices(prices.map((x, j) => (i === j ? p : x)))}
                  />
                ))}
              </div>
            </>
          )}
          <div className="fields">
            <label>
              Data rilevazione
              <input
                type="date"
                required={!fresh || tab === 'Quotazioni'}
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <Num
              label="USD per 1 EUR"
              value={rate}
              change={(v) => {
                setRate(v)
                setFxDate('')
              }}
            />
          </div>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setRate(String(fx.value))
              setFxDate(fx.date)
            }}
          >
            Usa BCE · {fmt(fx.value, 4)} del {dateLabel(fx.date)}
          </button>
          {tab === 'Importa' && (
            <label className="check">
              <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
              Confermo la sostituzione{' '}
              {fresh ? 'di tutti i dati locali' : 'di tutte le posizioni, conservando diario, storico e tesi'}
              .
            </label>
          )}
          <ErrorLine message={error} />
          <button className="primary" disabled={tab === 'Importa' && !stocks}>
            {tab === 'Importa' ? 'Importa portafoglio' : 'Salva rilevazione'}
          </button>
        </>
      )}
    </form>
  )
}

export function TradeForm({ book, commit, initial }: { initial?: string } & Props) {
  const [id, setId] = useState(initial ?? (book.stocks[0] ? stockKey(book.stocks[0]) : ''))
  const stock = book.stocks.find((s) => stockKey(s) === id)
  const [type, setType] = useState<Trade['type']>('Acquisto')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Book>()
  const entry = preview?.trades[0]
  const confirmation = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (entry) confirmation.current?.scrollIntoView({ block: 'nearest' })
  }, [entry])
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget),
      get = (key: string) => String(form.get(key) ?? '').trim()
    try {
      const qty = numeric(get('qty')),
        price = numeric(get('price'))
      const s =
        stock ??
        readCSV(
          csv([
            {
              symbol: get('symbol').toUpperCase(),
              exchange: get('exchange').toUpperCase(),
              isin: get('isin').toUpperCase(),
              name: get('name'),
              sector: get('sector'),
              currency: get('currency') as Stock['currency'],
              price,
              cost: price,
              quantity: qty,
            },
          ]),
        )[0]
      if (!stock && book.stocks.some((x) => stockKey(x) === stockKey(s)))
        throw Error('Titolo già presente: selezionalo dall’elenco.')
      const next = execute(
        book,
        {
          symbol: stockKey(s),
          type,
          date: get('date'),
          qty,
          price,
          fx: numeric(get('fx')),
          fee: numeric(get('fee')),
          tactical: form.has('tactical'),
          note: get('note'),
        },
        s,
      )
      if (entry && JSON.stringify(entry) === JSON.stringify(next.trades[0])) commit(next)
      else setPreview(next)
    } catch (e) {
      setPreview(undefined)
      setError((e as Error).message)
    }
  }
  return (
    <form
      onSubmit={submit}
      onChange={() => {
        setPreview(undefined)
        setError('')
      }}
    >
      <p>
        Registrazione locale · nessun ordine inviato alla banca.{' '}
        {book.demo ? 'Stai modificando il portafoglio demo.' : ''}
      </p>
      <label>
        Titolo
        <select
          value={id}
          onChange={(e) => {
            setId(e.target.value)
            if (!e.target.value) setType('Acquisto')
          }}
        >
          {book.stocks.map((s) => (
            <option key={stockKey(s)} value={stockKey(s)}>
              {s.name} · {stockKey(s)} · {s.currency}
            </option>
          ))}
          <option value="">+ Nuova azione</option>
        </select>
      </label>
      {!stock && (
        <div className="fields">
          {[
            ['name', 'Società'],
            ['symbol', 'Ticker'],
            ['exchange', 'Borsa'],
            ['sector', 'Settore'],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input required name={key} />
            </label>
          ))}
          <label>
            ISIN · facoltativo
            <input name="isin" maxLength={12} autoCapitalize="characters" autoCorrect="off" />
            <small>Per riaprire il dossier servono lo stesso ISIN, borsa, ticker e valuta.</small>
          </label>
          <label>
            Valuta
            <select name="currency">
              <option>EUR</option>
              <option>USD</option>
            </select>
          </label>
        </div>
      )}
      <div className="fields">
        <label>
          Operazione
          <select value={type} onChange={(e) => setType(e.target.value as Trade['type'])}>
            <option>Acquisto</option>
            {stock && (
              <>
                <option>Vendita</option>
                <option>Dividendo</option>
              </>
            )}
          </select>
        </label>
        <label>
          Data
          <input name="date" type="date" min={book.asOf} max={today()} defaultValue={today()} required />
        </label>
        <label>
          Quantità {stock && `(in carico: ${stock.quantity})`}
          <input key={id} name="qty" inputMode="decimal" required />
        </label>
        <label>
          {type === 'Dividendo' ? 'Dividendo unitario' : 'Prezzo eseguito'} {stock && `· ${stock.currency}`}
          <input
            key={id + type}
            name="price"
            placeholder={type === 'Dividendo' ? 'Per azione' : 'Da eseguito'}
            inputMode="decimal"
            required
          />
        </label>
        <label>
          Costi in valuta titolo
          <input key={id} name="fee" inputMode="decimal" defaultValue="0" required />
        </label>
        <label>
          USD per 1 EUR
          <input name="fx" defaultValue={book.fx} inputMode="decimal" required />
        </label>
      </div>
      <label className="check">
        <input name="tactical" type="checkbox" />
        Operazione tattica
      </label>
      <label>
        Motivazione
        <textarea name="note" rows={2} />
      </label>
      <p>
        I prezzi di mercato esistenti non cambiano. Aggiornali da Dati dopo aver inserito gli eseguiti. Le
        operazioni si registrano in ordine cronologico.
      </p>
      <ErrorLine message={error} />
      {entry && (
        <section className="execution-preview" aria-live="polite">
          <strong>
            {entry.type} · {entry.symbol}
          </strong>
          <small>
            {dateLabel(entry.date)} · {entry.qty} × {entry.price} {entry.currency} · costi {entry.fee}{' '}
            {entry.currency}
            {entry.currency === 'USD' && ` · EUR/USD ${entry.fx}`}
          </small>
          <div>
            Flusso netto <b>{eur(entry.cash)}</b>
          </div>
          {entry.type !== 'Acquisto' && (
            <div>
              {entry.type === 'Vendita' ? 'P/L al cambio dell’eseguito' : 'Dividendo netto dei costi'}{' '}
              <b>{eur(entry.realized)}</b>
            </div>
          )}
          {entry.type !== 'Dividendo' && (
            <div>
              Quantità dopo l’operazione{' '}
              <b>
                {(preview.stocks.find((s) => stockKey(s) === entry.symbol)?.quantity ?? 0).toLocaleString(
                  'it-IT',
                  { maximumFractionDigits: 8 },
                )}
              </b>
            </div>
          )}
          <small>Anteprima · imposte escluse. Modifica i campi sopra per ricalcolare.</small>
        </section>
      )}
      <button ref={confirmation} className="primary">
        {entry ? 'Conferma registrazione' : 'Verifica operazione'}
      </button>
    </form>
  )
}

export const blank: Thesis = {
  strategy: 'Growth',
  state: 'Da definire',
  idea: '',
  watch: '',
  invalid: '',
  review: '',
  target: '',
  floor: '',
}
export function Dossier({
  s,
  services,
  expanded,
  book,
  commit,
  trade,
  research,
  documents,
  dirty,
}: Props & {
  s: Position
  services: Services
  expanded: boolean
  trade: () => void
  research: () => void
  documents: () => void
  dirty: { current: boolean }
}) {
  // Streaming prices can change every second. The consent preview and saved
  // valuation assumptions must refer to the dated, archived position.
  const originalPosition = useMemo(() => analyze(book).rows.find((row) => row.id === s.id), [book, s.id])
  const note = book.evidence?.[evidenceKey(s)]
  const [th, setTh] = useState(book.theses[s.id] ?? blank)
  const [checked, remember] = useState<Statements>()
  const original = book.theses[s.id] ?? blank
  function edit(next: Thesis) {
    dirty.current =
      !!checked || (Object.keys(blank) as (keyof Thesis)[]).some((key) => next[key] !== original[key])
    setTh(next)
  }
  const field = (key: keyof Thesis) => ({
    value: th[key],
    onChange: (e: { target: { value: string } }) => edit({ ...th, [key]: e.target.value }),
  })
  const [error, setError] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    if (
      [th.floor, th.target].some((v) => v && !(numeric(v) > 0 && Number.isFinite(numeric(v)))) ||
      (th.target && th.floor && numeric(th.floor) >= numeric(th.target))
    )
      return setError('Controlla i prezzi: la soglia inferiore deve precedere l’obiettivo.')
    const revisions = [{ ...th, date: today() }, ...(book.revisions?.[s.id] ?? [])]
    const snapshot = checked && statementSnapshot(s, checked, th.invalid)
    commit({
      ...book,
      ...(snapshot && { statementHistory: recordStatement(book.statementHistory, s, snapshot) }),
      theses: { ...book.theses, [s.id]: th },
      revisions: { ...book.revisions, [s.id]: revisions },
    })
  }
  return (
    <form onSubmit={submit}>
      <div className="instrument">
        <Logo s={s.symbol} />
        <b>
          {s.name}
          <small>
            {s.id} · {s.sector}
          </small>
          {s.opened && <small>Aperta il {dateLabel(s.opened)}</small>}
        </b>
        <button type="button" className="secondary" onClick={trade}>
          Operazione
        </button>
      </div>
      <div className="summary">
        <div>
          Valore<b>{eur(s.value)}</b>
        </div>
        <div>
          Carico · {s.currency}
          <b>{fmt(s.cost, 3)}</b>
        </div>
        <div>
          Ultimo · {s.currency}
          <b>{fmt(s.price)}</b>
          <PriceOrigin s={s} book={book} />
        </div>
        <div>
          Dal carico<b>{pct(s.ret)}</b>
        </div>
      </div>
      <details className="filing-dossier">
        <summary>Fonti primarie · {note ? 'nota salvata' : 'aggiungi documenti'}</summary>
        {note && <EvidenceReview text={note} />}
        <small>Questi appunti restano separati dalla tesi e non vengono inviati al comitato AI.</small>
        <button type="button" className="secondary" onClick={documents}>
          Documenti di {s.symbol}
        </button>
      </details>
      {originalPosition && (
        <ThesisLab
          book={book}
          s={originalPosition}
          thesis={th}
          apply={edit}
          onRecord={(reports) => {
            remember(reports)
            dirty.current = true
          }}
          services={services}
          expanded={expanded}
        />
      )}
      <button type="button" className="secondary" onClick={research}>
        {book.demo ? 'Cerca sui mercati' : 'Cerca società e listino'}
      </button>
      {book.activity && <DossierHistory activity={book.activity} symbol={s.id} />}
      <div className="fields">
        <label>
          Strategia
          <input {...field('strategy')} />
        </label>
        <label>
          Stato
          <select {...field('state')}>
            {['Da definire', 'Valida', 'In revisione', 'Invalidata'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Tesi di investimento
        <textarea {...field('idea')} rows={3} placeholder="Perché possedere questa società?" />
      </label>
      <label>
        Indicatori da monitorare
        <textarea {...field('watch')} rows={2} placeholder="Ricavi, ordini, margine, flusso di cassa…" />
      </label>
      <label>
        Condizioni di invalidazione
        <textarea {...field('invalid')} rows={2} />
      </label>
      <div className="fields">
        <label>
          Soglia inferiore · {s.currency}
          <input {...field('floor')} inputMode="decimal" />
        </label>
        <label>
          Obiettivo · {s.currency}
          <input {...field('target')} inputMode="decimal" />
        </label>
      </div>
      <label>
        Prossima revisione
        <input type="date" {...field('review')} />
      </label>
      <p>Le soglie generano avvisi locali sui prezzi caricati, non ordini automatici.</p>
      {book.archivedResearch
        ?.filter((entry) => entry.id === s.id)
        .map((entry, i) => (
          <details key={i}>
            <summary>
              Vecchio dossier separato · {entry.name || entry.id} · {entry.isin || 'ISIN non noto'}
            </summary>
            <p>Identità non confermata per la posizione attuale. Soglie e stime precedenti non applicate.</p>
            {entry.thesis && <p>{entry.thesis.idea}</p>}
            <p>
              Revisioni: {entry.revisions?.length ?? 0} · Valutazione:{' '}
              {entry.model ? dateLabel(entry.model.date) : 'assente'}. Dettagli nell’archivio JSON.
            </p>
          </details>
        ))}
      <ErrorLine message={error} />
      <button className="primary">Salva tesi</button>
      {book.revisions?.[s.id]?.map((r, i) => (
        <details key={i}>
          <summary>
            {dateLabel(r.date)} · {r.strategy} · {r.state}
          </summary>
          <p>{r.idea}</p>
          <p>Indicatori: {r.watch || '—'}</p>
          <p>Invalidazione: {r.invalid || '—'}</p>
          <p>
            Soglia: {r.floor || '—'} · Obiettivo: {r.target || '—'} · Revisione: {dateLabel(r.review)}
          </p>
          <button
            type="button"
            className="secondary"
            onClick={(e) => {
              if (dirty.current && !window.confirm('Sostituire la bozza con questa revisione?')) return
              const { date: _, ...draft } = r
              edit(draft)
              e.currentTarget.form?.querySelector('textarea')?.focus()
            }}
          >
            Riprendi come bozza
          </button>
        </details>
      ))}
    </form>
  )
}
