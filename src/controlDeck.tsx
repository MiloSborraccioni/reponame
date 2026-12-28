import { useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Cloud, CloudCheck, Landmark, RadioTower, Library } from 'lucide-react'
import { analyze, fmt, today, type Analysis, type Book } from './book'
import { readiness } from './readiness'
import type { Quotes } from './quotes'
import type { useVault } from './vaultDesk'
import './controlDeck.css'

type Props = {
  book: Book
  stats: Analysis
  feed: Quotes
  go: (page: number, tab?: string) => void
  vault: ReturnType<typeof useVault>
  showVault: () => void
  hidden: boolean
}
const inks = ['#6af1dd', '#80bfff', '#c1a1ff']
const ratio = (n: number) => (n > 99.94 && n < 100 ? '>99,9%' : fmt(n, 1) + '%')

export function ControlDeck({ book, stats, feed, go, vault, showVault, hidden }: Props) {
  const day = today()
  const info = useMemo(() => readiness(book, analyze(book), day), [book, day])
  const [index, select] = useState(0)
  const start = useRef<number | undefined>(undefined)
  const channels = [
    {
      label: 'Prezzi',
      weight: feed.coverage?.weight ?? 0,
      complete: feed.freshCount,
      text: book.demo
        ? 'Dati illustrativi · nessun flusso attivo'
        : !feed.active
          ? 'Flusso non attivo · valori di archivio'
          : feed.coverage?.fxIssue || 'Prezzo di seduta e cambio entro 15 minuti',
      action: 'Quotazioni',
      run: () => go(7, 'Quotazioni'),
    },
    {
      label: 'Tesi',
      ...info.theses,
      text: 'Idea, criterio di invalidazione e data di revisione',
      action: 'Rivedi le tesi',
      run: () => go(2),
    },
    {
      label: 'Modelli',
      ...info.models,
      text: 'Valutazioni con fonte, data e scenari calcolabili',
      action: 'Valutazioni',
      run: () => go(6),
    },
  ]
  const selected = channels[index]
  return (
    <section className="control-deck" aria-label="Copertura del portafoglio">
      <div
        className="control-rotor"
        onPointerDown={(e) => {
          start.current = e.clientX
        }}
        onPointerCancel={() => {
          start.current = undefined
        }}
        onPointerUp={(e) => {
          const delta = e.clientX - (start.current ?? e.clientX)
          if (Math.abs(delta) > 30) select((index + (delta > 0 ? 2 : 1)) % 3)
          start.current = undefined
        }}
      >
        <svg viewBox="0 0 258 164" aria-hidden="true">
          <defs>
            <radialGradient id="rotorLight" cx=".35" cy=".27">
              <stop stopColor="#e4fffb" />
              <stop offset=".3" stopColor={inks[index]} />
              <stop offset="1" stopColor="#113a58" />
            </radialGradient>
            <linearGradient id="rotorMetal" x2="0" y2="1">
              <stop stopColor="#2c5069" />
              <stop offset="1" stopColor="#132739" />
            </linearGradient>
          </defs>
          <g fill="none" stroke="#538199" opacity=".45">
            <path d="M0 89H258M129 0V164" strokeDasharray="2 6" />
            <ellipse cx="129" cy="88" rx="124" ry="66" strokeDasharray="1 5" />
          </g>
          <g transform="translate(129 92) scale(1 .52)">
            {channels.map(({ label, weight }, i) => {
              const r = 104 - 29 * i,
                ink = inks[i]
              return (
                <g
                  key={label}
                  className="control-track"
                  style={{ transform: `translateY(${index === i ? -24 : -6}px)` }}
                  onClick={() => select(i)}
                >
                  <circle r={r} cy="13" fill="none" stroke="#071523" strokeWidth="21" />
                  <circle r={r} cy="7" fill="none" stroke="url(#rotorMetal)" strokeWidth="20" />
                  <circle r={r} fill="none" stroke={index === i ? '#315569' : '#213a4e'} strokeWidth="19" />
                  <circle
                    r={r}
                    fill="none"
                    stroke={ink}
                    strokeWidth="16"
                    pathLength="100"
                    strokeDasharray={`${weight} 100`}
                    transform="rotate(-90)"
                    opacity={index === i ? 1 : 0.65}
                  />
                  <circle r={r + 10} fill="none" stroke={ink} opacity=".45" />
                  {index === i && (
                    <g className="control-scan">
                      <circle
                        r={r}
                        stroke={ink}
                        fill="none"
                        pathLength="100"
                        strokeDasharray="3 97"
                        strokeWidth="2"
                      />
                      <circle cx={r} r="5" fill="#fff" />
                    </g>
                  )}
                </g>
              )
            })}
          </g>
          <path d="M129 32V97" stroke={inks[index]} strokeDasharray="2 3" />
          <circle cx="129" cy="71" r="16" fill="url(#rotorLight)" />
        </svg>
      </div>
      <div className="control-focus">
        <div className="control-choices" role="group" aria-label="Indicatore di copertura">
          {channels.map(({ label }, i) => (
            <button
              key={label}
              style={{ color: i === index ? inks[i] : undefined }}
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              {label}
            </button>
          ))}
        </div>
        <div aria-live="polite" className="control-data">
          <strong>{hidden ? '•••' : ratio(selected.weight)}</strong>
          <span>
            del valore di archivio
            <br />
            {selected.complete} di {stats.rows.length} titoli
          </span>
        </div>
        <small>{selected.text}</small>
        <button className="text-button" onClick={selected.run}>
          {selected.action}
          <ArrowUpRight size={14} />
        </button>
      </div>
      <div className="control-links">
        <button onClick={() => go(9)}>
          <RadioTower />
          Briefing
          <ArrowUpRight />
        </button>
        <button onClick={() => go(10)}>
          <Landmark />
          Rendimenti
          <ArrowUpRight />
        </button>
        <button onClick={() => go(11)}>
          <Library />
          Fonti primarie
          <ArrowUpRight />
        </button>
        {vault.available && (
          <button onClick={showVault} title={vault.message}>
            {vault.active ? <CloudCheck /> : <Cloud />}
            {vault.attention ? 'Controlla copie' : vault.active ? 'Versioni' : 'Sincronizza'}
            <ArrowUpRight />
          </button>
        )}
      </div>
    </section>
  )
}
