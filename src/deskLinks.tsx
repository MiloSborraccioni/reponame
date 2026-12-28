import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'

type Link = readonly [label: string, target: number | string, tab?: string]
const links: Record<number, readonly Link[]> = {
  1: [
    ['Quotazioni', 7, 'Quotazioni'],
    ['Contabilità', 10],
    ['Valutazioni', 6],
    ['Stress test', 3],
  ],
  2: [
    ['Comitato AI', 8],
    ['Documenti', 11],
    ['Modelli', 6],
    ['Bilanci', 7, 'Bilanci'],
  ],
  3: [
    ['Laboratorio quantitativo', 'risk-lab'],
    ['Shock congiunti', 'risk-joint'],
    ['Macro', 4],
  ],
  4: [
    ['Serie BCE', 'macro-series'],
    ['Eurostat', 'macro-economy'],
    ['Riunioni', 'macro-agenda'],
    ['Comunicati', 'macro-news'],
  ],
  5: [
    ['Riconciliazione', 10],
    ['Portafoglio', 1],
    ['Opportunità', 7, 'Opportunità'],
  ],
  6: [
    ['Tesi', 2],
    ['Bilanci', 7, 'Bilanci'],
    ['Rischio', 3],
    ['Comitato AI', 8],
  ],
  8: [
    ['Comitato esteso', 'committee-stage'],
    ['Scenari', 6],
    ['Documenti', 11],
    ['Tesi', 2],
  ],
  9: [
    ['Radar EODHD', 'intel-monitor'],
    ['Agenda tesi', 2],
    ['Macro', 4],
    ['Rendimenti', 10],
  ],
  10: [
    ['Banca Sella', 'sella-import'],
    ['Chiusure', 'account-closing'],
    ['Dividendi', 'account-dividends'],
    ['Diario', 5],
  ],
  11: [
    ['Bilanci', 7, 'Bilanci'],
    ['Tesi', 2],
    ['Valutazioni', 6],
    ['Comitato AI', 8],
  ],
}

function jump(id: string) {
  const element = document.getElementById(id)
  if (!element) return false
  if (element instanceof HTMLDetailsElement) element.open = true
  element.tabIndex = -1
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'start' })
  return true
}

export function DeskLinks({
  page,
  go,
  web,
  holdings,
}: {
  page: number
  go: (i: number, tab?: string) => void
  web: boolean
  holdings: boolean
}) {
  const [location, setLocation] = useState<string>()
  const actions = links[page]?.filter(
    ([, target]) =>
      (target !== 'macro-economy' || web) &&
      (!['risk-lab', 'risk-joint'].includes(String(target)) || holdings),
  )
  if (!actions?.length) return null
  return (
    <div className="desk-links" role="group" aria-label="Strumenti collegati">
      {actions.map(([name, target, tab]) => (
        <button
          key={name}
          aria-controls={typeof target === 'string' ? target : undefined}
          aria-current={target === location ? 'location' : undefined}
          onClick={() => {
            if (typeof target === 'number') go(target, tab)
            else if (jump(target)) setLocation(target)
          }}
        >
          {name}
          {typeof target === 'number' ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
        </button>
      ))}
    </div>
  )
}
