import { useState } from 'react'
import { CalendarDays, RefreshCw } from 'lucide-react'
import type { calendar, CalendarCountry } from '../server/calendar'
import { AnalystNote, type Note } from './analystNote'
import { dateLabel } from './book'
import './calendar.css'

type Snapshot = Awaited<ReturnType<typeof calendar>>
type Release = Snapshot['events'][number]
const areas: Record<CalendarCountry, string> = {
  EA: 'Zona euro',
  IT: 'Italia',
  EU: 'Unione europea',
  US: 'Stati Uniti',
  DE: 'Germania',
  FR: 'Francia',
  ES: 'Spagna',
  GB: 'Regno Unito',
  CH: 'Svizzera',
  JP: 'Giappone',
  CN: 'Cina',
}
const time = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', timeStyle: 'short' })
const stamp = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  dateStyle: 'medium',
  timeStyle: 'short',
})
const delta = new Intl.NumberFormat('it-IT', { signDisplay: 'exceptZero', maximumFractionDigits: 8 })
const value = (v: string | null) => v?.replace(/^([+-]?\d+)\.(\d+[%KMBT]?)$/, '$1,$2') ?? '—'

export function calendarNote({ country, events, retrieved }: Snapshot): Note | null {
  if (!events.length) return null
  const published = events.filter((e) => e.time <= retrieved && e.actual !== null)
  const last = published.findLast((e) => e.surprise)
  const upcoming = events.filter((e) => e.time > retrieved && e.actual === null)
  const next = upcoming.find((e) => e.importance === 3) ?? upcoming[0]
  const risks: string[] = []
  let title = published.length
    ? `Dati effettivi: ${published.length}. Nessuno è confrontabile con il consenso.`
    : 'Nessun valore effettivo disponibile alla rilevazione.'
  if (last?.surprise) {
    const { value: gap, unit } = last.surprise
    const diff = `${delta.format(gap)} ${unit}`.trim()
    const relation =
      gap === 0 ? 'in linea con il consenso' : `${gap > 0 ? 'sopra' : 'sotto'} il consenso (${diff})`
    title = `${last.name} (${dateLabel(last.day)}): ${value(last.actual)}, ${relation}.`
    if (last.original && last.previous && last.original !== last.previous)
      risks.push(`Dato precedente rivisto da ${value(last.original)} a ${value(last.previous)}.`)
  }
  const excluded = published.filter((e) => !e.surprise).length
  if (excluded) risks.push(`Senza consenso o scala confrontabile: ${excluded} su ${published.length}.`)
  const pending = events.findLast((e) => e.time <= retrieved && e.actual === null)
  let watch = pending
    ? `${pending.name}: nessun dato effettivo all’ora della rilevazione.`
    : 'Nessun altro evento in attesa nel periodo mostrato.'
  if (next) {
    const when = `${stamp.format(next.time)} Roma${next.estimated === false ? '' : ' (orario indicativo)'}`
    const forecast = next.consensus ? `Consenso: ${value(next.consensus)}.` : 'Consenso non disponibile.'
    watch = `${next.name}${next.importance === 3 ? ' (importanza alta)' : ''} · ${when}. ${forecast}`
  }
  return {
    context: `Calendario · ${areas[country]}`,
    title,
    positives: [],
    risks,
    watch,
  }
}

function EventRow({ item }: { item: Release }) {
  const { importance, estimated, surprise } = item
  return (
    <article className="cal-event">
      <div>
        <time dateTime={new Date(item.time).toISOString()}>{time.format(item.time)}</time>
        {estimated !== false && <small className="amber">{estimated ? 'Stima' : 'Ora incerta'}</small>}
      </div>
      <div>
        <b>{item.name}</b>
        <small>
          <span className={importance === 3 ? 'amber' : ''}>
            Importanza {['n.d.', 'bassa', 'media', 'alta'][importance ?? 0]}
          </span>
          {item.reference && ` · ${item.reference}`}
          {item.source && ` · ${item.source}`}
        </small>
        {item.updated !== null && <small>Agg. {stamp.format(item.updated)}</small>}
      </div>
      <dl>
        <div>
          <dt>Effettivo</dt>
          <dd>{value(item.actual)}</dd>
        </div>
        <div>
          <dt>Consenso</dt>
          <dd>{value(item.consensus)}</dd>
        </div>
        <div>
          <dt>Scarto</dt>
          <dd>{surprise ? `${delta.format(surprise.value)} ${surprise.unit}` : '—'}</dd>
        </div>
        <div>
          <dt>Stima TE</dt>
          <dd>{value(item.projection)}</dd>
        </div>
        <div>
          <dt>Precedente</dt>
          <dd>{value(item.previous)}</dd>
        </div>
        <div>
          <dt>Pre-revisione</dt>
          <dd>{value(item.original)}</dd>
        </div>
      </dl>
    </article>
  )
}

function Agenda({ data }: { data: Snapshot }) {
  const note = calendarNote(data)
  const days = new Map<string, Release[]>()
  for (const item of data.events) {
    if (!days.has(item.day)) days.set(item.day, [])
    days.get(item.day)!.push(item)
  }
  const first = [...days.keys()].find((day) => day !== data.from) ?? data.from
  return (
    <>
      <small role="status">
        {areas[data.country]} · {dateLabel(data.from)} – {dateLabel(data.to)} · rilevazione del{' '}
        {stamp.format(data.retrieved)} (Roma)
      </small>
      {data.atLimit && <small className="amber">Limite di 1.000 righe raggiunto. Possibili omissioni.</small>}
      {data.discarded > 0 && (
        <small className="amber">Righe escluse perché duplicate o non valide: {data.discarded}.</small>
      )}
      {!days.size && <p>Nessun evento restituito per l’area e il periodo selezionati.</p>}
      {[...days].map(([day, events]) => (
        <details key={day} open={day === first} className="cal-day">
          <summary>
            {dateLabel(day)} <span className="count">{events.length}</span>
          </summary>
          {events.map((item) => (
            <EventRow key={item.id} item={item} />
          ))}
        </details>
      ))}
      {note && <AnalystNote {...note} />}
      <small>
        Importanza e orari secondo Trading Economics (TE). «Stima» indica data e ora indicative. Scarto =
        effettivo meno consenso degli economisti, solo a parità di scala (pp = punti percentuali). La stima TE
        è separata. Precedente: dato del periodo precedente aggiornato; pre-revisione: dato originale, se
        rettificato. — = dato assente o non confrontabile. Possibili ritardi e revisioni.
      </small>
    </>
  )
}

function Query() {
  const [country, setCountry] = useState<CalendarCountry>('EA')
  const [data, setData] = useState<Snapshot>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function load() {
    setBusy(true)
    setData(undefined)
    setError('')
    try {
      const response = await fetch('/api/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ country }),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(16000),
      })
      const result = await response.json()
      if (!response.ok) setError(result.error || 'Calendario non disponibile.')
      else if (result.country === country && Array.isArray(result.events)) setData(result)
      else setError('Risposta del calendario non valida.')
    } catch {
      setError('Calendario non raggiungibile. Verifica la connessione e riprova.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="cal-actions">
        <select
          aria-label="Paese o area del calendario"
          disabled={busy}
          value={country}
          onChange={(e) => {
            setCountry(e.target.value as CalendarCountry)
            setData(undefined)
            setError('')
          }}
        >
          {Object.entries(areas).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        <button type="button" className="primary" disabled={busy} onClick={load}>
          <RefreshCw aria-hidden /> {busy ? 'Richiesta…' : data ? 'Aggiorna' : 'Carica'}
        </button>
        <small>Da ieri ai prossimi 6 giorni · ora di Roma. Una richiesta per clic, secondo il piano.</small>
      </div>
      {error && (
        <small role="alert" className="amber">
          {error}
        </small>
      )}
      {data && <Agenda data={data} />}
    </>
  )
}

export function Calendar({ enabled }: { enabled: boolean }) {
  return (
    <section className="panel pad te-calendar" aria-label="Calendario economico">
      <div className="panel-title">
        <h2>
          <CalendarDays size={18} /> Calendario economico
        </h2>
        <small>Trading Economics · su richiesta</small>
      </div>
      {enabled ? (
        <Query />
      ) : (
        <small>
          Calendario non attivo. Serve una licenza API Trading Economics con accesso al calendario,
          configurata nella versione privata di Meridian.
        </small>
      )}
    </section>
  )
}
