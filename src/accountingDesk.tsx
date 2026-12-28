import { useRef, useState, type FormEvent } from 'react'
import { BookOpenCheck, Landmark, Trash2 } from 'lucide-react'
import { analyze, dateLabel, eur, pct, signed, today, tone, type Book } from './book.ts'
import { closedSummary } from './activity.ts'
import {
  ledgerTotals,
  nav,
  performanceOf,
  periodBounds,
  validAccounting,
  type AccountingData,
  type Closing,
} from './accounting.ts'
import { decimal, formats, parseStatement, reconcileStatement, type Statement } from './accountingCsv.ts'
import { AccountingRing } from './accountingRing.tsx'
import './accounting.css'

export type { AccountingData } from './accounting.ts'
type Props = { book: Book & { accounting?: AccountingData }; onChange: (next: Book) => void }

function Amount({
  label,
  n,
  format = eur,
  colored = false,
}: {
  label: string
  n?: number | null
  format?: (n: number) => string
  colored?: boolean
}) {
  const known = n != null && Number.isFinite(n)
  return (
    <div>
      <small>{label}</small>
      <b className={known && colored ? tone(n) : ''}>{known ? format(n) : '—'}</b>
    </div>
  )
}

function Reconciliation({ book }: { book: Book }) {
  const [file, setFile] = useState<Statement>()
  const [error, fail] = useState('')
  const request = useRef(0)
  async function read(f?: File) {
    const current = ++request.current
    setFile(undefined)
    fail('')
    if (!f) return
    try {
      if (f.size > 2_000_000) throw Error('File oltre 2 MB.')
      const text = await f.text()
      if (current === request.current) setFile(parseStatement(text))
    } catch (e) {
      if (current === request.current) fail(e instanceof Error ? e.message : 'Lettura non riuscita.')
    }
  }
  let report: ReturnType<typeof reconcileStatement> = []
  let warning = error
  try {
    if (file) report = reconcileStatement(book, file)
  } catch (e) {
    warning = e instanceof Error ? e.message : 'Impossibile confrontare i dati.'
  }
  const amounts = (rows: Statement['rows']) =>
    rows.length
      ? rows.map((r, i) => (
          <div key={i}>
            {r.quantity} pz · {r.currency} {r.cash != null && `· ${eur(r.cash)}`}
          </div>
        ))
      : '—'
  return (
    <details className="ac-box">
      <summary>
        <Landmark size={18} /> Banca Sella · Riconcilia CSV
      </summary>
      <p>
        Solo confronto locale, senza modifiche o salvataggio del file. Nessun collegamento bancario. Adatta
        l’estratto a uno dei due modelli UTF-8, rimuovendo i dati personali.
      </p>
      {Object.entries(formats).map(([label, line]) => (
        <p key={line}>
          {label} <code>{line}</code>
        </p>
      ))}
      <p>
        Data GG/MM/AAAA o ISO · titolo BORSA:SIMBOLO (anche ISIN per le posizioni) · EUR o USD · decimali con
        virgola o punto, senza separatori delle migliaia. Acquisto (netto negativo), Vendita o Dividendo
        (positivo), quantità positiva. Massimo 2 MB e 2.000 righe.
      </p>
      <input
        aria-label="Estratto CSV da confrontare"
        type="file"
        accept=".csv,text/csv"
        onChange={(e) => {
          read(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {warning && (
        <p role="alert" className="red">
          {warning}
        </p>
      )}
      {file && (
        <div className="ac-between">
          <b role="status">
            {file.rows.length} righe · {report.filter((r) => r.status === 'Coincide').length} corrispondenze
          </b>
          <button className="secondary" onClick={() => read()}>
            Scarta file
          </button>
        </div>
      )}
      {file && !!report.length && (
        <>
          <p>
            {file.positions
              ? 'Quantità e valuta rispetto alle posizioni attuali.'
              : 'Solo diario tra la prima e l’ultima data del file. Confronto di quantità, valuta, tipo, data e netto EUR al centesimo. Scarti su righe separate.'}
          </p>
          <div className="ac-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Titolo</th>
                  <th>CSV</th>
                  <th>Meridian</th>
                  <th>Esito</th>
                </tr>
              </thead>
              <tbody>
                {report.map((r) => {
                  const row = r.bank[0] ?? r.local[0]
                  return (
                    <tr key={r.key}>
                      <td>
                        {row.symbol}
                        <small>
                          {row.kind} {dateLabel(row.date)}
                        </small>
                      </td>
                      <td>{amounts(r.bank)}</td>
                      <td>
                        {amounts(r.local)}
                        {file.positions && r.local.length > 0 && <small>{dateLabel(book.asOf)}</small>}
                      </td>
                      <td className={r.status === 'Coincide' ? 'green' : 'amber'}>{r.status}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </details>
  )
}

function RecordClose({ data, book, onChange }: { data: AccountingData } & Props) {
  const [error, fail] = useState('')
  const rows = data.closings
  const last = rows.at(-1)
  function save(closings: Closing[]) {
    const next = { ...book, accounting: { closings } }
    if (!validAccounting(next.accounting))
      return fail(
        'Verifica date crescenti, indice positivo, NAV positivo prima e dopo il flusso, importi e limite di 5.000 chiusure.',
      )
    fail('')
    onChange(next)
  }
  function append(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const get = (key: string) => String(fields.get(key) ?? '').trim()
    const optional = (key: string) => (get(key) ? decimal(get(key)) : undefined)
    save([
      ...rows,
      {
        date: get('date'),
        securities: decimal(get('securities')),
        cash: decimal(get('cash')),
        flow: last ? decimal(get('flow')) : 0,
        index: optional('index'),
        taxes: optional('taxes'),
        fxImpact: optional('fxImpact'),
      },
    ])
  }
  const num = (label: string, name: string, required = false) => (
    <label>
      {label}
      <input
        name={name}
        inputMode="decimal"
        required={required}
        placeholder={required ? 'Obbligatorio' : 'Facoltativo'}
      />
    </label>
  )
  return (
    <details className="ac-box">
      <summary>
        <BookOpenCheck size={18} /> Registra chiusura · {rows.length} in archivio
      </summary>
      <p>
        Parti dal saldo iniziale, poi registra in ordine ogni fine mese e ogni giorno di versamento (+) o
        prelievo (−). Importi in euro a fine giornata, dopo i flussi. Nessun separatore delle migliaia.
      </p>
      <p>
        Solo capitale esterno nei flussi (0 se assente), mai operazioni o dividendi. Per il confronto usa
        sempre lo stesso indice total return in EUR. Imposte pagate (+) e contributo valutario con segno sono
        già inclusi nel NAV; riportali per l’intervallo dall’ultima chiusura.
      </p>
      <form key={last?.date ?? ''} onSubmit={append}>
        <div className="ac-grid">
          <label>
            Data
            <input name="date" type="date" max={today()} required />
          </label>
          {num('Valore titoli', 'securities', true)}
          {num('Liquidità', 'cash', true)}
          {num('Livello benchmark', 'index')}
          {last && (
            <>
              {num('Flusso esterno', 'flow', true)}
              {num('Imposte', 'taxes')}
              {num('Effetto cambio', 'fxImpact')}
            </>
          )}
        </div>
        {!!book.snapshots.length && (
          <label>
            Riprendi solo il valore titoli da una rilevazione
            <select
              defaultValue=""
              onChange={(e) => {
                const p = book.snapshots[Number(e.target.value)]
                const form = e.target.form!
                ;(form.elements.namedItem('date') as HTMLInputElement).value = p.date
                ;(form.elements.namedItem('securities') as HTMLInputElement).value = p.value.toFixed(2)
                e.target.value = ''
              }}
            >
              <option value="" disabled>
                Seleziona data e verifica
              </option>
              {book.snapshots.map((p, i) => (
                <option key={i} value={i} disabled={!!last && p.date <= last.date}>
                  {dateLabel(p.date)} · {eur(p.value)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="ac-verify">
          <input type="checkbox" required />
          Confermo i saldi e la copertura di tutti i flussi esterni a fine giornata.
        </label>
        <button className="primary">Salva chiusura</button>
        {error && (
          <p className="red" role="alert">
            {error}
          </p>
        )}
      </form>
      {last && (
        <>
          <div className="ac-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Chiusura</th>
                  <th>Titoli</th>
                  <th>Cassa</th>
                  <th>Flusso</th>
                  <th>Indice</th>
                  <th>Imposte</th>
                  <th>Cambio</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].reverse().map((r) => (
                  <tr key={r.date}>
                    <td>{dateLabel(r.date)}</td>
                    <td>{eur(r.securities)}</td>
                    <td>{eur(r.cash)}</td>
                    <td>{eur(r.flow)}</td>
                    <td>{r.index ?? '—'}</td>
                    <td>{r.taxes == null ? '—' : eur(r.taxes)}</td>
                    <td>{r.fxImpact == null ? '—' : eur(r.fxImpact)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="secondary"
            onClick={() => {
              if (window.confirm(`Eliminare l’ultima chiusura del ${dateLabel(last.date)}?`))
                save(rows.slice(0, -1))
            }}
          >
            <Trash2 size={15} /> Elimina ultima chiusura
          </button>
        </>
      )}
    </details>
  )
}

export function AccountingDesk({ book, onChange }: Props) {
  const [period, select] = useState('')
  const analysis = analyze(book)
  const data = book.accounting ?? { closings: [] }
  if (!validAccounting(data)) return <p role="alert">Chiusure non valide. Verifica l’archivio.</p>
  const dates = [...data.closings, ...book.trades]
    .map((p) => p.date)
    .concat(book.activity?.closed.map((r) => r.closed) ?? [])
  const options = (length: number) =>
    [...new Set(dates.map((d) => d.slice(0, length)))]
      .sort()
      .reverse()
      .map((d) => (
        <option key={d} value={d}>
          {length === 4 ? d : dateLabel(d)}
        </option>
      ))
  const result = performanceOf(data, period)
  const bounds = periodBounds(period)
  const end =
    result?.last ?? (period ? data.closings.find((p) => p.date === bounds.to) : data.closings.at(-1))
  const inPeriod = (date: string) =>
    date > (result?.first.date ?? bounds.from) && date <= (result?.last.date ?? bounds.to)
  const trades = book.trades.filter((t) => inPeriod(t.date))
  const lots = book.activity?.closed.filter((r) => inPeriod(r.closed))
  const totals = ledgerTotals(trades)
  const delta = result?.benchmark != null && result.twr != null ? result.twr - result.benchmark : null
  return (
    <div className="ac-desk">
      <section className="ac-box ac-hero">
        <div className="ac-between">
          <h2>Contributi aperti</h2>
          <small>
            Titoli · {eur(analysis.nav)} · {dateLabel(book.asOf)}
          </small>
        </div>
        <AccountingRing analysis={analysis} />
        <p>
          <span className="green">● Utile</span> · <span className="red">● Perdita</span> · Ampiezza
          proporzionale al valore assoluto del P/L latente. Carico e prezzo al cambio del libro, senza effetto
          storico del dollaro.
        </p>
      </section>
      <section className="ac-box">
        <div className="ac-between">
          <h2>Risultato e attribuzione</h2>
          <select aria-label="Periodo contabile" value={period} onChange={(e) => select(e.target.value)}>
            <option value="">Dall’inizio</option>
            <optgroup label="Anni">{options(4)}</optgroup>
            <optgroup label="Mesi">{options(7)}</optgroup>
          </select>
        </div>
        {result ? (
          <p>
            {dateLabel(result.first.date)} → {dateLabel(result.last.date)} · Chiusure confermate
            {period && result.last.date < bounds.to ? ' · Periodo parziale' : ''}
          </p>
        ) : (
          <p className="amber">
            {period
              ? `Servono la chiusura del ${dateLabel(bounds.from)} e quella di fine periodo.`
              : 'Registra almeno due chiusure con liquidità e flussi. Le rilevazioni dei soli titoli non bastano.'}{' '}
            Diario mostrato per il periodo selezionato.
          </p>
        )}
        <div className="ac-grid">
          <Amount label="TWR" n={result?.twr} format={pct} colored />
          <Amount label="XIRR annuo" n={result?.xirr} format={pct} />
          <Amount label="Benchmark" n={result?.benchmark} format={pct} />
          <Amount label="TWR − benchmark" n={delta} format={(n) => signed(n) + ' pp'} colored />
          <Amount label={end ? 'NAV · ' + dateLabel(end.date) : 'NAV finale'} n={end ? nav(end) : null} />
          <Amount label="Cassa finale" n={end?.cash} />
          <Amount label="Flussi esterni" n={result?.netFlows} />
          <Amount label="P/L del periodo" n={result?.profit} colored />
          <Amount label="Effetto cambio" n={result?.fxImpact} colored />
          <Amount label="Imposte pagate" n={result?.taxes} />
          <Amount label="Realizzato · vendite" n={totals?.sales} colored />
          <Amount label="Dividendi netti di costi" n={totals?.dividends} />
        </div>
        <p>
          TWR: crescita concatenata prima dei flussi di fine giornata. XIRR: rendimento annualizzato su 365
          giorni, omesso con più cambi di segno o fuori intervallo. Il P/L è la variazione del NAV al netto
          dei flussi esterni. Le componenti informative non si sommano al risultato.
        </p>
        <div className="ac-scroll" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Diario · eseguiti</th>
                <th>N.</th>
                <th>Realizzato</th>
                <th>Dividendi</th>
                <th>Commissioni</th>
                <th>Δ cassa</th>
              </tr>
            </thead>
            <tbody>
              {['Strategici¹', 'Tattici', 'Totale'].map((name, i) => {
                const subset = trades.filter((t) => i === 2 || t.tactical === (i === 1))
                const row = ledgerTotals(subset)
                return (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>{subset.length}</td>
                    {[row?.sales, row?.dividends, row?.fees, row?.cash].map((n, j) => (
                      <td key={j}>{n == null ? '—' : eur(n)}</td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p>
          ¹ Eseguiti non marcati come tattici. Classificazione dell’operazione, non del lotto. Cambio
          all’esecuzione; costi già nel carico o nell’incasso. Dati gestionali, non fiscali.
        </p>
        {!!lots?.length && (
          <p>
            Storico foto separato · {lots.length} lotti chiusi · {eur(closedSummary(lots).net)} realizzati.
            Esclusi dal diario per evitare duplicazioni.
          </p>
        )}
      </section>
      <RecordClose data={data} book={book} onChange={onChange} />
      <Reconciliation book={book} />
    </div>
  )
}
