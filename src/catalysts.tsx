import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, CalendarDays, Newspaper, RefreshCw } from 'lucide-react'
import type { Catalysts } from '../server/catalysts'
import { dateLabel, fmt, pct, tone } from './book'
import { marketData } from './marketData'
import { AnalystNote } from './analystNote'
import { catalystNote } from './marketNotes'
import './catalysts.css'

const clock = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  dateStyle: 'short',
  timeStyle: 'short',
})
const eps = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 4 })

function examples(code: string): Catalysts {
  const now = Date.now()
  const at = (days: number) => new Date(now + days * 86400000).toISOString()
  const sample = { fetchedAt: now, expiresAt: now }
  const symbol = code.split('.')[0]
  const story = { source: 'Redazione demo', link: '' }
  const currency = code.endsWith('.US') ? 'USD' : 'EUR'
  return {
    code,
    news: {
      ...sample,
      items: [
        {
          ...story,
          date: at(-1),
          title: `${symbol}: ricavi in crescita, confermati gli obiettivi annuali`,
          polarity: 0.64,
        },
        {
          ...story,
          date: at(-3),
          title: `${symbol}: costi in aumento, margini sotto pressione`,
          polarity: -0.38,
        },
      ],
    },
    earnings: {
      ...sample,
      items: [
        {
          reportDate: at(24).slice(0, 10),
          periodEnd: at(-10).slice(0, 10),
          session: 'BeforeMarket',
          currency,
          estimate: 1.32,
          actual: null,
          surprisePct: null,
          upcoming: true,
        },
        {
          reportDate: at(-67).slice(0, 10),
          periodEnd: at(-101).slice(0, 10),
          session: 'AfterMarket',
          currency,
          estimate: 1.2,
          actual: 1.26,
          surprisePct: 5,
          upcoming: false,
        },
      ],
    },
  }
}

export function CatalystsResults({ data, demo }: { data: Catalysts; demo: boolean }) {
  const { news, earnings } = data
  return (
    <div className="cat-columns">
      <div>
        <h3>
          <Newspaper size={16} aria-hidden />
          Notizie recenti
        </h3>
        {!news ? (
          <p className="amber">Notizie non disponibili.</p>
        ) : !news.items.length ? (
          <p>Nessuna notizia negli ultimi 30 giorni.</p>
        ) : (
          <>
            <ul>
              {news.items.map(({ title, date, link, source, polarity }) => (
                <li key={link || title}>
                  <small className="cat-meta">
                    <time dateTime={date}>{clock.format(new Date(date))}</time>
                    <span>{source}</span>
                    {polarity !== null && (
                      <span className={tone(polarity)}>
                        Tono {polarity > 0 ? '+' : ''}
                        {fmt(polarity, 3)}
                      </span>
                    )}
                  </small>
                  {demo ? (
                    <strong>{title}</strong>
                  ) : (
                    <a href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
                      <bdi>{title}</bdi>
                      <ArrowUpRight size={16} aria-label="Apre una nuova scheda" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
            <small>Orari di Roma · Tono automatico della notizia da −1 a +1, non del singolo titolo.</small>
          </>
        )}
      </div>
      <div>
        <h3>
          <CalendarDays size={16} aria-hidden />
          Calendario utili
        </h3>
        {!earnings ? (
          <p className="amber">Calendario non disponibile.</p>
        ) : !earnings.items.length ? (
          <p>Nessuna pubblicazione negli ultimi 365 giorni o nei prossimi 180.</p>
        ) : (
          <>
            <ul>
              {earnings.items.map(
                ({ reportDate, periodEnd, currency, actual, estimate, session, surprisePct, upcoming }) => (
                  <li key={`${reportDate}-${periodEnd}`}>
                    <div className="cat-meta">
                      <strong>
                        <time dateTime={reportDate}>{dateLabel(reportDate)}</time>
                      </strong>
                      {upcoming && <b>In programma</b>}
                      {session && (
                        <small>
                          {session === 'BeforeMarket' ? 'Prima dell’apertura' : 'Dopo la chiusura'}
                        </small>
                      )}
                    </div>
                    <small>
                      {periodEnd && `Fine periodo ${dateLabel(periodEnd)} · `}
                      EPS · {currency ?? 'valuta non indicata'}
                    </small>
                    <dl>
                      <div>
                        <dt>Stima</dt>
                        <dd>{eps(estimate)}</dd>
                      </div>
                      <div>
                        <dt>Effettivo</dt>
                        <dd>{eps(actual)}</dd>
                      </div>
                      <div>
                        <dt>Sorpresa</dt>
                        <dd className={tone(surprisePct ?? 0)}>
                          {surprisePct === null ? '—' : pct(surprisePct)}
                        </dd>
                      </div>
                    </dl>
                  </li>
                ),
              )}
            </ul>
            <small>EPS = utile per azione · Le date previste possono cambiare.</small>
          </>
        )}
      </div>
    </div>
  )
}

type Props = { code: string; demo: boolean }

export function CatalystsPanel({ code, demo }: Props) {
  // Never carry results or a pending request across listings or demo/live switches.
  return <Panel key={`${code}:${demo}`} code={code} demo={demo} />
}

function Panel({ code, demo }: Props) {
  const [data, setData] = useState(() => (demo ? examples(code) : null))
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [stale, setStale] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!data || demo) return
    const expires = Math.min(data.news?.expiresAt ?? Infinity, data.earnings?.expiresAt ?? Infinity)
    const timer = setTimeout(() => setStale(true), Math.max(0, expires - Date.now()))
    return () => clearTimeout(timer)
  }, [data, demo])

  async function refresh() {
    if (request.current || demo) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const next = await marketData<Catalysts>({ action: 'catalysts', code }, controller.signal)
      if (controller.signal.aborted) return
      if (next.code !== code || (!next.news && !next.earnings)) throw Error()
      setData(next)
      setStale(false)
      setFailed(false)
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const partial = data && (!data.news || !data.earnings)
  return (
    <section className="panel pad catalysts" aria-label={`Notizie e utili · ${code}`}>
      <div className="cat-head">
        <div>
          <h2>
            Notizie e utili <span>{code}</span>
          </h2>
          {demo ? (
            <small className="amber">
              Demo · Notizie, date e valori simulati. Nessuna richiesta a EODHD.
            </small>
          ) : data ? (
            <small>
              EODHD · Consultazione (Roma)
              {data.news && ` · Notizie ${clock.format(data.news.fetchedAt)}`}
              {data.earnings && ` · Utili ${clock.format(data.earnings.fetchedAt)}`}
            </small>
          ) : (
            <small>Invia solo questo ticker a EODHD. Due richieste, con cache di 15 minuti.</small>
          )}
        </div>
        {!demo && (
          <button className="secondary" type="button" onClick={refresh} disabled={busy || !code}>
            <RefreshCw aria-hidden />
            {busy
              ? 'Caricamento…'
              : failed || partial
                ? 'Riprova'
                : data
                  ? 'Aggiorna'
                  : 'Carica notizie e utili'}
          </button>
        )}
      </div>
      <div role="status">
        {busy ? (
          'Consultazione di EODHD…'
        ) : failed ? (
          <span className="amber">
            EODHD non disponibile.{' '}
            {data ? 'Dati precedenti non aggiornati.' : 'Verifica ticker e copertura del piano.'}
          </span>
        ) : stale ? (
          <span className="amber">Dati non aggiornati. Richiedi una nuova consultazione.</span>
        ) : partial ? (
          'Copertura parziale. Riprova per il flusso mancante.'
        ) : null}
      </div>
      {data && <CatalystsResults data={data} demo={demo} />}
      {data && !stale && !failed && <AnalystNote {...catalystNote(data)} />}
    </section>
  )
}
