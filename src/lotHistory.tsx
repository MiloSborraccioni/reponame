import { useState, type ReactNode } from 'react'
import { ChevronDown, Download } from 'lucide-react'
import { closedSummary, type Activity, type ClosedLot, type OpenLot } from './activity'
import { dateLabel, pct, signed, tone } from './book'
import './lotHistory.css'

const unit = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
const monthName = (key: string) =>
  new Date(`${key}-01T12:00Z`).toLocaleDateString('it-IT', {
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Rome',
  })

function LotCard({ lot }: { lot: OpenLot | ClosedLot }) {
  const closed = 'closed' in lot
  const amount = closed ? lot.realized : 'gainEUR' in lot ? lot.gainEUR : lot.dayEUR
  const ratio = 'returnPct' in lot ? lot.returnPct : lot.change
  return (
    <details className="lot-card">
      <summary>
        <span>
          <strong>{lot.name}</strong>
          <small>
            {lot.qty} × {unit(lot.cost)} {lot.currency}
          </small>
          <small>
            {dateLabel(lot.opened)}
            {closed ? ` → ${dateLabel(lot.closed)}` : ' · apertura'}
          </small>
        </span>
        <span className={tone(amount)}>
          <b>{signed(amount)} €</b>
          <span>{pct(ratio)}</span>
          <small>{closed ? 'Realizzato' : 'gainEUR' in lot ? 'Dal carico in foto' : 'Seduta in foto'}</small>
        </span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <dl>
        <div>
          <dt>Investing.com</dt>
          <dd>
            {lot.symbol.split(':')[0]} · {lot.ticker}
          </dd>
        </div>
        <div>
          <dt>Meridian</dt>
          <dd>{lot.symbol}</dd>
        </div>
        <div>
          <dt>Acquisto · {dateLabel(lot.opened)}</dt>
          <dd>
            {lot.qty} × {unit(lot.cost)} {lot.currency}
          </dd>
        </div>
        {closed && (
          <div>
            <dt>Vendita · {dateLabel(lot.closed)}</dt>
            <dd>
              {lot.qty} × {unit(lot.exit)} {lot.currency}
            </dd>
          </div>
        )}
        <div>
          <dt>Quotazione nella foto</dt>
          <dd>
            {unit(lot.price)} {lot.currency}
          </dd>
        </div>
        {closed && (
          <div>
            <dt>Durata</dt>
            <dd>{(Date.parse(lot.closed) - Date.parse(lot.opened)) / 86400000} giorni</dd>
          </div>
        )}
        {!closed && lot.afterHours && (
          <div>
            <dt>Fuori orario nella foto</dt>
            <dd>
              {unit(lot.afterHours.price)} {lot.currency} · {signed(lot.afterHours.delta)} (
              {pct(lot.afterHours.change)})
            </dd>
          </div>
        )}
      </dl>
    </details>
  )
}

export function DossierHistory({ activity, symbol }: { activity: Activity; symbol: string }) {
  const closed = activity.closed.filter((lot) => lot.symbol === symbol)
  const open = activity.open.find((lot) => lot.symbol === symbol)
  if (!closed.length && !open) return null
  return (
    <section className="lot-history">
      <h3>Storico · Investing.com</h3>
      {open && <LotCard lot={open} />}
      {closed.map((lot, i) => (
        <LotCard lot={lot} key={i} />
      ))}
    </section>
  )
}

export function HistoryJournal({
  activity,
  replay,
  children,
  download,
  manual,
}: {
  activity: Activity
  replay: ReactNode
  children: ReactNode
  download: (data: string) => void
  manual: boolean
}) {
  const [tab, select] = useState<'closed' | 'open' | 'manual'>(manual ? 'manual' : 'closed')
  const [month, filter] = useState('')
  const [query, search] = useState('')
  const isClosed = tab === 'closed'
  const matches = (row: ClosedLot | OpenLot) =>
    [row.name, row.symbol, row.ticker].join(' ').toLowerCase().includes(query.toLowerCase().trim())
  const all = activity.closed.filter(matches)
  const months = [...new Set(all.map((row) => row.closed.slice(0, 7)))].sort().map((key) => ({
    key,
    ...closedSummary(all.filter((row) => row.closed.startsWith(key))),
  }))
  const max = Math.max(1, ...months.map((m) => Math.abs(m.net)))
  const closed = all
    .filter((row) => row.closed.startsWith(month))
    .sort((a, b) => b.closed.localeCompare(a.closed))
  const rows = isClosed
    ? closed
    : activity.open.filter(matches).sort((a, b) => b.opened.localeCompare(a.opened))
  const { net, gains, losses } = closedSummary(closed)
  return (
    <>
      <div className="lot-tabs" role="group" aria-label="Sezione del diario">
        {(['closed', 'open', 'manual'] as const).map((key) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => {
              select(key)
              filter('')
              search('')
            }}
          >
            {key === 'closed'
              ? `Chiuse · ${activity.closed.length}`
              : key === 'open'
                ? `Aperte · ${activity.open.length}`
                : 'Manuale'}
          </button>
        ))}
      </div>
      {tab !== 'manual' && replay}
      {tab === 'manual' ? (
        children
      ) : (
        <section className="panel pad lot-history">
          <div className="panel-title">
            <h2>{isClosed ? 'Posizioni chiuse' : 'Posizioni aperte nelle foto'}</h2>
            <small>Investing.com</small>
          </div>
          {isClosed && (
            <>
              <div aria-live="polite" className="lot-total">
                <small>P/L realizzato · {month ? monthName(month) : 'tutti i mesi'}</small>
                <strong className={tone(net)}>{signed(net)} €</strong>
                <span>
                  {gains} in utile · {losses} in perdita
                  {closed.length > gains + losses ? ` · ${closed.length - gains - losses} in pari` : ''}
                </span>
              </div>
              <div className="lot-months" role="group" aria-label="Filtra per mese di vendita">
                {months.map((m) => (
                  <button
                    key={m.key}
                    aria-pressed={month === m.key}
                    onClick={() => filter(month === m.key ? '' : m.key)}
                  >
                    <span>{monthName(m.key)}</span>
                    <span aria-hidden className="lot-bar">
                      <i className={tone(m.net)} style={{ width: `${(Math.abs(m.net) / max) * 100}%` }} />
                    </span>
                    <b className={tone(m.net)}>{signed(m.net)} €</b>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="lot-search">
            <input
              type="search"
              aria-label="Cerca nello storico"
              placeholder="Nome o ticker"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                filter('')
              }}
            />
            <button
              className="text-button"
              disabled={!rows.length}
              onClick={() => download(JSON.stringify(rows, null, 2))}
            >
              <Download size={16} /> Esporta
            </button>
          </div>
          <small>
            {isClosed
              ? 'Risultati riportati da Investing.com, non ricalcolati dai prezzi arrotondati. Il registro manuale è separato.'
              : 'Valori originali, non aggiornati. Ogni lotto indica se la variazione è di seduta o dal carico. Per i valori attuali apri Portafoglio.'}
          </small>
          <div>
            {rows.map((lot, i) => (
              <LotCard key={`${tab}-${lot.symbol}-${lot.opened}-${i}`} lot={lot} />
            ))}
            {!rows.length && <p>Nessun lotto per questa ricerca.</p>}
          </div>
        </section>
      )}
    </>
  )
}
