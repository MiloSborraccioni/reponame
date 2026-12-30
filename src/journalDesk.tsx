import { useMemo, useState } from 'react'
import { ArrowDownUp, ChevronDown, Download, Plus } from 'lucide-react'
import { dateLabel, eur, fmt, pct, signed, tone, total, type Book, type Position } from './book'
import { saveFile } from './forms'
import {
  allEntries,
  exportJournal,
  journalEntries,
  journalMonths,
  journalTotals,
  selectEntries,
  type JournalEntry,
  type JournalFilters,
} from './journal'
import { Replay } from './journalReplay'
import { LotCard } from './lotHistory'
import { Instrument } from './panels'

type Props = {
  book: Book
  rows: Position[]
  open: (row: Position) => void
  trade: () => void
  pending: boolean
}

const money = (value: number | null) => (value == null ? 'n.d.' : `${signed(value)} €`)
const unit = (value: number) => value.toLocaleString('it-IT', { maximumFractionDigits: 8 })

function Holdings({ book, rows, open }: Pick<Props, 'book' | 'rows' | 'open'>) {
  const [query, search] = useState('')
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const positions = rows.filter((s) => matches(`${s.id} ${s.name}`))
  const originals = book.demo
    ? []
    : (book.activity?.open.filter((l) => matches(`${l.symbol} ${l.name} ${l.ticker}`)) ?? [])
  const pl = total(positions.map((s) => s.pl))
  return (
    <section className="panel pad lot-history">
      <div className="panel-title">
        <h2>Posizioni in portafoglio · {positions.length}</h2>
        <button
          className="text-button"
          disabled={!positions.length}
          onClick={() => saveFile('aperte.json', JSON.stringify(positions, null, 2))}
        >
          <Download size={16} /> Esporta
        </button>
      </div>
      <input
        type="search"
        aria-label="Cerca posizioni"
        placeholder="Nome o ticker"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {positions.length ? (
        <>
          <div className="lot-total">
            <small>Valore dei titoli selezionati</small>
            <strong>{eur(total(positions.map((s) => s.value)))}</strong>
            <span className={tone(pl)}>{money(pl)} dal carico · non realizzato</span>
          </div>
          <small>Stessi prezzi del Portafoglio. I valori locali non sono quotazioni in tempo reale.</small>
          <div>
            {positions.map((s) => (
              <button key={s.id} className="diary-holding" onClick={() => open(s)}>
                <Instrument s={s} book={book} />
                <span>
                  {unit(s.quantity)} × {unit(s.price)} {s.currency}
                  <small>
                    Carico medio {unit(s.cost)} {s.currency}
                  </small>
                </span>
                <span>
                  <b>{eur(s.value)}</b>
                  <small className={tone(s.pl)}>
                    {money(s.pl)} · {pct(s.ret)}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p>Nessuna posizione aperta per questa selezione.</p>
      )}
      {!!originals.length && (
        <details className="diary-archive">
          <summary>Aperte nelle foto · {originals.length}</summary>
          <small>Investing.com · copia originale, anche per titoli poi ceduti.</small>
          <button
            className="text-button"
            onClick={() => saveFile('lotti-originali.json', JSON.stringify(originals, null, 2))}
          >
            <Download size={16} /> Esporta originali
          </button>
          {originals.map((lot) => (
            <LotCard lot={lot} key={lot.symbol} />
          ))}
        </details>
      )}
    </section>
  )
}

function Movement({ entry: e, manual }: { entry: JournalEntry; manual: boolean }) {
  const t = e.execution
  const sale = e.type === 'Vendita'
  const amount = sale ? e.realized : e.cash
  return (
    <details className="diary-move">
      <summary>
        <span>
          <small>
            {dateLabel(e.date)} · {e.lot ? 'Investing.com' : t ? 'Manuale' : 'Portafoglio'}
          </small>
          <b>
            {e.lot && !sale ? 'Apertura' : e.type} · {e.name}
          </b>
          <small>
            {e.symbol}
            {e.qty != null && e.price != null && ` · ${unit(e.qty)} × ${unit(e.price)} ${e.currency}`}
            {t?.tactical ? ' · Tattica' : ''}
          </small>
        </span>
        <span>
          {amount != null && <b className={tone(amount)}>{money(amount)}</b>}
          <small>
            {sale
              ? e.overlap && !manual
                ? 'P/L escluso'
                : 'P/L vendita'
              : t
                ? 'Flusso netto'
                : e.lot
                  ? 'Lotto in foto'
                  : 'Solo data'}
          </small>
        </span>
        <ChevronDown size={16} />
      </summary>
      {e.lot ? (
        <LotCard lot={e.lot} />
      ) : t ? (
        <>
          <p>
            Flusso netto {money(t.cash)} · Costi {unit(t.fee)} {t.currency}
            {t.currency === 'USD' && ` · EUR/USD ${unit(t.fx)}`}
          </p>
          {t.note && <p>{t.note}</p>}
          {e.overlap && (
            <p className="amber">Possibile sovrapposizione con un lotto in foto dello stesso giorno.</p>
          )}
        </>
      ) : (
        <p>Data di apertura registrata senza eseguito. Quantità e prezzo di acquisto non documentati.</p>
      )}
    </details>
  )
}

export function Journal({ book, trade, rows, open, pending }: Props) {
  const entries = useMemo(() => journalEntries(book), [book])
  const [holdings, showHoldings] = useState(false)
  const [filters, filter] = useState(allEntries)
  const [month, setMonth] = useState('')
  const [oldest, reverse] = useState(false)
  const [metric, measure] = useState<'result' | 'cash' | 'sales'>('result')
  function update(patch: Partial<JournalFilters>) {
    filter({ ...filters, ...patch })
    setMonth('')
  }
  const manual = filters.source === 'manual'
  const scope = useMemo(() => selectEntries(entries, filters), [entries, filters])
  const selected = useMemo(
    () => (month ? scope.filter((e) => e.date.startsWith(month)) : scope),
    [scope, month],
  )
  const months = journalMonths(scope, manual)
  const peak = Math.max(1, ...months.map((m) => Math.abs(m[metric] ?? 0)))
  const summary = journalTotals(selected, manual)
  const sales = summary.gains + summary.losses + summary.even
  const photos = selected.filter((e) => e.lot).length
  const label = manual ? 'Manuale' : filters.source === 'photo' ? 'Investing.com' : 'Tutte le fonti'
  const showHistory = (kind = '') => {
    filter({ ...allEntries, kind })
    setMonth('')
    showHoldings(false)
    measure('result')
  }
  const reset = () => showHistory()
  const filtered =
    !!month ||
    Object.keys(allEntries).some(
      (key) => filters[key as keyof JournalFilters] !== allEntries[key as keyof JournalFilters],
    )
  const range = selected.length ? `${dateLabel(selected.at(-1)!.date)} → ${dateLabel(selected[0].date)}` : ''
  return (
    <div className="diary">
      {pending && (
        <p className="amber" role="status">
          Storico delle foto non ancora completo. I totali sono parziali.
        </p>
      )}
      <div className="lot-tabs" role="group" aria-label="Sezione del diario">
        <button aria-pressed={!holdings && filters.kind !== 'Vendita'} onClick={reset}>
          Cronologia
        </button>
        <button aria-pressed={!holdings && filters.kind === 'Vendita'} onClick={() => showHistory('Vendita')}>
          Vendite
        </button>
        <button aria-pressed={holdings} onClick={() => showHoldings(true)}>
          Aperte · {rows.length}
        </button>
      </div>
      {holdings ? (
        <Holdings rows={rows} book={book} open={open} />
      ) : (
        <>
          <section className="panel pad lot-history">
            <div className="panel-title">
              <h2>
                {selected.length} voci · {label}
              </h2>
              <button className="text-button" onClick={trade}>
                <Plus size={16} /> Registra operazione
              </button>
            </div>
            <div className="diary-search">
              <input
                type="search"
                aria-label="Cerca nello storico"
                placeholder="Titolo, ticker o nota"
                value={filters.query}
                onChange={(e) => update({ query: e.target.value })}
              />
              <select
                aria-label="Fonte del diario"
                value={filters.source}
                onChange={(e) =>
                  update({ source: e.target.value as JournalFilters['source'], tactical: false })
                }
              >
                <option value="all">Tutte le fonti</option>
                <option value="photo">Investing.com</option>
                <option value="manual">Manuale</option>
              </select>
              <select
                aria-label="Anno del diario"
                value={filters.year}
                onChange={(e) => update({ year: e.target.value })}
              >
                <option value="">Tutti gli anni</option>
                {[...new Set(entries.map((e) => e.date.slice(0, 4)))].map((year) => (
                  <option key={year}>{year}</option>
                ))}
              </select>
              <select aria-label="Mese" value={month} onChange={(e) => setMonth(e.target.value)}>
                <option value="">Tutti i mesi</option>
                {months.map((m) => (
                  <option key={m.month} value={m.month}>
                    {dateLabel(m.month)}
                  </option>
                ))}
              </select>
            </div>
            <div className="diary-options">
              <select
                aria-label="Titolo del diario"
                value={filters.symbol}
                onChange={(e) => update({ symbol: e.target.value })}
              >
                <option value="">Tutti i titoli</option>
                {[...new Set(entries.map((e) => e.symbol))].sort().map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
              <select
                aria-label="Tipo di eseguito"
                value={filters.kind}
                onChange={(e) => update({ kind: e.target.value })}
              >
                <option value="">Tutti i tipi</option>
                <option value="Acquisto">Acquisti e lotti</option>
                <option>Vendita</option>
                <option>Dividendo</option>
                {entries.some((e) => e.type === 'Apertura') && <option value="Apertura">Solo data</option>}
              </select>
              <label className="check">
                <input
                  type="checkbox"
                  checked={filters.tactical}
                  onChange={(e) =>
                    update({ tactical: e.target.checked, source: e.target.checked ? 'manual' : 'all' })
                  }
                />
                Solo tattiche
              </label>
              {filtered && (
                <button className="text-button" onClick={reset}>
                  Azzera filtri
                </button>
              )}
            </div>
            {!!selected.length && (
              <>
                <div className="diary-summary">
                  <div aria-live="polite" className="lot-total">
                    <small>P/L vendite · {range}</small>
                    <strong className={tone(summary.sales ?? 0)}>{money(summary.sales)}</strong>
                    <span>
                      {sales} vendite · {summary.gains} in utile · {summary.losses} in perdita
                      {summary.even ? ` · ${summary.even} in pari` : ''}
                    </span>
                  </div>
                  <div className="diary-stats">
                    <span>
                      <small>Aperture e acquisti</small>
                      <b>{selected.filter((e) => e.type === 'Acquisto' || e.type === 'Apertura').length}</b>
                    </span>
                    <span>
                      <small>Giorni con movimenti</small>
                      <b>{new Set(selected.map((e) => e.date)).size}</b>
                    </span>
                    <span>
                      <small>Titoli</small>
                      <b>{new Set(selected.map((e) => e.symbol)).size}</b>
                    </span>
                    {!!summary.known && (
                      <>
                        <span>
                          <small>Dividendi netti</small>
                          <b>{money(summary.dividends)}</b>
                        </span>
                        <span>
                          <small>Con dividendi</small>
                          <b>{money(summary.result)}</b>
                        </span>
                        <span>
                          <small>Flusso noto</small>
                          <b>{money(summary.cash)}</b>
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <small>
                  {photos} voci da foto · {summary.known} eseguiti manuali. Solo gli eseguiti documentano i
                  flussi di cassa, incluso il capitale restituito. P/L delle foto riportato da Investing.com.
                  Importi prima delle imposte.
                </small>
                {!!summary.excluded && (
                  <p className="amber" role="status">
                    Possibili doppioni: {summary.excluded} vendite manuali coincidono per data, listino e
                    valuta con vendite in foto. Il P/L aggregato include solo la fonte fotografica per queste
                    vendite. Seleziona Manuale per confrontarle.
                  </p>
                )}
              </>
            )}
            {!selected.length && (
              <p>
                {entries.length
                  ? 'Nessuna voce per questi filtri.'
                  : 'Nessun movimento datato disponibile in questo archivio.'}
              </p>
            )}
          </section>
          <Replay
            key={JSON.stringify([filters, month])}
            entries={selected}
            manual={manual}
            example={book.demo && !entries.length && !filtered}
            lots={photos > 0 && photos === selected.length && photos === entries.filter((e) => e.lot).length}
            label={`${label} · ${selected.length} voci`}
          />
          {!!months.length && (
            <section className="panel pad lot-history">
              <div className="panel-title">
                <h2>Andamento mensile</h2>
                <select
                  aria-label="Indicatore mensile"
                  value={metric}
                  onChange={(e) => measure(e.target.value as typeof metric)}
                >
                  <option value="result">P/L vendite + dividendi</option>
                  <option value="sales">P/L vendite</option>
                  <option value="cash">Flusso noto</option>
                </select>
              </div>
              <div className="lot-months" role="group" aria-label="Filtra per mese">
                {months.map((m) => {
                  const value = m[metric]
                  return (
                    <button
                      key={m.month}
                      aria-pressed={month === m.month}
                      onClick={() => setMonth(month === m.month ? '' : m.month)}
                    >
                      <span>
                        {dateLabel(m.month)}
                        <small>{m.count} voci</small>
                      </span>
                      <span aria-hidden className="lot-bar">
                        <i
                          className={tone(value ?? 0)}
                          style={{ width: `${(100 * Math.abs(value ?? 0)) / peak}%` }}
                        />
                      </span>
                      <b className={tone(value ?? 0)}>{money(value)}</b>
                    </button>
                  )
                })}
              </div>
            </section>
          )}
          {!!selected.length && (
            <section className="panel pad lot-history">
              <div className="panel-title">
                <h2>Movimenti · {selected.length}</h2>
                <button className="text-button" onClick={() => reverse(!oldest)}>
                  <ArrowDownUp size={16} />
                  {oldest ? 'Prima i recenti' : 'Dall’inizio'}
                </button>
                <button
                  className="text-button"
                  onClick={() => saveFile('diario.json', exportJournal(selected, manual))}
                >
                  <Download size={16} /> Esporta selezione
                </button>
              </div>
              <div key={JSON.stringify([filters, month, oldest])}>
                {(oldest ? [...selected].reverse() : selected).map((entry, i) => (
                  <Movement key={i} entry={entry} manual={manual} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
