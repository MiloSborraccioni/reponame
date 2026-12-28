import { useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, FolderOpen, PenLine, ScanEye } from 'lucide-react'
import { dateLabel, fmt, pct, tone, type Book, type Position, type Thesis } from './book'
import { impact, percent } from './brief'
import { PriceOrigin } from './priceOrigin'
import './thesisDeck.css'

function PriceRail({ s, thesis }: { s: Position; thesis?: Thesis }) {
  const floor = Number(thesis?.floor?.replace(',', '.'))
  const target = Number(thesis?.target?.replace(',', '.'))
  const points = [s.price, s.cost, floor, target].filter((v) => Number.isFinite(v) && v > 0)
  const min = Math.min(...points)
  const range = Math.max(...points) - min
  const x = (value: number) => (range ? 3 + (94 * (value - min)) / range : 50)
  return (
    <div className="td-prices">
      <div>
        <span>
          <small>Carico</small>
          {fmt(s.cost, 3)}
        </span>
        <span>
          <small>Prezzo · {s.currency}</small>
          {fmt(s.price)}
        </span>
        <span>
          <small>Dal carico</small>
          <b className={tone(s.ret)}>{pct(s.ret)}</b>
        </span>
      </div>
      <div className="td-rail" aria-hidden="true">
        <i
          style={{
            left: `${Math.min(x(s.cost), x(s.price))}%`,
            width: `${Math.abs(x(s.price) - x(s.cost))}%`,
            background: s.ret < 0 ? 'var(--red)' : 'var(--mint)',
          }}
        />
        <b style={{ left: `${x(s.cost)}%` }} />
        {floor > 0 && <b className="red" style={{ left: `${x(floor)}%` }} />}
        {target > 0 && <b className="green" style={{ left: `${x(target)}%` }} />}
        <strong style={{ left: `${x(s.price)}%` }} />
      </div>
      {(floor > 0 || target > 0) && (
        <div className="td-limits">
          {floor > 0 && (
            <span>
              Soglia <b className="red">{thesis?.floor}</b>
            </span>
          )}
          {target > 0 && (
            <span>
              Obiettivo <b className="green">{thesis?.target}</b>
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function DossierCard({ s, book, alert }: { s: Position; book: Book; alert: string }) {
  const thesis = book.theses[s.id]
  return (
    <article className="td-face">
      <svg className="td-engraving" viewBox="0 0 300 120" aria-hidden="true">
        {Array.from({ length: 26 }, (_, i) => (
          <path
            key={i}
            d={`M0 ${50 + i * 2} C90 ${165 - i * 5} 125 ${-100 + 7 * i} 210 ${35 + i * 2} S290 ${130 - i * 6} 340 5`}
          />
        ))}
      </svg>
      <div className="td-meta">
        <span>
          <FolderOpen size={15} /> {s.exchange}
        </span>
        <b className={alert ? 'amber' : thesis?.state === 'Valida' ? 'green' : ''}>
          {alert || thesis?.state || 'Da definire'}
        </b>
      </div>
      <div className="td-name">
        <strong>{s.symbol}</strong>
        <b>
          {percent(s.weight)} <small>del totale</small>
        </b>
      </div>
      <small className="td-company">
        {s.name} · {s.sector}
      </small>
      <PriceOrigin s={s} book={book} />
      <PriceRail s={s} thesis={thesis} />
      <div className="td-body">
        <div className="td-meta">
          <span>{thesis?.strategy?.trim() || 'Tesi di investimento'}</span>
          {thesis?.review && <small>Revisione · {dateLabel(thesis.review)}</small>}
        </div>
        <p>
          {thesis?.idea?.trim() ||
            `${s.symbol} a −10%: ${impact(s.weight, -10)} sul totale a cambi e altri prezzi invariati. Quale segnale ti farebbe rivedere l’investimento?`}
        </p>
        {(thesis?.watch || thesis?.invalid) && (
          <small>
            <ScanEye size={15} />
            <span>{thesis.watch ? `Monitora · ${thesis.watch}` : `Invalidazione · ${thesis.invalid}`}</span>
          </small>
        )}
      </div>
    </article>
  )
}

export function ThesisDeck({
  book,
  rows,
  open,
  flag,
}: {
  book: Book
  rows: Position[]
  open: (s: Position) => void
  flag: (s: Position, thesis?: Thesis) => string
}) {
  const [selected, select] = useState('')
  const drag = useRef<{ id: number; x: number; y: number; width: number } | null>(null)
  const index = Math.max(
    0,
    rows.findIndex((row) => row.id === selected),
  )
  const s = rows[index]
  if (!s) return null
  const multiple = rows.length > 1
  const adjacent = (direction: number) => rows[(index + direction + rows.length) % rows.length]
  const move = (direction: number) => select(adjacent(direction).id)

  function start(e: PointerEvent<HTMLDivElement>) {
    if (!multiple || !e.isPrimary || e.button !== 0 || (e.target as Element).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, width: e.currentTarget.clientWidth }
  }
  function slide(e: PointerEvent<HTMLDivElement>) {
    const p = drag.current
    if (!p || p.id !== e.pointerId) return
    const dx = e.clientX - p.x
    if (Math.abs(dx) < Math.abs(e.clientY - p.y)) return
    const amount = Math.max(-1, Math.min(1, dx / p.width))
    const el = e.currentTarget
    el.dataset.drag = amount > 0 ? 'right' : 'left'
    el.style.setProperty('--slide', String(amount))
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    const p = drag.current
    if (!p || p.id !== e.pointerId) return
    drag.current = null
    delete e.currentTarget.dataset.drag
    e.currentTarget.style.removeProperty('--slide')
    const dx = e.clientX - p.x
    if (
      e.type === 'pointerup' &&
      Math.abs(dx) > Math.max(Math.min(65, p.width * 0.16), Math.abs(e.clientY - p.y))
    )
      move(dx > 0 ? -1 : 1)
  }

  return (
    <section
      className="thesis-deck"
      aria-label="Sfoglia i dossier"
      onKeyDown={(e) => {
        if (!multiple || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
        e.preventDefault()
        move(e.key === 'ArrowLeft' ? -1 : 1)
      }}
    >
      <div
        className={`td-stage${multiple ? ' td-stack' : ''}`}
        onPointerDown={start}
        onPointerMove={slide}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        {multiple &&
          (rows.length > 2 ? [1, -1] : [1]).map((direction) => {
            const next = adjacent(direction)
            return (
              <div key={direction} className={direction > 0 ? 'td-next' : 'td-prev'}>
                <div className="td-back" aria-hidden="true" />
                <button
                  type="button"
                  className="td-preview"
                  aria-label={`Mostra ${next.name} · ${next.exchange}`}
                  onClick={() => move(direction)}
                >
                  <b>{next.symbol}</b>
                  <small>
                    {next.exchange} · {percent(next.weight)}
                  </small>
                </button>
              </div>
            )
          })}
        <DossierCard key={s.id} s={s} book={book} alert={flag(s, book.theses[s.id])} />
      </div>
      <div className="td-controls">
        {multiple && (
          <>
            <button type="button" onClick={() => move(-1)} aria-label="Dossier precedente">
              <ChevronLeft />
            </button>
            <span role="status" aria-atomic="true">
              <span>{s.id} · </span>
              {index + 1} / {rows.length}
              <small>Scorri</small>
            </span>
            <button type="button" onClick={() => move(1)} aria-label="Dossier successivo">
              <ChevronRight />
            </button>
          </>
        )}
        <button type="button" className="td-edit" onClick={() => open(s)}>
          <PenLine size={15} /> {book.theses[s.id]?.idea?.trim() ? 'Modifica tesi' : 'Scrivi tesi'}
        </button>
      </div>
    </section>
  )
}
