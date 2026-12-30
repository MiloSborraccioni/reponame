import { ChevronDown } from 'lucide-react'
import type { Activity, ClosedLot, OpenLot } from './activity'
import { dateLabel, pct, signed, tone } from './book'
import './lotHistory.css'

const unit = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 6 })

export function LotCard({ lot }: { lot: OpenLot | ClosedLot }) {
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
