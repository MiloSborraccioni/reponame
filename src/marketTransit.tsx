import {
  Activity,
  ArrowLeftRight,
  Building2,
  ChartColumnBig,
  Database,
  Globe2,
  Landmark,
  Radar,
  ScanSearch,
} from 'lucide-react'
import './marketTransit.css'

const stops = [
  { name: 'Mondo', icon: Globe2, hint: 'Atlante dei listini' },
  { name: 'Europa', icon: Landmark, hint: 'Listini europei' },
  { name: 'Radar', icon: Radar, hint: 'Storico, bilanci e notizie' },
  { name: 'Rotazioni', icon: ArrowLeftRight, hint: 'Forza relativa dei settori in Europa e negli USA' },
  { name: 'Titoli', icon: Building2, hint: 'Società e strumenti' },
  { name: 'Fonti', icon: Database, hint: 'Piano dati' },
  { name: 'Opportunità', icon: ScanSearch, hint: 'Idee da approfondire' },
  { name: 'Bilanci', icon: ChartColumnBig, hint: 'Conti e indicatori' },
  { name: 'Quotazioni', icon: Activity, hint: 'Prezzi del portafoglio' },
]

type Props = {
  tab: string
  busy: boolean
  choose: (tab: string) => void
  source: string
}

export function MarketTransit({ tab, busy, choose, source }: Props) {
  const current = stops.findIndex(({ name }) => name === tab)
  return (
    <div className="market-transit" role="navigation" aria-label="Sezioni Mercati">
      <div className="mt-route">
        <svg viewBox="0 0 100 88" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 30H25C32 30 31 58 38 58H62C69 58 68 30 75 30H100" />
          <path d="M0 58H25C32 58 31 30 38 30H62C69 30 68 58 75 58H100" />
        </svg>
        <i
          className="mt-signal"
          aria-hidden="true"
          data-lower={current % 2 === 1}
          style={{ '--stop': current } as React.CSSProperties}
        />
        {stops.map(({ name, icon: Icon, hint }, i) => (
          <button
            key={name}
            title={hint}
            aria-current={name === tab ? 'page' : undefined}
            disabled={busy}
            style={{ '--index': i } as React.CSSProperties}
            onKeyDown={(e) => {
              const next: Record<string, number> = {
                ArrowLeft: i - 1,
                ArrowRight: i + 1,
                Home: 0,
                End: stops.length - 1,
              }
              if (next[e.key] == null) return
              e.preventDefault()
              const buttons = e.currentTarget.parentElement!.querySelectorAll('button')
              buttons[(next[e.key] + stops.length) % stops.length].focus()
            }}
            onClick={() => choose(name)}
          >
            <span>
              <Icon aria-hidden="true" size={15} />
            </span>
            {name}
          </button>
        ))}
      </div>
      <small className="mt-destination" aria-live="polite" aria-atomic="true">
        <b>{tab}</b>
        {source}
      </small>
    </div>
  )
}
