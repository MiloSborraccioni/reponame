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
  type Execution,
} from './book.ts'
import { closedSummary, type ClosedLot } from './activity.ts'
import {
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

function Reconciliation({ book }: { book: Book }) {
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
    <details className="ac-box" id="sella-import">
      <summary>
        <Landmark size={18} /> Banca Sella · Riconcilia CSV
      </summary>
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

const indexLevel = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 6 })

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
        Inserisci 0 per i saldi assenti. Se hai dollari, indica il cambio di chiusura (USD per 1 EUR). Nessun
        separatore delle migliaia.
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
            <input name="date" type="date" max={today()} required onChange={(e) => setDate(e.target.value)} />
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
        {!!book.snapshots.length && (
          <label>
            Riprendi solo il valore titoli da una rilevazione
            <select
              defaultValue=""
              onChange={(e) => {
                const p = book.snapshots[Number(e.target.value)]
                const form = e.target.form!
                setDate(p.date)
                ;(form.elements.namedItem('date') as HTMLInputElement).value = p.date
                ;(form.elements.namedItem('securities') as HTMLInputElement).value = fmt(p.value).replaceAll(
                  '.',
                  '',
                )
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
  const [year, selectYear] = useState(today().slice(0, 4))
  const [error, fail] = useState('')
  const forecasts = data.forecasts ?? []
  const years = new Set([
    today().slice(0, 4),
    year,
    ...forecasts.map((f) => f.date.slice(0, 4)),
    ...book.trades.filter((t) => t.type === 'Dividendo').map((t) => t.date.slice(0, 4)),
  ])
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
      <div className="ac-grid" aria-live="polite">
        <Amount label="Attesi · stime manuali" n={plan.expected} />
        <Amount label="Incassati · diario" n={plan.paid} />
      </div>
      <p>
        Anno solare. Le stime restano separate dagli incassi anche dopo la data prevista: non generano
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

function Realized({ book, trades, lots }: { book: Book; trades: Execution[]; lots: ClosedLot[] }) {
  const [sector, groupBySector] = useState(false)
  const sales = trades.filter((t) => t.type === 'Vendita')
  if (!sales.length && !lots.length) return null
  const groups = realizedGroups(book.stocks, sales, sector)
  const photos = realizedGroups(
    [],
    lots.map((l) => ({ ...l, date: l.closed })),
    false,
  )
  return (
    <>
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
            simbolo, nome e valuta. Settore non verificato se il titolo è chiuso o l’apertura nota non precede
            la vendita.
          </p>
        </>
      )}
      {!!photos.length && (
        <details>
          <summary>
            Storico foto separato · {lots.length} lotti chiusi · {eur(closedSummary(lots).net)} realizzati
          </summary>
          <p>Esclusi dal diario per evitare duplicazioni. Settore e strategia storici non verificati.</p>
          <div className="ac-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Titolo</th>
                  <th>Realizzato in foto</th>
                </tr>
              </thead>
              <tbody>
                {photos.map((g) => (
                  <tr key={g.key}>
                    <td>
                      {g.symbol}
                      <small>{g.name}</small>
                    </td>
                    <td className={tone(g.net)}>{eur(g.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
          <Amount label="Benchmark personale" n={result?.benchmark} format={pct} />
          <Amount label="TWR − personale" n={delta} format={(n) => signed(n) + ' pp'} colored />
          <Amount label={end ? 'NAV · ' + dateLabel(end.date) : 'NAV finale'} n={end ? nav(end) : null} />
          <Amount label="Cassa totale" n={end ? liquidity(end) : null} />
          <Amount label="Flussi esterni" n={result?.netFlows} />
          <Amount label="P/L del periodo" n={result?.profit} colored />
          <Amount label="Effetto cambio" n={result?.fxImpact} colored />
          <Amount label="Imposte pagate" n={result?.taxes} />
          <Amount label="Realizzato · vendite" n={totals?.sales} colored />
          <Amount label="Dividendi netti di costi" n={totals?.dividends} />
        </div>
        {end && (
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
        )}
        <p>
          TWR: crescita concatenata prima dei flussi di fine giornata. XIRR: rendimento annualizzato su 365
          giorni, omesso con più cambi di segno o fuori intervallo. Il P/L è la variazione del NAV al netto
          dei flussi esterni. Le componenti informative non si sommano al risultato.
        </p>
        <RegionalBenchmarks result={result} />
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
              {['Strategici¹', 'Tattici', 'Non classificati', 'Totale'].map((name, i) => {
                const subset = trades.filter(
                  (t) => i === 3 || (i === 2 ? typeof t.tactical !== 'boolean' : t.tactical === (i === 1)),
                )
                if (i === 2 && !subset.length) return null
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
        <Realized book={book} trades={trades} lots={lots ?? []} />
      </section>
      <RecordClose data={data} book={book} onChange={onChange} />
      <Dividends data={data} book={book} onChange={onChange} />
      <Reconciliation book={book} />
    </div>
  )
}
