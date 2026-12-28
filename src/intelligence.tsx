import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Bell, ChevronLeft, ChevronRight, MoonStar, Sunrise } from 'lucide-react'
import { dateLabel, fmt, pct, signed, tone, type Analysis, type Position, type Book } from './book.ts'
import { agenda } from './priorities.ts'
import type { Session } from './sessionDesk'
import { listing, savedCodes } from './market.ts'
import {
  changes,
  developments,
  readingsFor,
  nextCodes,
  freshForAgenda,
  type BriefingMode,
  type Monitor,
  type Reading,
} from './intelligenceData.ts'
import { performanceOf } from './accounting.ts'
import { statementKey } from './statementHistory.ts'
import type { Foreground } from './foreground'
import './intelligence.css'

const rome = { timeZone: 'Europe/Rome' }
const stamp = (at: number | string) =>
  new Date(at).toLocaleString('it-IT', {
    ...rome,
    dateStyle: 'short',
    timeStyle: 'short',
  })
type Props = {
  book: Book
  stats: Analysis
  open: (p: Position) => void
  go: (page: number) => void
  online?: boolean
  children?: ReactNode
  radar?: Foreground
}

export function Intelligence({
  book,
  stats,
  open,
  go,
  online,
  children,
  radar,
  session,
  showSession,
  hidden,
}: Props & {
  session: Session
  showSession: () => void
  hidden: boolean
}) {
  const [evening, setEvening] = useState(
    () =>
      Number(
        new Date().toLocaleString('it-IT', {
          ...rome,
          hour: '2-digit',
          hourCycle: 'h23',
        }),
      ) >= 17,
  )
  const [focus, setFocus] = useState('')
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])
  const day = new Date(now).toLocaleDateString('sv-SE', rome)
  const queue = agenda(
    stats.rows.map((s) => (freshForAgenda(s, Date.now()) ? s : { ...s, archived: true })),
    book.theses,
    day,
  )
  const euro = (value: number) => (hidden ? '•••' : `${signed(value)} €`)
  const coverage = `${session.moves.size}/${stats.rows.length} variazioni`
  const impact = (s: Position) => {
    const m = session.moves.get(s.id)
    if (!m) return session.gaps.get(s.id) || 'Da verificare'
    return [pct(m.change), m.amount != null && !hidden && euro(m.amount)].filter(Boolean).join(' · ')
  }
  const detail = (s: Position) => {
    const move = session.moves.get(s.id)
    return move ? `${dateLabel(move.date)} · ${move.source}` : 'Apri Seduta per i dettagli'
  }
  const byImpact = (a: Position, b: Position) => {
    const x = session.moves.get(a.id),
      y = session.moves.get(b.id)
    if (x?.amount != null && y?.amount != null && session.date && !hidden)
      return Math.abs(y.amount) - Math.abs(x.amount)
    if (session.date && !hidden && (x?.amount != null || y?.amount != null)) return x?.amount != null ? -1 : 1
    return (y ? Math.abs(y.change) : -1) - (x ? Math.abs(x.change) : -1)
  }
  const order = evening
    ? [...stats.rows].sort(byImpact)
    : [...queue.items.map((x) => x.s), ...stats.rows.filter((s) => !queue.items.some((x) => x.s.id === s.id))]
  const index = Math.max(
    0,
    order.findIndex((s) => s.id === focus),
  )
  const drag = useRef(0)
  function step(by: number) {
    setFocus(order[(index + by + order.length) % order.length].id)
  }
  const selected = order[index]
  const active = queue.items.slice(0, queue.active)
  return (
    <div className={'intel' + (evening ? ' intel-night' : '')}>
      <div className="intel-hero">
        <div className="intel-bar">
          <small>{dateLabel((evening && session.date) || day)} · Roma</small>
          <div>
            {['Mattina', 'Sera'].map((name, i) => (
              <button
                key={name}
                aria-pressed={evening === !!i}
                onClick={() => {
                  setEvening(!!i)
                  setFocus('')
                }}
              >
                {i ? <MoonStar size={16} /> : <Sunrise size={16} />}
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="intel-stage">
          <div className="intel-copy">
            <small>
              {book.demo ? 'SIMULAZIONE' : 'MERIDIAN'} / {evening ? 'BILANCIO DI SEDUTA' : 'AGENDA'}
            </small>
            <h2>
              {evening
                ? session.amount != null
                  ? euro(session.amount)
                  : coverage
                : queue.active
                  ? `${queue.active} ${queue.active === 1 ? 'titolo da rivedere' : 'titoli da rivedere'}`
                  : 'Nessun avviso attivo'}
            </h2>
            <p>
              {evening
                ? session.amount != null
                  ? [session.kind, session.change != null && pct(session.change), coverage]
                      .filter(Boolean)
                      .join(' · ')
                  : [
                      session.partial &&
                        `Parziale su ${session.partial.count}/${stats.rows.length} titoli${hidden ? '' : ` · ${euro(session.partial.amount)}`}`,
                      ...session.reasons,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                : `${fmt(queue.weight, 1)}% del portafoglio in allerta · ${queue.upcoming} altre revisioni entro 7 giorni · ${queue.missing} dossier da completare.`}
            </p>
            {evening ? (
              <button className="secondary" onClick={showSession}>
                {session.amount === null ? 'Completa la seduta' : 'Dettagli seduta'}{' '}
                <ArrowUpRight size={16} />
              </button>
            ) : (
              <small>
                {stats.rows.some((s) => s.marketMark) ? 'Prezzi disponibili e archivio' : 'Archivio'} ·{' '}
                {dateLabel(book.quoteDate || book.asOf)}
              </small>
            )}
          </div>
          {selected && (
            <div
              className="intel-deck"
              onTouchStart={(e) => (drag.current = e.touches[0].clientX)}
              onTouchEnd={(e) => {
                const delta = e.changedTouches[0].clientX - drag.current
                if (Math.abs(delta) > 42) step(delta > 0 ? -1 : 1)
              }}
            >
              {[-1, 0, 1].map((by) => {
                const s = order[(index + by + order.length) % order.length]
                if (by && order.length === 1) return null
                const item = queue.items.find((x) => x.s.id === s.id)
                return (
                  <button
                    className="intel-glass"
                    key={by + ':' + s.id}
                    data-by={by}
                    aria-hidden={!!by}
                    tabIndex={by ? -1 : 0}
                    onClick={() => (by ? step(by) : open(s))}
                  >
                    <small>
                      {s.exchange} · {evening ? 'Seduta' : `Peso ${fmt(s.weight, 1)}%`}{' '}
                      <ArrowUpRight size={15} />
                    </small>
                    <strong>{s.symbol}</strong>
                    <span>{evening ? impact(s) : item?.label || s.name}</span>
                    <small>{evening ? detail(s) : book.theses[s.id]?.watch || 'Apri il dossier'}</small>
                  </button>
                )
              })}
            </div>
          )}
        </div>
        {selected && (
          <div className="intel-nav">
            <button disabled={order.length < 2} aria-label="Precedente" onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <button onClick={() => open(selected)}>
              Dossier {index + 1} / {order.length} <ArrowUpRight size={15} />
            </button>
            <button disabled={order.length < 2} aria-label="Successivo" onClick={() => step(1)}>
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <div className="intel-grid">
        <div className="intel-box">
          <h2>{evening ? 'Contributi · Seduta' : 'Agenda tesi'}</h2>
          <div className="intel-list">
            {evening
              ? order.map((s) => (
                  <button key={s.id} onClick={() => open(s)}>
                    <b>{s.symbol}</b>
                    <span className={tone(session.moves.get(s.id)?.change ?? 0)}>
                      {impact(s)}
                      {session.moves.has(s.id) && <small>{detail(s)}</small>}
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ))
              : queue.items.map(({ s, label }) => (
                  <button key={s.id} onClick={() => open(s)}>
                    <b>{s.symbol}</b>
                    <span>{label}</span>
                    <ChevronRight size={15} />
                  </button>
                ))}
            {!(evening ? order : queue.items).length && <p>Nessuna voce.</p>}
          </div>
          <button onClick={() => go(evening ? 3 : 2)}>
            {evening ? 'Simula uno shock' : 'Rivedi le tesi'} <ArrowUpRight size={16} />
          </button>
          {!book.demo && <LocalBell active={active.map((x) => x.s.id + ':' + x.label)} />}
          <PortfolioBriefing {...{ book, stats, evening, open, go }} />
          {children}
        </div>
        {online && !book.demo ? (
          <Watch rows={stats.rows} open={open} evening={evening} radar={radar} />
        ) : (
          <div className="intel-box" id="intel-monitor">
            <h2>Radar · EODHD</h2>
            <p>
              Per autorizzare i controlli apri il tuo portafoglio nella web app privata. Il briefing locale
              resta disponibile.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

function PortfolioBriefing({
  book,
  stats,
  evening,
  open,
  go,
}: Props & { evening: boolean; stats: Analysis }) {
  const [start, end] = book.accounting?.closings.slice(-2) ?? []
  const result =
    end && performanceOf({ closings: [{ ...start, flow: 0, taxes: undefined, fxImpact: undefined }, end] })
  const watch = book.demo ? [] : savedCodes('meridian.list')
  return (
    <details className="intel-edition">
      <summary>
        {evening ? 'Rendimenti, decisioni e prossima seduta' : 'Revisioni e titoli da approfondire'}
      </summary>
      {evening &&
        (result ? (
          <p>
            Ultime chiusure registrate · {start.date} → {end.date}. TWR{' '}
            {result.twr === null ? '—' : pct(result.twr)} · differenza in punti rispetto a Europa TR{' '}
            {result.europeExcess === null ? '—' : signed(result.europeExcess)} e USA TR in EUR{' '}
            {result.usExcess === null ? '—' : signed(result.usExcess)}. Non intraday.
          </p>
        ) : (
          <button onClick={() => go(10)}>Registra almeno due chiusure per il confronto</button>
        ))}
      {stats.rows.map((s) => {
        const review = book.revisions?.[s.id]?.[0]
        const saved = book.statementHistory?.[statementKey(s)]?.[0]
        const breaches = saved?.rules.filter((x) => x.breached).length
        return (
          (review || saved) && (
            <button key={s.id} onClick={() => open(s)}>
              {s.symbol} · {review ? `${review.date} · ${review.state}` : 'Tesi da rivedere'}
              {review?.review && ` · prossima ${review.review}`}
              {saved && ` · ${breaches} soglie violate al controllo del ${saved.captured}`}
            </button>
          )
        )
      })}
      {watch.length > 0 && <p>Lista di studio, non opportunità confermate · {watch.join(', ')}</p>}
      <button onClick={() => go(7)}>Apri Mercati per verificare i candidati</button>
    </details>
  )
}

function LocalBell({ active }: { active: string[] }) {
  const [on, setOn] = useState(false)
  const [issue, setIssue] = useState(false)
  const known = useRef<string[]>([])
  const failed = () => {
    setOn(false)
    setIssue(true)
  }
  useEffect(() => {
    if (!on || !active.some((id) => !known.current.includes(id))) return
    known.current.push(...active)
    const options = { body: 'Nuovo avviso in agenda.', tag: 'meridian-agenda' }
    void (async () => {
      const registration = await navigator.serviceWorker?.getRegistration()
      if (registration?.active) await registration.showNotification('Meridian', options)
      else new Notification('Meridian', options)
    })().catch(failed)
  }, [active, on])
  return (
    <div>
      <small>
        Avvisi locali per nuove priorità, solo finché questa vista resta aperta e attiva. Nessun dettaglio
        nella notifica.
      </small>
      <button
        onClick={async () => {
          if (on) return setOn(false)
          try {
            if ((await Notification.requestPermission()) !== 'granted') return failed()
            known.current = [...active]
            setIssue(false)
            setOn(true)
          } catch {
            failed()
          }
        }}
      >
        <Bell size={15} />
        {on ? 'Ferma avvisi locali' : 'Attiva avvisi locali'}
      </button>
      {issue && (
        <small role="status">
          Notifiche non supportate o permesso negato. Su iPhone apri l’app dalla Home.
        </small>
      )}
    </div>
  )
}

function DailyBriefings({ monitor, evening }: { monitor: Monitor; evening: boolean }) {
  const slots = ['morning', 'evening'] as const
  return (
    <>
      <small>Edizioni feriali · {monitor.briefing === 'notify' ? 'Push richiesti' : 'Solo lettura'}</small>
      {(evening ? [...slots].reverse() : slots).map((slot) => {
        const edition = monitor.editions?.[slot]
        const title = slot === 'morning' ? 'Apertura' : 'Chiusura'
        if (!edition)
          return <small key={slot}>{title} · In attesa del primo controllo programmato con dati</small>
        const { signals, priorAt } = edition
        return (
          <details key={slot} className="intel-edition">
            <summary>
              {slot === 'morning' ? <Sunrise size={16} /> : <MoonStar size={16} />} {title} ·{' '}
              {stamp(edition.at)} Roma
              <small>
                {signals.filter((s) => s.minute).length} prezzi · {signals.filter((s) => s.articles).length}{' '}
                titoli con notizie · {signals.filter((s) => s.reports).length} con utili
              </small>
            </summary>
            <small>
              {monitor.codes.length > 3
                ? 'Controlli a rotazione · date per singolo gruppo'
                : priorAt
                  ? `Variazioni dal controllo del ${stamp(priorAt)} Roma`
                  : 'Primo controllo, senza confronto'}{' '}
              · — dato assente
            </small>
            {signals.map((s) => (
              <div key={s.code}>
                <b>{s.code}</b> ·{' '}
                {s.price !== null ? `${fmt(s.price)} ${s.code.endsWith('.US') ? 'USD' : 'EUR'}` : '—'}
                {s.change.delta !== null && ` (${pct(s.change.delta)})`}
                {monitor.codes.length > 3 && s.at && (
                  <small>
                    {stamp(s.at)} Roma {s.priorAt && `· da ${stamp(s.priorAt)} Roma`}
                  </small>
                )}
                {s.minute && <small>Minuto Cboe · {stamp(s.minute)} Roma</small>}
                <small>
                  Notizie: {s.articles ?? '—'}{' '}
                  {s.change.headlines !== null && `· ${s.change.headlines} nuove`}
                </small>
                {s.headline && <span>{s.headline}</span>}
                <small>
                  Eventi utili: {s.reports ?? '—'} {s.reportDate && `· ${dateLabel(s.reportDate)}`}{' '}
                  {s.change.results !== null && `· ${s.change.results} nuovi EPS`}
                </small>
              </div>
            ))}
          </details>
        )
      })}
    </>
  )
}

function Watch({
  rows,
  open,
  evening,
  radar,
}: {
  rows: Position[]
  open: Props['open']
  evening: boolean
  radar?: Foreground
}) {
  const [state, setState] = useState<Monitor>()
  const [codes, setCodes] = useState<string[]>([])
  const [mode, setMode] = useState<BriefingMode>('off')
  const [materialAlerts, notify] = useState(false)
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')
  async function request(action: string, selection?: string[], signal?: AbortSignal) {
    if (action === 'disable' || action === 'enable') radar?.stop()
    setBusy(true)
    setIssue('')
    try {
      const response = await fetch('/api/intelligence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          codes: selection,
          briefing: selection ? mode : undefined,
          materialAlerts: selection ? materialAlerts : undefined,
        }),
        signal,
        redirect: 'error',
      })
      const data = await response.json()
      if (signal?.aborted) return
      if (!response.ok || !Array.isArray(data.codes)) {
        setIssue(data.error || 'Monitor non disponibile.')
        return
      }
      if (radar?.selection && JSON.stringify(data.codes) !== JSON.stringify(radar.selection)) radar.stop()
      setState(data)
      setCodes(data.codes)
      setMode(data.briefing ?? 'off')
      notify(!!data.materialAlerts)
    } catch {
      if (!signal?.aborted) setIssue('Monitor non raggiungibile. Verifica lo stato online.')
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }
  useEffect(() => {
    const abort = new AbortController()
    void request('status', undefined, abort.signal)
    return () => abort.abort()
  }, [])
  const received = radar?.latest
  useEffect(() => {
    if (!received?.latest) return
    setState((old) =>
      old &&
      JSON.stringify(old.codes) === JSON.stringify(received.codes) &&
      (old.latest?.at ?? 0) < received.latest!.at
        ? received
        : old,
    )
  }, [received, state?.latest?.at, state?.codes])
  const options = [
    ...new Set([
      ...(state?.codes ?? []),
      ...rows.map((s) => listing(s)).filter(Boolean),
      ...savedCodes('meridian.list'),
    ]),
  ]
  return (
    <div className="intel-box" id="intel-monitor">
      <h2>Radar · EODHD</h2>
      <p>
        {state?.codes.length
          ? 'Lista autorizzata: ' + state.codes.join(', ')
          : state
            ? 'Monitor disattivato'
            : 'Stato da verificare'}
      </p>
      {radar && state && !!state.codes.length && (
        <div className="radar-auto">
          <b>Controlli in primo piano</b>
          <small>
            Finché questa scheda è visibile, in tutte le sezioni. Un gruppo di tre codici ogni 15 minuti, fino
            a 9 richieste EODHD per gruppo con possibili costi. Ricaricare o chiudere interrompe la sessione.
          </small>
          {radar.selection ? (
            <>
              <small>
                {radar.running
                  ? 'Verifica in corso…'
                  : `Prossimo controllo non prima del ${stamp(radar.due)} · Roma`}
              </small>
              <button onClick={radar.stop}>Interrompi controlli automatici</button>
            </>
          ) : (
            <button disabled={busy || codes.join() !== state.codes.join()} onClick={() => radar.start(state)}>
              Autorizza in questa scheda
            </button>
          )}
          {radar.message && <small>{radar.message}</small>}
        </div>
      )}
      {state?.briefing && state.briefing !== 'off' && <DailyBriefings monitor={state} evening={evening} />}
      {state?.latest && (
        <>
          <small>
            Controllo {stamp(state.latest.at)} · Roma
            {state.prior ? ' · precedente ' + stamp(state.prior.at) : ''}
          </small>
          {state.codes.map((code) => {
            const group = readingsFor(state, code)
            const r = group?.latest.readings.find((v) => v.code === code)
            if (!group || !r) return <small key={code}>{code} · in attesa</small>
            const matches = rows.filter((s) => listing(s) === r.code)
            return (
              <div key={r.code} className="intel-signal">
                <ReadingCard
                  item={r}
                  prior={group.prior?.readings.find((p) => p.code === r.code)}
                  at={group.latest.at}
                  evening={evening}
                />
                {matches.length === 1 && (
                  <button onClick={() => open(matches[0])}>
                    Confronta con la tesi <ArrowUpRight size={16} />
                  </button>
                )}
              </div>
            )
          })}
        </>
      )}
      <div className="intel-bar">
        {!!state?.codes.length && (
          <>
            <small>Prossimo gruppo · {nextCodes(state).join(', ')}</small>
            <button disabled={busy || !!radar?.selection} onClick={() => request('refresh')}>
              Controlla ora
            </button>
            <button disabled={busy} onClick={() => request('disable')}>
              Disattiva e cancella
            </button>
          </>
        )}
        <button disabled={busy} onClick={() => request('status')}>
          Rileggi stato
        </button>
      </div>
      <small role="status">{busy ? 'Verifica in corso…' : issue}</small>
      {state && (
        <details open={!state.codes.length}>
          <summary>Configura fino a 50 codici</summary>
          <small>
            Tre codici per avvio, a rotazione. Giro completo in almeno {Math.ceil(codes.length / 3) * 15}{' '}
            minuti con cadenza ogni 15 minuti. Non è una diretta.
          </small>
          <small>
            Verifica ticker e listino. Il server salva la selezione e due controlli. Autorizzi l’invio dei
            soli codici a EODHD anche ad app chiusa, fino alla disattivazione. Massimo 3 richieste per codice
            ogni 15 minuti, possibili costi. A scheda chiusa serve un Mac configurato; vendere non cancella la
            selezione. Push separati per movimenti di almeno ±3% tra due controlli nella stessa seduta o utili
            del giorno.
          </small>
          <div className="intel-options">
            {options.map((code) => (
              <button
                key={code}
                aria-pressed={codes.includes(code)}
                disabled={busy || (!codes.includes(code) && codes.length >= 50)}
                onClick={() =>
                  setCodes(codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code])
                }
              >
                {code}
              </button>
            ))}
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={materialAlerts}
              disabled={busy}
              onChange={(e) => notify(e.target.checked)}
            />
            Push per revisioni delle stime EPS ≥5% e nuove notizie con parole chiave critiche (da verificare)
          </label>
          <label className="intel-mode">
            Edizioni automatiche · lun–ven
            <select value={mode} disabled={busy} onChange={(e) => setMode(e.target.value as BriefingMode)}>
              <option value="off">Disattivate</option>
              <option value="save">Salva senza push</option>
              <option value="notify">Salva e invia push generici</option>
            </select>
          </label>
          <small>
            Serve un controllo automatico in primo piano o dal Mac tra le 07:00 e le 10:00 e tra le 17:00 e le
            22:00 di Roma. Il server conserva l’ultima sintesi per fascia. Fino a due notifiche al giorno sui
            dispositivi iscritti, oltre agli avvisi del monitor.
          </small>
          <button
            disabled={
              busy ||
              !codes.length ||
              (codes.join() === state.codes.join() &&
                mode === (state.briefing ?? 'off') &&
                materialAlerts === !!state.materialAlerts)
            }
            onClick={() => request('enable', codes)}
          >
            {state.codes.length ? 'Autorizza e sostituisci lo storico' : 'Autorizza il monitor'}
          </button>
        </details>
      )}
    </div>
  )
}

function ReadingCard({
  item,
  prior,
  evening,
  at,
}: {
  item: Reading
  prior?: Reading
  evening: boolean
  at: number
}) {
  const { quote, news, earnings, code } = item
  const events = developments(item, prior, at)
  const { delta, headlines, results } = changes(item, prior)
  return (
    <>
      <b>
        {code} ·{' '}
        {quote ? `${fmt(quote.price)} ${code.endsWith('.US') ? 'USD' : 'EUR'}` : 'Prezzo assente'}{' '}
      </b>
      {quote && (
        <small>
          Minuto Cboe salvato · {stamp(quote.timestamp)} Roma
          {delta !== null && ` · dal controllo precedente ${pct(delta)}`}
        </small>
      )}
      <small>Rilevazione {stamp(at)} Roma</small>
      {events.revisions.map((r) => (
        <small key={r.period}>
          Stima EPS · {r.period} · {r.from} → {r.to} {r.currency} {r.delta !== null && pct(r.delta)}
        </small>
      ))}
      <p>Utili {results ? `· ${results} nuovi EPS` : ''}</p>
      {!earnings?.items.length && <small>{earnings ? 'Nessun evento' : 'Fonte non disponibile'}</small>}
      {earnings?.items
        .toSorted((a, b) => (Number(a.upcoming) - Number(b.upcoming)) * (evening ? 1 : -1))
        .slice(0, 3)
        .map((e) => (
          <small key={e.reportDate + e.periodEnd}>
            {dateLabel(e.reportDate)} · EPS {e.actual ?? '—'} · stima {e.estimate ?? '—'} {e.currency}
          </small>
        ))}
      <p>Notizie {headlines !== null && `· ${headlines} nuove in elenco`}</p>
      {!news?.items.length && <small>{news ? 'Nessuna notizia' : 'Fonte non disponibile'}</small>}
      {news?.items.map((n) => (
        <a href={n.link} key={n.link} target="_blank" rel="noopener noreferrer">
          {events.headlines.includes(n) && 'Da verificare · '}
          {n.title}
          <small>
            {n.source} · {stamp(n.date)} Roma
          </small>
        </a>
      ))}
      <small>
        {results
          ? 'Verifica lo scarto dal consenso e aggiorna le ipotesi sugli utili.'
          : delta !== null && Math.abs(delta) >= 3
            ? 'Controlla eventuali stacchi e frazionamenti prima di rivedere le soglie.'
            : headlines
              ? 'Controlla la fonte: una notizia può citare più società.'
              : null}
      </small>
    </>
  )
}
