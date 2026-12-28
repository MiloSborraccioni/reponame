import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ListChecks, RotateCcw, X } from 'lucide-react'
import { dateLabel } from './book'
import type { Coverage } from './coverage'
import { validCode, venues } from './market'
import { marketData } from './marketData'
import './coveragePanel.css'

type Item = { code: string; isin?: string; currency: string; name: string }
type Props = { items: Item[]; disabled: boolean; onConflict: (codes: string[]) => void }
type Results = Partial<Record<string, Coverage | null>>
const clock = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  dateStyle: 'short',
  timeStyle: 'short',
})
const modules = ['Listino', 'Prezzo', 'Storico', 'Bilanci', 'Notizie', 'Utili']

// Count titles with actual data, not successful requests returning empty arrays.
function available(data: Coverage) {
  return [
    !!data.listing,
    !!data.quote,
    !!data.history?.count,
    !!(data.report?.quarterly || data.report?.yearly),
    !!data.news,
    !!data.earnings,
  ]
}

function differs(local?: string, published?: string | null) {
  return !!local && !!published && local !== published
}

function conflict(item: Item, { listing, milan }: Coverage) {
  return (
    differs(item.isin, listing?.isin) ||
    differs(item.currency, listing?.currency) ||
    differs(item.isin, milan?.isin) ||
    differs(item.currency, milan?.currency) ||
    differs(milan?.isin ?? undefined, listing?.isin)
  )
}

export async function checkCoverage(
  items: Item[],
  controller: AbortController,
  publish: (code: string, result: Coverage | null) => void,
  onConflict: Props['onConflict'],
) {
  const { signal } = controller
  let next = 0
  let failure = ''
  async function worker() {
    while (!signal.aborted && next < items.length) {
      const item = items[next++]
      const { code } = item
      let result: Coverage | null = null
      try {
        const data = await marketData<Coverage>({ action: 'coverage', code }, signal)
        if (data.code === code) result = data
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof Error && /^(EODHD:|Troppe richieste)/.test(error.message)) {
          failure = error.message
          controller.abort()
          return
        }
      }
      if (signal.aborted) return
      if (result && conflict(item, result)) onConflict([code])
      publish(code, result)
    }
  }
  await Promise.all([worker(), worker()])
  return failure
}

function comparison(local?: string, published?: string | null) {
  if (!published) return `Dato assente${local ? ` · locale ${local}` : ''}`
  if (!local) return `${published} · dato locale assente`
  return differs(local, published) ? (
    <span className="red">
      {published} · locale {local}
    </span>
  ) : (
    `${published} · coincide`
  )
}

export function CoverageMetrics({ item, data }: { item: Item; data: Coverage }) {
  const { listing, report, quote, history, issues, milan } = data
  const identity = milan ?? listing
  const trade = milan?.quote
  const venue = item.code.split('.')[1] as keyof typeof venues
  const price = quote?.price.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
  return (
    <dl className="coverage-metrics">
      <div>
        <dt>{milan ? 'Anagrafica · Milano' : 'Nome EODHD'}</dt>
        <dd>
          <bdi>{identity?.name || report?.name || 'Non pubblicato'}</bdi>
        </dd>
      </div>
      <div>
        <dt>Listino · {venues[venue]}</dt>
        <dd>{identity ? comparison(item.code, identity.code) : issues.listing || 'Non trovato'}</dd>
      </div>
      <div>
        <dt>ISIN</dt>
        <dd>
          {comparison(item.isin, identity?.isin)}
          {differs(milan?.isin ?? undefined, listing?.isin) && (
            <small className="red">EODHD: {listing?.isin}</small>
          )}
        </dd>
      </div>
      <div>
        <dt>Valuta</dt>
        <dd>
          {comparison(item.currency, identity?.currency)}
          {differs(milan?.currency, listing?.currency) && (
            <small className="red">EODHD: {listing?.currency}</small>
          )}
        </dd>
      </div>
      {milan && (
        <div className="coverage-trade">
          <dt>Euronext · ultimo scambio differito {trade && `· ${trade.segment}`}</dt>
          <dd>
            {trade ? (
              <>
                <b>
                  {trade.price.toLocaleString('it-IT', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 6,
                  })}{' '}
                  €
                </b>{' '}
                · {clock.format(trade.timestamp)} Roma
              </>
            ) : milan.unavailable ? (
              'File Euronext non disponibile'
            ) : (
              'Nessuno scambio recente verificato'
            )}
          </dd>
        </div>
      )}
      {milan && !available(data).some(Boolean) ? (
        <div className="coverage-trade">
          <dt>EODHD · 0/6</dt>
          <dd>
            Nessun dato EODHD per {item.code}. Il prezzo Euronext è indipendente da questi sei controlli.
          </dd>
        </div>
      ) : (
        <>
          <div>
            <dt>Prezzo EODHD {quote && (quote.closeDate ? '· chiusura EOD' : '· differito')}</dt>
            <dd>
              {quote ? (
                <>
                  {price} {listing?.currency} ·{' '}
                  {quote.closeDate ? dateLabel(quote.closeDate) : `${clock.format(quote.timestamp)} Roma`}
                </>
              ) : (
                <span className="amber">{issues.quote || 'Prezzo assente'}</span>
              )}
            </dd>
          </div>
          <div>
            <dt>Storico</dt>
            <dd>
              {history
                ? `${history.count} sedute${history.last ? ` · fino al ${dateLabel(history.last)}` : ''}`
                : issues.history || 'Non disponibile'}
            </dd>
          </div>
          <div>
            <dt>Bilanci</dt>
            <dd>
              {report
                ? `${report.statementCode ? 'Infrannuali' : 'Trimestrali'}: ${report.quarterly} · Annuali: ${report.yearly}`
                : issues.report || 'Non disponibili'}
              {report?.statementCode && <small>Bilanci da {report.statementCode} · stesso ISIN</small>}
              {report && listing && report.name !== listing.name && (
                <small>
                  <bdi>{report.name}</bdi>
                </small>
              )}
            </dd>
          </div>
          <div>
            <dt>Notizie</dt>
            <dd>{data.news ?? issues.news ?? 'Non disponibili'}</dd>
          </div>
          <div>
            <dt>Calendario utili</dt>
            <dd>{data.earnings ?? issues.earnings ?? 'Non disponibile'}</dd>
          </div>
        </>
      )}
    </dl>
  )
}

function status(item: Item, result: Results[string], pending: boolean) {
  if (pending) return 'In corso…'
  if (result === undefined) return 'Non verificato'
  if (!result) return <span className="amber">Errore</span>
  if (conflict(item, result)) return <span className="red">Conflitto</span>
  if (result.milan?.quote) return <span className="green">Euronext</span>
  if (!result.quote) return <span className="amber">Senza prezzo</span>
  if (result.quote.closeDate) return 'Chiusura EOD'
  if (!result.listing?.isin || !item.isin || !result.listing.currency) return 'Da confermare'
  return 'Differito'
}

export function CoveragePanel({ items, disabled, onConflict }: Props) {
  const active = useRef<AbortController | null>(null)
  const [results, setResults] = useState<Results>()
  const [batch, setBatch] = useState<Item[]>([])
  const [notice, setNotice] = useState('')
  const busy = batch.length > 0
  const blocked =
    disabled || items.length < 1 || items.length > 15 || items.some(({ code }) => !validCode(code))
  const done = batch.filter(({ code }) => results?.[code] !== undefined).length
  const conflicts = items.flatMap((item) => {
    const data = results?.[item.code]
    return data && conflict(item, data) ? [item.code] : []
  })
  const counts = items.flatMap((item) => {
    const data = results?.[item.code]
    return data && !conflicts.includes(item.code) ? [available(data)] : []
  })

  useEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )

  function cancel() {
    active.current?.abort()
    active.current = null
    setBatch([])
    setNotice('Verifica interrotta. Puoi riprovare un singolo titolo.')
  }

  async function run(retry?: Item) {
    if (blocked || active.current) return
    const controller = new AbortController()
    active.current = controller
    const queue = retry ? [retry] : items
    setBatch(queue)
    setNotice('')
    setResults(retry ? { ...results, [retry.code]: undefined } : {})
    const failure = await checkCoverage(
      queue,
      controller,
      (code, data) => setResults((old) => ({ ...old, [code]: data })),
      onConflict,
    )
    if (active.current !== controller) return
    active.current = null
    setBatch([])
    setNotice(failure)
  }

  return (
    <section className="coverage-panel" aria-label="Copertura EODHD">
      <div className="coverage-start">
        <button
          type="button"
          className="secondary"
          disabled={!busy && blocked}
          onClick={() => (busy ? cancel() : run())}
        >
          {busy ? <X aria-hidden /> : <ListChecks aria-hidden />}
          {busy ? 'Annulla' : 'Verifica copertura'}
        </button>
        <small>
          Al clic inviamo a EODHD solo i ticker. Fino a 6 richieste per codice, con consumo di quota
          variabile. Nessuna modifica al portafoglio.
        </small>
      </div>
      <div role="status">
        {busy && (
          <div className="coverage-progress">
            Verifica · {done}/{batch.length}
            <progress aria-label="Richieste completate" value={done} max={batch.length} />
          </div>
        )}
        {notice && <small className="amber">{notice}</small>}
      </div>
      {results && (
        <>
          {conflicts.length > 0 && (
            <small className="red">
              Esclusi dai conteggi per conflitto di ISIN o valuta: {conflicts.join(', ')}.
            </small>
          )}
          {counts.length > 0 && (
            <>
              <small>EODHD · titoli con dati per modulo · {counts.length} in esame</small>
              <dl className="coverage-counts">
                {modules.map((name, i) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{counts.filter((flags) => flags[i]).length}</dd>
                  </div>
                ))}
              </dl>
              {items.some((item) => results[item.code]?.milan) && (
                <small>
                  Milano ·{' '}
                  {
                    items.filter((item) => results[item.code]?.milan?.quote && !conflicts.includes(item.code))
                      .length
                  }{' '}
                  prezzi Euronext differiti, esclusi dai punteggi EODHD.
                </small>
              )}
            </>
          )}
          {(counts.length > 0 || conflicts.length > 0) && (
            <small>Controlla manualmente la classe azionaria e gli eventuali ADR.</small>
          )}
          {items.map((item) => {
            const { code } = item
            const data = results[code]
            const pending = data === undefined && batch.some((entry) => entry.code === code)
            return (
              <details key={code}>
                <summary>
                  <b>{code}</b>
                  <span className="coverage-name">{item.name}</span>
                  <span>{status(item, data, pending)}</span>
                  {data && !conflicts.includes(code) && (
                    <span className="coverage-score" title="Moduli con dati">
                      {available(data).filter(Boolean).length}/{modules.length}
                    </span>
                  )}
                  <ChevronDown size={16} aria-hidden />
                </summary>
                <div className="coverage-detail">
                  <strong>
                    {code} · {item.name}
                  </strong>
                  {data ? (
                    <CoverageMetrics item={item} data={data} />
                  ) : (
                    <small>
                      {pending
                        ? 'Verifica in corso…'
                        : data === null
                          ? 'Richiesta non riuscita per questo codice.'
                          : 'Verifica non completata.'}
                    </small>
                  )}
                  <div className="coverage-retry">
                    {data && <small>Verifica: {clock.format(data.checkedAt)} Roma</small>}
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy || blocked}
                      onClick={() => run(item)}
                    >
                      <RotateCcw aria-hidden /> Riprova {code}
                    </button>
                  </div>
                </div>
              </details>
            )
          })}
        </>
      )}
    </section>
  )
}
