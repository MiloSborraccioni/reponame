import { useRef, useState, type FormEvent } from 'react'
import { BookOpenCheck, CalendarDays, Landmark, Trash2 } from 'lucide-react'
import {
  analyze,
  dateLabel,
  eur,
  fmt,
  pct,
  signed,
  stockKey,
  today,
  tone,
  validFx,
  type Book,
} from './book.ts'
import {
  accountingJournal,
  compareHoldings,
  compareSecurities,
  dividendPlan,
  ledgerTotals,
  liquidity,
  nav,
  performanceOf,
  periodBounds,
  realizedGroups,
  usdEquivalent,
  usLevelEUR,
  validAccounting,
  type AccountingData,
  type Closing,
  type DividendForecast,
} from './accounting.ts'
import { decimal, formats, parseStatement, reconcileStatement, type Statement } from './accountingCsv.ts'
import { bankSheet, mappedStatement, closingHeader, importClosings } from './accountingCsv.ts'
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

function StatementComparison({ book }: { book: Book }) {
  const [file, setFile] = useState<Statement>()
  const [sheet, load] = useState<ReturnType<typeof bankSheet>>()
  const [kind, pick] = useState<keyof typeof formats>('posizioni')
  const [italian, locale] = useState(false)
  const [map, assign] = useState<Record<string, string>>({})
  const [error, fail] = useState('')
  const request = useRef(0)
  async function read(f?: File) {
    const current = ++request.current
    setFile(undefined)
    load(undefined)
    assign({})
    fail('')
    if (!f) return
    try {
      if (f.size > 2_000_000) throw Error('File oltre 2 MB.')
      const text = await f.text()
      if (current !== request.current) return
      try {
        setFile(parseStatement(text))
      } catch (error) {
        const parsed = bankSheet(text)
        if (Object.values(formats).includes(parsed.columns.join(';').toLowerCase())) throw error
        load(parsed)
      }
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
    <details id="sella-import">
      <summary>
        <Landmark size={18} /> Banca Sella · Riconcilia CSV
      </summary>
      <p>
        {book.stocks.length} posizioni in archivio · {dateLabel(book.asOf)} · {book.trades.length} eseguiti
        manuali. Il confronto segue le date del CSV, non il filtro contabile.
        {!book.asOf && ' Per confrontare le posizioni registra prima la data in Dati → Quotazioni.'}
      </p>
      <p>
        Solo confronto locale, senza modifiche o salvataggio del file. Nessun collegamento bancario. Adatta
        l’estratto a uno dei due modelli UTF-8 oppure associa manualmente le colonne. Rimuovi i dati
        personali.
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
      {sheet && (
        <div className="idea-inputs">
          <label>
            Prospetto
            <select
              value={kind}
              onChange={(e) => {
                pick(e.target.value as typeof kind)
                setFile(undefined)
              }}
            >
              <option value="posizioni">Posizioni</option>
              <option value="movimenti">Movimenti</option>
            </select>
          </label>
          {formats[kind].split(';').map((key) => (
            <label key={key}>
              {key}
              <select
                value={map[key] ?? ''}
                onChange={(e) => {
                  assign({ ...map, [key]: e.target.value })
                  setFile(undefined)
                }}
              >
                <option value="">Assegna colonna</option>
                {sheet.columns.map((name, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={italian}
              onChange={(e) => {
                locale(e.target.checked)
                setFile(undefined)
              }}
            />
            Formato italiano 1.234,56
          </label>
          <button
            className="secondary"
            onClick={() => {
              try {
                setFile(
                  mappedStatement(
                    sheet,
                    kind,
                    formats[kind].split(';').map((k) => (map[k] ? Number(map[k]) : -1)),
                    italian,
                  ),
                )
                fail('')
              } catch (e) {
                fail((e as Error).message)
              }
            }}
          >
            Confronta colonne
          </button>
        </div>
      )}
      {warning && (
        <p role="alert" className="red">
          {warning}
        </p>
      )}
      {file && (
        <div className="ac-between">
          <b role="status">
            {file.rows.length} righe ·{' '}
            {warning
              ? 'Confronto sospeso'
              : `${report.filter((r) => r.status === 'Coincide').length} corrispondenze`}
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
              : 'Solo Diario → Manuale tra la prima e l’ultima data del file. Confronto di titolo, quantità, valuta, tipo, data e netto EUR al centesimo. Scarti su righe separate.'}
          </p>
          {report.some((row) => row.possibleLots) && (
            <p>
              Lotti in foto: stessa data di vendita, titolo, valuta e quantità. Il P/L non è il netto
              incassato: questi indizi non confermano movimenti e non aumentano le corrispondenze.
            </p>
          )}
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
                      <td className={r.status === 'Coincide' ? 'green' : 'amber'}>
                        {r.status}
                        {r.possibleLots > 0 && <small>Lotti in foto da verificare: {r.possibleLots}</small>}
                      </td>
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

const indexLevel = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 6 })

function Reconciliation({ book, period }: { book: Book; period: string }) {
  const holdings = compareHoldings(book)
  const different = holdings.filter((row) => row.differences.length)
  const checks = compareSecurities(book, period)
  const latest = checks.find((row) => row.value != null)
  const gaps = checks.filter((row) => row.status === 'Solo rilevazione')
  const mismatches = checks.filter((row) => row.status === 'Valori diversi')
  const matched = checks.filter((row) => row.status === 'Titoli allineati')
  const last = book.accounting?.closings.at(-1)
  return (
    <section className="ac-box ac-checks">
      <h2>Riconciliazione</h2>
      <p>Controlli interni all’archivio. Per un riscontro bancario confronta l’estratto CSV qui sotto.</p>
      {holdings.length > 0 ? (
        <details>
          <summary>
            Diario → Aperte · {book.activity!.open.length} in foto · {book.stocks.length} in portafoglio ·{' '}
            {different.length} da verificare
          </summary>
          <p>
            Foto originali e posizioni attuali, indipendenti dal periodo. Verifica le differenze con le
            operazioni successive e gli aggiornamenti CSV: da sole non provano acquisti o vendite.
          </p>
          <div className="ac-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Titolo</th>
                  <th>Foto · pezzi × carico</th>
                  <th>Portafoglio · pezzi × carico</th>
                  <th>Differenze</th>
                </tr>
              </thead>
              <tbody>
                {holdings.map(({ symbol, stock, photo, differences }) => (
                  <tr key={symbol}>
                    <td>{symbol}</td>
                    <td>
                      {photo ? (
                        <>
                          {photo.qty} × {photo.cost} {photo.currency}
                          <small>
                            {photo.name} · {dateLabel(photo.opened)}
                          </small>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      {stock ? (
                        <>
                          {stock.quantity} × {stock.cost} {stock.currency}
                          <small>
                            {stock.name} · {dateLabel(stock.opened ?? '')}
                          </small>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className={differences.length ? 'amber' : ''}>
                      {differences.join(' · ') || 'Nessuna'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : (
        <p>Posizioni in archivio: {book.stocks.length}. Nessuna foto originale da confrontare.</p>
      )}
      {checks.length > 0 ? (
        <details>
          <summary>
            Titoli nel periodo · {matched.length} date allineate · {mismatches.length} scarti ·{' '}
            {checks.length - matched.length - mismatches.length} non confrontabili
          </summary>
          <p>
            Solo titoli della stessa data, al centesimo. Verifica prezzi e cambio in caso di scarto.
            {gaps.length > 0 && ` Rilevazioni senza chiusura: ${gaps.length}.`}
            {gaps.some((p) => last && p.date < last.date) &&
              ' Le chiusure si aggiungono solo in coda: controlla la serie prima di proseguire.'}
          </p>
          <div className="ac-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Rilevazione</th>
                  <th>Titoli in chiusura</th>
                  <th>Riscontro</th>
                </tr>
              </thead>
              <tbody>
                {checks.map(({ date, value, securities, status }) => (
                  <tr key={date}>
                    <td>{dateLabel(date)}</td>
                    <td>{value == null ? '—' : eur(value)}</td>
                    <td>{securities == null ? '—' : eur(securities)}</td>
                    <td>{status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : (
        <p>Nessuna rilevazione né chiusura nel periodo. Registra i prezzi in Dati → Quotazioni.</p>
      )}
      {latest && (
        <p>
          Ultima rilevazione nel periodo · {dateLabel(latest.date)} · {eur(latest.value!)} di soli titoli.
          {(!last || latest.date > last.date) &&
            latest.date <= today() &&
            ' In «Registra chiusura» puoi riprendere data e valore, poi verificare cassa e flussi sull’estratto.'}
        </p>
      )}
      <StatementComparison book={book} />
    </section>
  )
}

function CurrencyFields({ date }: { date: string }) {
  const [cash, setCash] = useState('')
  const [rate, setRate] = useState('')
  const [index, setIndex] = useState('')
  const amount = decimal(cash),
    cashFx = decimal(rate)
  const needed = (!!cash && amount !== 0) || !!index
  const level = usLevelEUR({ usTR: decimal(index), cashFx })
  const ready = validFx(cashFx) && (!index || level != null) && (!cash || Number.isFinite(amount))
  return (
    <>
      <label>
        Cassa USD
        <input
          name="cashUsd"
          inputMode="decimal"
          required
          placeholder="Obbligatorio"
          value={cash}
          onChange={(e) => setCash(e.target.value)}
        />
      </label>
      <label>
        USA · S&amp;P 500 TR (USD)
        <input
          name="usTR"
          inputMode="decimal"
          placeholder="Facoltativo"
          value={index}
          onChange={(e) => setIndex(e.target.value)}
        />
      </label>
      <label>
        Cambio EUR/USD
        <input
          name="cashFx"
          inputMode="decimal"
          placeholder="USD per 1 EUR"
          required={needed}
          value={rate}
          onChange={(e) => setRate(e.target.value)}
        />
      </label>
      {needed && (
        <div style={{ gridColumn: '1 / -1' }}>
          <span aria-live="polite">
            {ready ? (
              <>
                1 EUR = {rate} USD
                {!!cash && amount !== 0 && (
                  <>
                    {' '}
                    · Cassa: {cash} $ ÷ {rate} = {eur(amount / cashFx)}
                  </>
                )}
                {level != null && (
                  <>
                    {' '}
                    · USA: {index} ÷ {rate} = {indexLevel(level)} punti in EUR
                  </>
                )}
              </>
            ) : (
              'Verifica importi e cambio EUR/USD di chiusura. Il cambio serve anche con il solo indice USA.'
            )}
          </span>
          {ready && (
            <label className="ac-verify">
              <input key={[date, cash, rate, index].join('|')} type="checkbox" required />
              Ho verificato il cambio di questa chiusura e la conversione da USD a EUR.
            </label>
          )}
        </div>
      )}
    </>
  )
}

function RecordClose({ data, book, onChange }: { data: AccountingData } & Props) {
  const [batch, preview] = useState<Closing[]>()
  const readId = useRef(0)
  const [error, fail] = useState('')
  const [date, setDate] = useState('')
  const rows = data.closings
  const last = rows.at(-1)
  const now = today()
  const available = compareSecurities(book)
    .filter((p) => p.value != null && (!last || p.date > last.date) && p.date <= now)
    .reverse()
  function save(closings: Closing[]) {
    const next = { ...book, accounting: { ...data, closings } }
    if (!validAccounting(next.accounting))
      return fail(
        'Verifica date crescenti, indici positivi, cambio EUR/USD per cassa USD e indice USA, NAV positivo prima e dopo il flusso e limite di 5.000 chiusure.',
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
        cashUsd: decimal(get('cashUsd')),
        cashFx: optional('cashFx'),
        flow: last ? decimal(get('flow')) : 0,
        index: optional('index'),
        europeTR: optional('europeTR'),
        usTR: optional('usTR'),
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
    <details className="ac-box" id="account-closing">
      <summary>
        <BookOpenCheck size={18} /> Registra chiusura · {rows.length} in archivio
      </summary>
      <details className="fact-map">
        <summary>Importa serie di chiusure CSV</summary>
        <p>
          Solo in coda · date AAAA-MM-GG · fino a 5.000 saldi complessivi. Verifica cambi, imposte, flussi e
          livelli total return. Primo saldo senza flusso, imposte o effetto cambio.
        </p>
        <code style={{ overflowWrap: 'anywhere' }}>{closingHeader}</code>
        <input
          type="file"
          accept=".csv"
          aria-label="Chiusure CSV"
          onChange={async (e) => {
            const f = e.target.files?.[0],
              id = ++readId.current
            e.target.value = ''
            preview(undefined)
            fail('')
            if (!f) return
            try {
              if (f.size > 2_000_000) throw Error('File oltre 2 MB.')
              const text = await f.text()
              if (id === readId.current) preview(importClosings(text, rows))
            } catch (e) {
              if (id === readId.current) fail((e as Error).message)
            }
          }}
        />
        {batch && (
          <>
            <p>
              {batch.length} chiusure · {batch[0].date} → {batch.at(-1)!.date} · ultimo NAV{' '}
              {eur(nav(batch.at(-1)!))}
            </p>
            <button
              className="secondary"
              onClick={() => {
                save([...rows, ...batch])
                preview(undefined)
              }}
            >
              Conferma e aggiungi chiusure
            </button>
          </>
        )}
      </details>
      <p>
        Parti dal saldo iniziale, poi registra in ordine ogni fine mese e ogni giorno di versamento (+) o
        prelievo (−). Importi in euro a fine giornata, dopo i flussi, salvo la cassa e l’indice USA in USD.
        Inserisci 0 solo per saldi verificati a zero. Se hai dollari, indica il cambio di chiusura (USD per 1
        EUR). Nessun separatore delle migliaia.
      </p>
      <p>
        Solo capitale esterno nei flussi (0 se assente), mai operazioni o dividendi. Imposte pagate (+) e
        contributo valutario con segno sono già inclusi nel NAV; riportali per l’intervallo dall’ultima
        chiusura.
      </p>
      <p>
        Benchmark manuali: inserisci i livelli di chiusura, non le variazioni percentuali. Usa sempre le
        stesse serie con dividendi reinvestiti: STOXX Europe 600 Gross Return in EUR, S&amp;P 500 Total Return
        in USD e, se desideri, un indice personale total return in EUR.
      </p>
      <form key={last?.date ?? ''} onSubmit={append}>
        <div className="ac-grid">
          <label>
            Data
            <input name="date" type="date" max={now} required onChange={(e) => setDate(e.target.value)} />
          </label>
          {num('Valore titoli', 'securities', true)}
          {num('Cassa EUR', 'cash', true)}
          {num('Benchmark personale (EUR)', 'index')}
          {num('Europa · STOXX 600 GR (EUR)', 'europeTR')}
          <CurrencyFields date={date} />
          {last && (
            <>
              {num('Flusso esterno', 'flow', true)}
              {num('Imposte', 'taxes')}
              {num('Effetto cambio', 'fxImpact')}
            </>
          )}
        </div>
        {!!available.length && (
          <label>
            Riprendi solo il valore titoli da una rilevazione
            <select
              defaultValue=""
              onChange={(e) => {
                const p = available[Number(e.target.value)]
                const form = e.target.form!
                setDate(p.date)
                ;(form.elements.namedItem('date') as HTMLInputElement).value = p.date
                ;(form.elements.namedItem('securities') as HTMLInputElement).value = fmt(p.value!).replaceAll(
                  '.',
                  '',
                )
                e.target.value = ''
              }}
            >
              <option value="" disabled>
                Seleziona data e verifica
              </option>
              {available.map((p, i) => (
                <option key={i} value={i}>
                  {dateLabel(p.date)} · {eur(p.value!)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="ac-verify">
          <input key={date} type="checkbox" required />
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
                  <th>Cassa EUR</th>
                  <th>Cassa USD</th>
                  <th>EUR/USD</th>
                  <th>Totale cassa</th>
                  <th>Flusso</th>
                  <th>Personale EUR</th>
                  <th>Europa EUR</th>
                  <th>USA USD</th>
                  <th>USA in EUR</th>
                  <th>Imposte</th>
                  <th>Cambio</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].reverse().map((r) => (
                  <tr key={r.date}>
                    <td>{dateLabel(r.date)}</td>
                    <td>{eur(r.securities)}</td>
                    <td>{r.cashUsd == null ? '—' : eur(r.cash)}</td>
                    <td>{r.cashUsd == null ? '—' : fmt(r.cashUsd)}</td>
                    <td>{r.cashFx ?? '—'}</td>
                    <td>{eur(liquidity(r))}</td>
                    <td>{eur(r.flow)}</td>
                    <td>{r.index ?? '—'}</td>
                    <td>{r.europeTR ?? '—'}</td>
                    <td>{r.usTR ?? '—'}</td>
                    <td>{r.usTR == null ? '—' : indexLevel(usLevelEUR(r)!)}</td>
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

function Dividends({ book, data, onChange }: Props & { data: AccountingData }) {
  const [selected, selectYear] = useState('')
  const [error, fail] = useState('')
  const forecasts = data.forecasts ?? []
  const current = today().slice(0, 4)
  const years = new Set([
    ...forecasts.map((f) => f.date.slice(0, 4)),
    ...book.trades.filter((t) => t.type === 'Dividendo').map((t) => t.date.slice(0, 4)),
  ])
  const year = selected || (years.has(current) ? current : ([...years].sort().at(-1) ?? current))
  years.add(current)
  years.add(year)
  const plan = dividendPlan(data, book.trades, year)
  function save(forecasts: DividendForecast[]) {
    const accounting = { ...data, forecasts }
    if (!validAccounting(accounting)) {
      fail('Verifica titolo, data e importo positivo. Una previsione per titolo e data, massimo 2.000.')
      return false
    }
    const next = { ...book, accounting }
    onChange(next)
    fail('')
    return true
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const stock = book.stocks.find((s) => stockKey(s) === fields.get('symbol'))
    if (!stock) return fail('Scegli un titolo aperto.')
    const date = String(fields.get('date'))
    const netEUR = decimal(String(fields.get('netEUR')))
    if (
      save([
        ...forecasts,
        { symbol: stockKey(stock), name: stock.name, currency: stock.currency, date, netEUR },
      ])
    ) {
      selectYear(date.slice(0, 4))
      form.reset()
    }
  }
  return (
    <section className="ac-box" id="account-dividends">
      <div className="ac-between">
        <h2>Dividendi · piano e incassi</h2>
        <select aria-label="Anno dei dividendi" value={year} onChange={(e) => selectYear(e.target.value)}>
          {[...years]
            .sort()
            .reverse()
            .map((y) => (
              <option key={y}>{y}</option>
            ))}
        </select>
      </div>
      {plan.entries.length ? (
        <div className="ac-grid" aria-live="polite">
          <Amount label="Attesi · stime manuali" n={plan.expected} />
          <Amount label="Incassati · diario" n={plan.paid} />
        </div>
      ) : (
        <p>Nessuna previsione o incasso registrato per il {year}.</p>
      )}
      <p>
        Anno solare indipendente dal periodo contabile. Le stime restano separate dagli incassi: non generano
        operazioni e non modificano saldo o rendimento. Registra gli incassi effettivi nel diario.
      </p>
      {!!plan.entries.length && (
        <div className="ac-scroll" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Titolo</th>
                <th>Atteso</th>
                <th>Incassato</th>
                <th>Fonte</th>
              </tr>
            </thead>
            <tbody>
              {plan.entries.map((f, i) => (
                <tr key={i}>
                  <td>{dateLabel(f.date)}</td>
                  <td>
                    {f.symbol}
                    <small>{f.name}</small>
                  </td>
                  <td>{f.estimate ? eur(f.value) : '—'}</td>
                  <td>{!f.estimate ? eur(f.value) : '—'}</td>
                  <td>
                    {f.estimate ? (
                      <button
                        className="secondary"
                        aria-label={`Elimina stima ${f.symbol} del ${f.date}`}
                        onClick={() => {
                          if (window.confirm(`Eliminare la stima ${f.symbol} del ${dateLabel(f.date)}?`))
                            save(forecasts.filter((item) => item.symbol !== f.symbol || item.date !== f.date))
                        }}
                      >
                        <Trash2 size={15} /> Stima
                      </button>
                    ) : (
                      'Diario'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!!book.stocks.length && (
        <details>
          <summary>
            <CalendarDays size={18} /> Aggiungi previsione
          </summary>
          <p>
            Indica il netto totale atteso in euro per il titolo, non l’importo per azione. Per titoli in
            dollari inserisci il tuo controvalore stimato.
          </p>
          <form className="ac-grid" onSubmit={add}>
            <label>
              Titolo
              <select name="symbol" required defaultValue="">
                <option disabled value="">
                  Seleziona
                </option>
                {book.stocks.map((s) => (
                  <option key={stockKey(s)} value={stockKey(s)}>
                    {stockKey(s)} · {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Data incasso
              <input name="date" type="date" required />
            </label>
            <label>
              Netto atteso (€)
              <input name="netEUR" required inputMode="decimal" />
            </label>
            <button className="primary" style={{ alignSelf: 'end' }}>
              Salva stima
            </button>
          </form>
          {error && (
            <p className="red" role="alert">
              {error}
            </p>
          )}
        </details>
      )}
    </section>
  )
}

function JournalResults({
  book,
  journal,
}: {
  book: Book
  journal: NonNullable<ReturnType<typeof accountingJournal>>
}) {
  const [sector, groupBySector] = useState(false)
  const [grouped, groupPhotos] = useState(false)
  const { lots, photos, photoGroups, trades, totals } = journal
  const sales = trades.filter((t) => t.type === 'Vendita')
  const groups = realizedGroups(book.stocks, sales, sector)
  return (
    <>
      {photos ? (
        <>
          <div className="ac-grid">
            <Amount label="P/L realizzato · foto" n={photos.net} colored />
            <Amount label="Lotti chiusi" n={lots.length} format={String} />
            <Amount label="In utile" n={photos.gains} format={String} />
            <Amount label="In perdita" n={photos.losses} format={String} />
          </div>
          <p>
            Diario → Vendite · Investing.com. Risultati riportati nelle foto, non ricalcolati dai prezzi. Non
            documentano incassi, commissioni o imposte. In contabilità restano separati dalle vendite manuali.
          </p>
          <details>
            <summary>
              Dettaglio dei lotti chiusi · {dateLabel(lots.at(-1)!.closed)} → {dateLabel(lots[0].closed)}
            </summary>
            <select
              aria-label="Raggruppa lotti in foto"
              value={grouped ? 'stock' : 'lot'}
              onChange={(e) => groupPhotos(e.target.value === 'stock')}
            >
              <option value="lot">Per lotto</option>
              <option value="stock">Per titolo</option>
            </select>
            <div className="ac-scroll" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Titolo</th>
                    {grouped ? (
                      <th>Lotti</th>
                    ) : (
                      <>
                        <th>Apertura</th>
                        <th>Chiusura</th>
                        <th>Pezzi</th>
                      </>
                    )}
                    <th>Realizzato in foto</th>
                  </tr>
                </thead>
                <tbody>
                  {grouped
                    ? photoGroups.map(({ key, listing, count, net }) => (
                        <tr key={key}>
                          <td>
                            {listing.symbol} · {listing.currency}
                            <small>{listing.name}</small>
                          </td>
                          <td>{count}</td>
                          <td className={tone(net)}>{eur(net)}</td>
                        </tr>
                      ))
                    : lots.map((lot, i) => (
                        <tr key={i}>
                          <td>
                            {lot.symbol} · {lot.currency}
                            <small>{lot.name}</small>
                          </td>
                          <td>{dateLabel(lot.opened)}</td>
                          <td>{dateLabel(lot.closed)}</td>
                          <td>{lot.qty}</td>
                          <td className={tone(lot.realized)}>{eur(lot.realized)}</td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        book.activity && <p>Nessun lotto chiuso in foto nel periodo.</p>
      )}
      {totals ? (
        <>
          <h3>Diario → Manuale · {trades.length} eseguiti</h3>
          <div className="ac-grid">
            <Amount label="P/L vendite" n={totals.sales} colored />
            <Amount label="Dividendi netti di costi" n={totals.dividends} />
            <Amount label="Commissioni" n={totals.fees} />
            <Amount label="Δ cassa · eseguiti" n={totals.cash} colored />
          </div>
          <p>
            Il flusso degli eseguiti comprende anche il capitale restituito dalle vendite. Non è il saldo di
            cassa né un versamento esterno.
          </p>
        </>
      ) : (
        <p>
          Nessun eseguito manuale nel periodo. Usa «Registra operazione» nel Diario solo per operazioni
          successive non già incluse nelle posizioni.
        </p>
      )}
      {totals && (
        <details>
          <summary>Dettaglio eseguiti e attribuzione</summary>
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
                {['Strategici', 'Tattici', 'Non classificati', 'Totale'].map((name, i) => {
                  const subset = trades.filter(
                    (t) => i === 3 || (i === 2 ? typeof t.tactical !== 'boolean' : t.tactical === (i === 1)),
                  )
                  const row = ledgerTotals(subset)
                  if (!row) return null
                  return (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{subset.length}</td>
                      {[row.sales, row.dividends, row.fees, row.cash].map((n, j) => (
                        <td key={j}>{eur(n)}</td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p>
            Classificazione dell’operazione, non del lotto. Cambio all’esecuzione; costi già nel carico o
            nell’incasso. Dati gestionali, non fiscali.
          </p>
          {groups.length > 0 && (
            <>
              <div className="ac-between">
                <h3>Vendite · P/L netto di costi</h3>
                <select
                  aria-label="Raggruppa vendite"
                  value={sector ? 'sector' : 'stock'}
                  onChange={(e) => groupBySector(e.target.value === 'sector')}
                >
                  <option value="stock">Per titolo</option>
                  <option value="sector">Per settore</option>
                </select>
              </div>
              <div className="ac-scroll" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>{sector ? 'Settore' : 'Titolo'}</th>
                      <th>Strategico</th>
                      <th>Tattico</th>
                      <th>Non classificato</th>
                      <th>Netto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => (
                      <tr key={g.key}>
                        <td>
                          {!sector && (
                            <>
                              {g.symbol} · {g.currency}
                              <small>{g.name}</small>
                            </>
                          )}
                          {g.sector ?? 'Settore non verificato'}
                        </td>
                        {[g.strategic, g.tactical, g.other, g.net].map((n, i) => (
                          <td key={i} className={tone(n)}>
                            {eur(n)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Solo vendite del diario, prima delle imposte. Settore attuale per corrispondenza di listino,
                simbolo, nome e valuta. Settore non verificato se il titolo è chiuso o l’apertura nota non
                precede la vendita.
              </p>
            </>
          )}
        </details>
      )}
    </>
  )
}

function RegionalBenchmarks({ result }: { result: ReturnType<typeof performanceOf> }) {
  const spread = (n: number) => signed(n) + ' pp'
  return (
    <>
      <h3>Europa e USA · total return in euro</h3>
      <div className="ac-grid">
        <Amount label="STOXX Europe 600 GR" n={result?.europe} format={pct} />
        <Amount label="TWR − Europa" n={result?.europeExcess} format={spread} colored />
        <Amount label="S&P 500 TR in EUR" n={result?.usEuro} format={pct} />
        <Amount label="TWR − USA" n={result?.usExcess} format={spread} colored />
      </div>
      <p>
        Livelli inseriti manualmente alle due chiusure del periodo. Nessuna interpolazione. Per gli USA
        dividiamo ogni livello in USD per il cambio EUR/USD della stessa data.
      </p>
      {result && (
        <div className="ac-scroll" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Chiusura</th>
                <th>Europa EUR</th>
                <th>USA USD</th>
                <th>EUR/USD</th>
                <th>USA in EUR</th>
              </tr>
            </thead>
            <tbody>
              {[result.first, result.last].map((r) => (
                <tr key={r.date}>
                  <td>{dateLabel(r.date)}</td>
                  <td>{r.europeTR ?? '—'}</td>
                  <td>{r.usTR ?? '—'}</td>
                  <td>{r.cashFx ?? '—'}</td>
                  <td>{r.usTR == null ? '—' : indexLevel(usLevelEUR(r)!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result?.usDollar != null && result.usEuro != null && (
        <p>
          Verifica USA · {pct(result.usDollar)} in USD → {pct(result.usEuro)} in EUR. Calcolo: (
          {result.last.usTR} ÷ {result.last.cashFx}) ÷ ({result.first.usTR} ÷ {result.first.cashFx}) − 1.
        </p>
      )}
    </>
  )
}

export function AccountingDesk({ book, onChange }: Props) {
  const [selected, select] = useState('')
  if (book.demo)
    return (
      <section className="ac-box">
        <h2>Contabilità · demo esclusa</h2>
        <p>
          Apri Dati → Importa e carica il tuo portafoglio. I dati simulati non sono utilizzati per i controlli
          contabili.
        </p>
        <p id="sella-import">
          Riconciliazione · confronta le posizioni o gli eseguiti reali con un estratto CSV.
        </p>
        <p id="account-closing">Chiusure · servono titoli, liquidità e flussi esterni confermati.</p>
        <p id="account-dividends">Dividendi · registra gli incassi nel Diario, separati dalle previsioni.</p>
      </section>
    )
  const analysis = analyze(book)
  const data = book.accounting ?? { closings: [] }
  if (!validAccounting(data)) return <p role="alert">Chiusure non valide. Verifica l’archivio.</p>
  const dates = [...data.closings, ...book.trades, ...book.snapshots]
    .map((p) => p.date)
    .concat(book.activity?.closed.map((r) => r.closed) ?? [])
  const period = dates.some((date) => date.startsWith(selected)) ? selected : ''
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
  const end = data.closings.findLast((p) => p.date.startsWith(period))
  const journal = accountingJournal(book, period)!
  const delta = result?.benchmark != null && result.twr != null ? result.twr - result.benchmark : null
  return (
    <div className="ac-desk">
      <section className="ac-box ac-hero">
        <div className="ac-between">
          <h2>Risultati del Diario</h2>
          <select aria-label="Periodo contabile" value={period} onChange={(e) => select(e.target.value)}>
            <option value="">Dall’inizio</option>
            <optgroup label="Anni">{options(4)}</optgroup>
            <optgroup label="Mesi">{options(7)}</optgroup>
          </select>
        </div>
        <JournalResults book={book} journal={journal} />
      </section>
      <Reconciliation book={book} period={period} />
      <section className="ac-box">
        <h2>Rendimento · chiusure confermate</h2>
        {result ? (
          <p>
            {dateLabel(result.first.date)} → {dateLabel(result.last.date)}
            {period && result.last.date < bounds.to ? ' · Periodo parziale' : ''}. Il Diario resta visibile
            per tutto il periodo selezionato, anche fuori da queste date.
          </p>
        ) : (
          <p className="amber">
            {period
              ? `Servono la chiusura del ${dateLabel(bounds.from)} e quella di fine periodo.`
              : 'Registra almeno due chiusure con liquidità e flussi.'}{' '}
            Per TWR e XIRR conferma anche ogni versamento e prelievo. Foto ed eseguiti non bastano per
            ricostruire la cassa.
          </p>
        )}
        {end && (
          <>
            <div className="ac-grid">
              <Amount label={'NAV · ' + dateLabel(end.date)} n={nav(end)} />
              <Amount label="Cassa totale" n={liquidity(end)} />
              {result && (
                <>
                  <Amount label="TWR" n={result.twr} format={pct} colored />
                  <Amount label="XIRR annuo" n={result.xirr} format={pct} />
                  <Amount label="Flussi esterni" n={result.netFlows} />
                  <Amount label="P/L del periodo" n={result.profit} colored />
                  <Amount label="Effetto cambio" n={result.fxImpact} colored />
                  <Amount label="Imposte pagate" n={result.taxes} />
                  <Amount label="Benchmark personale" n={result.benchmark} format={pct} />
                  <Amount label="TWR − personale" n={delta} format={(n) => signed(n) + ' pp'} colored />
                </>
              )}
            </div>
            <p>
              {end.cashUsd == null ? (
                'Saldo storico aggregato: ripartizione per valuta non disponibile.'
              ) : (
                <>
                  Cassa EUR · <b>{eur(end.cash)}</b> &nbsp; Cassa USD · <b>{fmt(end.cashUsd)} $</b>
                  {end.cashUsd !== 0 && (
                    <>
                      {' '}
                      = {eur(usdEquivalent(end))} al cambio EUR/USD {end.cashFx}
                    </>
                  )}
                </>
              )}
            </p>
          </>
        )}
        {result && (
          <>
            <p>
              TWR: crescita concatenata prima dei flussi di fine giornata. XIRR: rendimento annualizzato su
              365 giorni, omesso con più cambi di segno o fuori intervallo. Il P/L è la variazione del NAV al
              netto dei flussi esterni. Le componenti informative non si sommano al risultato.
            </p>
            <RegionalBenchmarks result={result} />
          </>
        )}
      </section>
      <RecordClose data={data} book={book} onChange={onChange} />
      {!!book.stocks.length && (
        <section className="ac-box ac-hero">
          <div className="ac-between">
            <h2>Contributi aperti · archivio</h2>
            <small>
              Titoli · {eur(analysis.nav)} · Prezzi: {dateLabel(book.quoteDate ?? '')}
            </small>
          </div>
          <AccountingRing analysis={analysis} />
          <p>
            <span className="green">● Utile</span> · <span className="red">● Perdita</span> · P/L latente
            delle posizioni attuali, indipendente dal periodo. Prezzi salvati, non intraday. Carico e prezzo
            al cambio del libro, senza effetto storico del dollaro.
          </p>
        </section>
      )}
      <Dividends data={data} book={book} onChange={onChange} />
    </div>
  )
}
