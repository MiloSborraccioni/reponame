import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Landmark, Scale, ShieldCheck, Telescope } from 'lucide-react'
import { dateLabel, today, type Book, type Position } from './book'
import { agenda } from './priorities'
import { usageSummary } from './committeeRun'
import {
  agents,
  availableSources,
  councilLimit,
  evidenceLabels,
  panelSize,
  priorities,
  specialists,
  type Company,
  type Decision,
} from './councilProtocol'
import {
  defaultQuestion,
  previousText,
  reviewDate,
  reviewedBook,
  runCouncil,
  type CouncilInput,
  type Group,
  type Minutes,
} from './council'
import { rotationSession } from './rotationData'
import './council.css'

export type CouncilView = (question: string, focus: Position[]) => React.ReactNode
const icons = { franchise: Telescope, capital: Landmark, challenge: ShieldCheck }

function Evidence({ c, g }: { c: Company; g: Group }) {
  const { mandate: m } = g
  const sources = availableSources(m, c)
  return (
    <>
      <details>
        <summary>Pareri degli specialisti · {Object.keys(g.panel).length}/3</summary>
        {specialists.map((role) => {
          const v = g.panel[role]?.[c.code]
          return (
            v && (
              <section key={role}>
                <b>{agents[role]}</b>
                <p>{v.reading}</p>
                <p>{v.risk}</p>
                <p>Verifica: {v.test}</p>
                <small>Prova principale · {evidenceLabels[v.source]}</small>
              </section>
            )
          )
        })}
      </details>
      <details>
        <summary>Dati inviati e limiti · {sources.length} sezioni</summary>
        {sources.map((k) => (
          <section key={k}>
            <b>{evidenceLabels[k]}</b>
            <p>
              {k === 'rotation' || k === 'macro' ? m[k] : k === 'facts' ? c[k].split(' | ').join('\n') : c[k]}
            </p>
          </section>
        ))}
      </details>
    </>
  )
}

function Proposal({
  d,
  code,
  minutes,
  shared,
  chosen,
  toggle,
}: {
  d: Decision
  code: string
  minutes: Minutes
  shared: boolean
  chosen: boolean
  toggle: () => void
}) {
  const old = minutes.book.theses[minutes.ids[code]]
  const previous = previousText(old)
  const date = dateLabel(reviewDate(minutes.at, d.horizon))
  return (
    <>
      <p className="cc-advice">{d.advice}</p>
      <small>Prova principale · {evidenceLabels[d.source]}</small>
      <p>
        <b>Punto critico</b> {d.dissent}
      </p>
      <section className="cc-draft">
        <b>Tesi proposta</b>
        <p>{d.idea}</p>
        <b>Da monitorare</b>
        <p>{d.watch}</p>
        <b>Cosa la smentirebbe</b>
        <p>{d.invalid}</p>
        <small>
          Verifica suggerita · {date}
          {old?.review && ` · resta in agenda il ${dateLabel(old.review)}`}
        </small>
      </section>
      {previous && (
        <details>
          <summary>Tesi in archivio · {shared ? 'condivisa' : 'solo locale'}</summary>
          <p>{old.idea}</p>
          <p>{old.watch}</p>
          <p>{old.invalid}</p>
        </details>
      )}
      {previous && !shared ? (
        <small>
          Per sostituire questa tesi, abilita il confronto con il testo salvato prima della prossima analisi.
        </small>
      ) : (
        <label className="cc-choose">
          <input type="checkbox" checked={chosen} onChange={toggle} />
          {previous ? 'Sostituisci' : 'Aggiungi'} la tesi · {code}
        </label>
      )}
    </>
  )
}

function Report({
  minutes,
  busy,
  commit,
}: {
  minutes: Minutes
  busy: boolean
  commit: (next: Book) => void
}) {
  const [selected, pick] = useState<string[]>([])
  const cards = minutes.groups.flatMap((g) =>
    g.mandate.companies.map((c) => ({ g, c, d: g.verdict?.decisions[c.code] })),
  )
  const rank = (d?: Decision) => (d ? priorities.indexOf(d.priority) : priorities.length)
  cards.sort((a, b) => rank(a.d) - rank(b.d))
  const fresh = cards
    .filter(({ c, d }) => d && !previousText(minutes.book.theses[minutes.ids[c.code]]))
    .map(({ c }) => c.code)
  const decisions = cards.filter(({ d }) => d)
  function save() {
    if (
      !window.confirm(
        `Confermi le tesi per ${selected.join(', ')}? Le versioni precedenti restano nella cronologia. Nessuna operazione di mercato.`,
      )
    )
      return
    commit(reviewedBook(minutes.book, minutes, selected))
  }
  return (
    <div className="cc-report">
      {minutes.gaps.map((s, i) => (
        <p key={i} className="cc-gap">
          {s}
        </p>
      ))}
      {cards.length > 0 && (
        <>
          <h3>
            Priorità di revisione · {decisions.length} su {Object.keys(minutes.ids).length}
          </h3>
          <small>
            {new Date(minutes.at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} Roma ·{' '}
            {minutes.groups[0].mandate.question}
          </small>
          {minutes.groups.map(
            ({ verdict, mandate }, i) =>
              verdict && (
                <p key={i}>
                  <b>{mandate.companies.map((c) => c.code).join(' · ')}</b> {verdict.summary}
                </p>
              ),
          )}
          {cards.map(({ g, c, d }) => (
            <article key={c.code}>
              <div className="cc-title">
                <h3>{c.code}</h3>
                <strong data-rank={rank(d)}>{d?.priority ?? 'Senza sintesi'}</strong>
              </div>
              {d && (
                <Proposal
                  {...{ minutes, d, code: c.code, shared: g.mandate.shareTheses }}
                  chosen={selected.includes(c.code)}
                  toggle={() =>
                    pick((prev) =>
                      prev.includes(c.code) ? prev.filter((k) => k !== c.code) : [...prev, c.code],
                    )
                  }
                />
              )}
              <Evidence c={c} g={g} />
            </article>
          ))}
          <small>{usageSummary(minutes.usage)}</small>
          {!!decisions.length && !busy && (
            <>
              <small>
                Salvo solo le tesi selezionate, in revisione. Conservo invalidazioni già deliberate,
                strategia, soglie, regole numeriche e date già fissate. I pareri restano in questa schermata.
              </small>
              <div className="cc-actions">
                {!!fresh.length && (
                  <button className="secondary" onClick={() => pick(fresh)}>
                    Seleziona solo le nuove · {fresh.length}
                  </button>
                )}
                <button className="primary" disabled={!selected.length} onClick={save}>
                  <Check size={17} /> Salva selezionate · {selected.length}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

type Props = CouncilInput & {
  ai: boolean
  lastCouncil?: Minutes
  rememberCouncil: (minutes: Minutes) => void
  commit: (next: Book) => void
  question?: string
  focus?: Position[]
}
export function CouncilDesk(props: Props) {
  const { book, rows, codes, feeds, ai, focus = [], question, commit } = props
  const plan = agenda(rows, book.theses, today())
  const ordered = [...new Set([...plan.items.map((i) => i.s), ...rows])]
  const [filter, choose] = useState(focus.length ? 'matched' : 'all')
  const [page, move] = useState(0)
  const [draft, edit] = useState('')
  const [sharedIds, share] = useState('')
  const [events, news] = useState(true)
  const [sectors, compare] = useState(() => !!rotationSession.current()?.regional)
  const [message, progress] = useState('')
  const [minutes, display] = useState<Minutes>()
  const [issue, warn] = useState('')
  const request = useRef<AbortController | null>(null)
  const busy = !!message
  const selection = ordered.filter(
    (s) =>
      filter === 'all' ||
      (filter === 'matched' && focus.some((f) => f.id === s.id)) ||
      (filter === 'alerts' && plan.items.some((i) => i.s === s && i.rank < 6)) ||
      (filter === 'missing' && !previousText(book.theses[s.id])) ||
      filter === s.id,
  )
  const pages = Math.ceil(selection.length / councilLimit)
  const index = Math.max(0, Math.min(pages - 1, page))
  const targets = selection.slice(index * councilLimit, (index + 1) * councilLimit)
  const existing = targets.filter((s) => previousText(book.theses[s.id]))
  const selectedIds = existing
    .map((s) => s.id)
    .sort()
    .join('|')
  const shareTheses = !!selectedIds && sharedIds === selectedIds
  const previous = props.lastCouncil
  const canRestore =
    previous &&
    !busy &&
    !minutes &&
    previous.book === book &&
    previous.groups.length > 0 &&
    Object.entries(previous.ids).every(([code, id]) => codes[id] === code)
  const ready = ai && (feeds.market || feeds.eulerpool)
  useEffect(() => {
    if (!ready) request.current?.abort()
  }, [ready])
  const key = JSON.stringify(rows.map((s) => [s.id, s.isin, codes[s.id]]).sort())
  useEffect(() => {
    display(undefined)
    warn('')
    share('')
    progress('')
    return () => {
      request.current?.abort()
      request.current = null
    }
  }, [book, key])
  async function start() {
    if (!ready || request.current || book.demo || !targets.length) return
    const controller = new AbortController()
    request.current = controller
    progress('Preparo le verifiche…')
    warn('')
    display(undefined)
    try {
      await runCouncil(
        props,
        targets,
        { question: question ?? draft, events, sectors, shareTheses: shareTheses && !!existing.length },
        controller.signal,
        progress,
        (result) => {
          display(result)
          if (result.groups.some((g) => g.verdict)) props.rememberCouncil(result)
        },
      )
    } catch (e) {
      if (request.current === controller)
        warn(
          controller.signal.aborted
            ? 'Interrotto. Gli invii già partiti possono essere addebitati.'
            : e instanceof Error && e.message.includes('Limite OpenAI')
              ? e.message
              : 'Analisi incompleta. Controlla le fonti e i pareri disponibili.',
        )
    } finally {
      if (request.current === controller) {
        progress('')
        request.current = null
      }
    }
  }
  if (book.demo || !rows.length) return null
  const last = minutes?.groups.at(-1)
  return (
    <section className="council" aria-label="Comitato tesi">
      <div className="cc-title">
        <span>
          <Scale size={18} /> Comitato tesi
        </span>
        <small>
          {plan.active} avvisi · {plan.upcoming} in scadenza
        </small>
      </div>
      <h2>Cosa va rivisto?</h2>
      {canRestore && (
        <button className="secondary" onClick={() => display(previous)}>
          Riapri ultimo comitato · senza nuovi invii
        </button>
      )}
      <p>
        Tre analisti valutano ogni titolo. Il presidente confronta i pareri e propone una tesi, le obiezioni e
        il prossimo controllo.
      </p>
      <div className="cc-roles">
        {specialists.map((role) => {
          const Icon = last?.panel[role] ? Check : icons[role]
          return (
            <div key={role}>
              <Icon size={19} />
              {agents[role]}
            </div>
          )
        })}
      </div>
      <fieldset disabled={busy}>
        <select
          aria-label="Titoli per il comitato"
          value={filter}
          onChange={(e) => {
            choose(e.target.value)
            move(0)
            share('')
          }}
        >
          {focus.length > 0 && <option value="matched">Nella domanda · {focus.length}</option>}
          <option value="all">Tutto il portafoglio · {rows.length}</option>
          <option value="alerts">Avvisi e scadenze · {plan.active + plan.upcoming}</option>
          <option value="missing">
            Senza tesi · {rows.filter((s) => !previousText(book.theses[s.id])).length}
          </option>
          {ordered.map((s) => (
            <option key={s.id} value={s.id}>
              {s.symbol} · {s.name}
            </option>
          ))}
        </select>
        {pages > 1 && (
          <select
            aria-label="Gruppo di titoli"
            value={index}
            onChange={(e) => {
              move(Number(e.target.value))
              share('')
            }}
          >
            {Array.from({ length: pages }, (_, i) => (
              <option key={i} value={i}>
                Gruppo {i + 1} di {pages} · da {selection[i * councilLimit].symbol}
              </option>
            ))}
          </select>
        )}
        <small>
          {targets.map((s) => codes[s.id] || `${s.symbol} (senza listino)`).join(' · ') ||
            'Nessuna posizione in questo gruppo.'}
        </small>
        {question === undefined && (
          <textarea
            rows={2}
            aria-label="Mandato del comitato"
            maxLength={400}
            placeholder={defaultQuestion}
            value={draft}
            onChange={(e) => edit(e.target.value)}
          />
        )}
        {!!existing.length && (
          <>
            <label>
              <input
                type="checkbox"
                checked={shareTheses}
                onChange={(e) => share(e.target.checked ? selectedIds : '')}
              />
              Confronta con {existing.length === 1 ? 'la tesi salvata' : `le ${existing.length} tesi salvate`}{' '}
              e proponi modifiche
            </label>
            {shareTheses && (
              <details>
                <summary>Testo inviato · fino a 950 caratteri per campo</summary>
                {existing.map((s) => (
                  <p key={s.id}>
                    <b>{s.symbol}</b>
                    {'\n'}
                    {previousText(book.theses[s.id])}
                  </p>
                ))}
              </details>
            )}
          </>
        )}
        {feeds.market && (
          <details>
            <summary>
              Fonti aggiuntive · {events ? 'Notizie e utili' : 'Senza notizie'}
              {sectors ? ' + rotazioni' : ''}
            </summary>
            <label>
              <input type="checkbox" checked={events} onChange={(e) => news(e.target.checked)} />
              Calendario utili e titoli delle notizie EODHD
            </label>
            <label>
              <input type="checkbox" checked={sectors} onChange={(e) => compare(e.target.checked)} />
              Rotazioni Europa / USA · fino a 36 serie EODHD
            </label>
          </details>
        )}
      </fieldset>
      {!ready ? (
        <small>
          Il comitato online richiede OpenAI e almeno una fonte dati verificata. Controlla Mercati → Fonti.
        </small>
      ) : (
        <small>
          Autorizzi letture di mercato e fino a{' '}
          <b>{4 * Math.ceil(targets.length / panelSize)} invii a consumo</b> allo stesso modello OpenAI:
          domanda, ticker, dati pubblici, pesi, stress, scadenze, modelli, avvisi, macro e pareri.{' '}
          {shareTheses && existing.length ? 'Incluso il testo mostrato.' : 'Testi salvati esclusi.'} Non
          aggiungo quantità, costi o diario.
        </small>
      )}
      {busy ? (
        <div className="cc-actions">
          <span role="status">{message}</span>
          <button className="secondary" onClick={() => request.current?.abort()}>
            Interrompi
          </button>
        </div>
      ) : (
        <button type="button" className="primary cc-run" disabled={!ready || !targets.length} onClick={start}>
          Convoca il comitato · {targets.length} <ArrowRight size={17} />
        </button>
      )}
      {issue && <p role="status">{issue}</p>}
      {minutes &&
        minutes.book === book &&
        Object.entries(minutes.ids).every(([code, id]) => codes[id] === code) && (
          <Report minutes={minutes} busy={busy} commit={commit} />
        )}
    </section>
  )
}
