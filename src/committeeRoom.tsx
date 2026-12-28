import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Layers, Send } from 'lucide-react'
import { analystModel } from './analystModel'
import { mandates, order, positions, sources, tokenCap, type Packet, type Role } from './committeeProtocol'
import { runPanel, usageSummary, type Result, type Usage } from './committeeRun'
import {
  archiveTarget,
  deleteResearch,
  loadResearch,
  saveResearch,
  type SavedResearch,
} from './committeeArchive'

function LocalResearch({
  snapshot,
  dossier,
  disabled,
  rows,
  attempts,
  restore,
}: {
  snapshot?: Packet
  dossier: string
  disabled: boolean
  rows: Result[]
  attempts: Usage[]
  restore: (research: SavedResearch) => void
}) {
  const [target, setTarget] = useState<Awaited<ReturnType<typeof archiveTarget>>>()
  const [notice, notify] = useState('')
  useEffect(() => {
    if (!snapshot) return
    let current = true
    archiveTarget(snapshot, dossier)
      .then((value) => {
        if (current) setTarget(value)
      })
      .catch(() => {
        if (current) notify('Archivio non disponibile in questo browser.')
      })
    return () => {
      current = false
    }
  }, [snapshot, dossier])
  function act(action: 'save' | 'load' | 'remove' | 'clear') {
    if (disabled && action !== 'clear') return
    try {
      if (action === 'clear') {
        if (
          !window.confirm('Eliminare tutte le copie locali del comitato, incluse quelle degli altri dossier?')
        )
          return
        deleteResearch(localStorage)
        notify('Archivio eliminato. Le risposte aperte restano in memoria.')
      } else if (target && action === 'remove') {
        deleteResearch(localStorage, target)
        notify('Copia eliminata. Le risposte aperte restano in memoria.')
      } else if (target && action === 'load') {
        const data = loadResearch(localStorage, target)
        if (!data) return notify('Nessuna copia valida per questi dati esatti.')
        restore(data)
      } else if (target && action === 'save') {
        const agreed = window.confirm(
          `Salvare ${rows.length} pareri, consumi e impronta dei dati in chiaro nel browser? Chi usa questo profilo può leggerli. Sostituisce la copia per questi dati.`,
        )
        if (!agreed) return
        notify(
          saveResearch(localStorage, target, agreed, rows, attempts)
            ? 'Copia salvata in questo browser.'
            : 'Copia non salvata: dati non validi.',
        )
      }
    } catch {
      notify('Archivio non accessibile. Verifica permessi e spazio del browser.')
    }
  }
  return (
    <details>
      <summary>Archivio locale · Nessun invio</summary>
      <div className="cr-body">
        <small>
          Solo su conferma: pareri anche parziali, modello, data, consumi e impronta dei dati. Nessuna copia
          dell’anteprima. I pareri possono contenere informazioni private e restano leggibili nel browser fino
          alla cancellazione.
        </small>
        {!snapshot ? (
          <small>Prepara l’anteprima per riaprire una copia con gli stessi dati.</small>
        ) : (
          <>
            {rows.length ? (
              <button
                type="button"
                className="secondary"
                disabled={disabled || !target}
                onClick={() => act('save')}
              >
                Salva copia locale · {rows.length}/10
              </button>
            ) : (
              <button
                type="button"
                className="secondary"
                disabled={disabled || !target}
                onClick={() => act('load')}
              >
                Ricarica pareri per questa anteprima
              </button>
            )}
            <button
              type="button"
              className="text-button"
              disabled={disabled || !target}
              onClick={() => act('remove')}
            >
              Elimina copia per questa anteprima
            </button>
          </>
        )}
        <button type="button" className="text-button" onClick={() => act('clear')}>
          Elimina tutte le copie del comitato
        </button>
        {notice && <small role="status">{notice}</small>}
      </div>
    </details>
  )
}

export function CommitteeRoom({
  packet,
  dossier = '',
  disabled,
  lock,
}: {
  packet: Packet
  dossier?: string
  disabled: boolean
  lock: (busy: boolean) => void
}) {
  // Portfolio weights can tick while a run is in progress. Freeze the reviewed snapshot.
  const [snapshot, freeze] = useState<Packet>()
  const [consent, authorize] = useState(false)
  const [limit, setLimit] = useState(1)
  const [attempts, setAttempts] = useState<Usage[]>([])
  const [rows, setRows] = useState<Result[]>([])
  const [restored, setRestored] = useState<SavedResearch>()
  const [active, inspect] = useState<Role>('research')
  const [stage, update] = useState('')
  const [error, message] = useState('')
  const running = useRef<AbortController | null>(null)
  const room = useRef<HTMLDetailsElement>(null)
  const busy = !!stage
  const evidence = sources(snapshot ?? packet)
  const selected = rows.find((r) => r.role === active)
  const left = order.length - rows.length
  useLayoutEffect(() => {
    const containers: HTMLDetailsElement[] = []
    let el: HTMLDetailsElement | null = room.current
    while (el) {
      containers.push(el)
      el = el.parentElement?.closest('details') ?? null
    }
    const stopOnClose = () => {
      if (containers.some((node) => !node.open)) {
        authorize(false)
        running.current?.abort()
      }
    }
    containers.forEach((node) => node.addEventListener('toggle', stopOnClose))
    return () => containers.forEach((node) => node.removeEventListener('toggle', stopOnClose))
  }, [])
  useLayoutEffect(
    () => () => {
      if (running.current) {
        running.current.abort()
        running.current = null
        lock(false)
      }
    },
    [lock],
  )

  async function start() {
    if (running.current || disabled || !snapshot || !consent || !left) return
    const controller = new AbortController()
    running.current = controller
    lock(true)
    authorize(false)
    setLimit(1)
    message('')
    try {
      const results = await runPanel(
        snapshot,
        rows,
        limit,
        controller.signal,
        (results, role, waiting) => {
          setRows(results)
          update(`${waiting ? 'Pausa per limite API · poi' : 'In corso'} · ${mandates[role][0]}`)
          inspect(results.at(-1)?.role ?? role)
        },
        (usage) => {
          if (running.current === controller) setAttempts((previous) => [...previous, usage])
        },
      )
      if (running.current === controller) {
        setRows(results)
        inspect(results.at(-1)!.role)
      }
    } catch (e) {
      if (running.current === controller)
        message(
          controller.signal.aborted
            ? 'Sequenza interrotta.'
            : e instanceof Error && e.constructor === Error
              ? e.message
              : 'Servizio non disponibile.',
        )
    } finally {
      if (running.current === controller) {
        update('')
        running.current = null
        lock(false)
      }
    }
  }

  return (
    <details className="cr-room" ref={room}>
      <summary>
        <Layers size={17} /> Comitato esteso · {rows.length ? `${rows.length}/10` : '10 passaggi'}
      </summary>
      <div className="cr-body">
        <small>
          OpenAI · {analystModel.name}. Otto richieste indipendenti sugli stessi dati. Il CIO riceve anche gli
          otto pareri; il comitato li rilegge con il CIO. Un solo modello, non dieci fonti indipendenti.
        </small>
        <div className="cr-desks" role="group" aria-label="Esplora i mandati e i pareri">
          {order.map((role, i) => (
            <button type="button" key={role} aria-pressed={active === role} onClick={() => inspect(role)}>
              <span>
                {String(i + 1).padStart(2, '0')} {rows[i] ? '✓' : busy && i === rows.length ? '…' : ''}
              </span>
              {mandates[role][0]}
            </button>
          ))}
        </div>
        <div role="status">
          {rows.length}/10 ·{' '}
          {stage ||
            (!left
              ? 'Sintesi pronta'
              : rows.length
                ? 'In pausa · Riprendi con un nuovo consenso'
                : 'Nessuna risposta')}
          {attempts.length > 0 && <small>{usageSummary(attempts)}</small>}
          {restored && (
            <small>
              Copia locale · {restored.rows.length} pareri del{' '}
              {new Date(restored.saved).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} (Roma). Consumi
              storici inclusi. Nessun invio per la riapertura.
            </small>
          )}
        </div>
        {rows.length > 1 && (
          <div>
            <b>Letture degli specialisti</b>
            {positions.map((p) => {
              const names = rows
                .slice(0, 8)
                .filter((r) => r.opinion.position === p)
                .map((r) => mandates[r.role][0])
              return names.length ? (
                <small key={p}>
                  {p} · {names.join(', ')}
                </small>
              ) : null
            })}
          </div>
        )}
        <article>
          <strong>
            {mandates[active][0]} {selected && `· ${selected.opinion.position}`}
          </strong>
          {selected ? (
            <>
              <p>{selected.opinion.finding}</p>
              <p>
                <b>Obiezione · </b>
                {selected.opinion.objection}
              </p>
              <p>
                <b>Test · </b>
                {selected.opinion.test}
              </p>
              <small>
                [{selected.opinion.source}] {evidence[selected.opinion.source]}
              </small>
              <small>{selected.model} · Riferimento presente, interpretazione da verificare.</small>
            </>
          ) : (
            <p>{mandates[active][1]}</p>
          )}
        </article>
        {!busy && (
          <LocalResearch
            key={`${!!snapshot}-${rows.length}`}
            snapshot={snapshot}
            dossier={dossier}
            disabled={disabled}
            rows={rows}
            attempts={attempts}
            restore={(data) => {
              authorize(false)
              setLimit(1)
              message('')
              setRows(data.rows)
              setAttempts(data.attempts)
              inspect(data.rows.at(-1)!.role)
              setRestored(data)
            }}
          />
        )}
        {!snapshot ? (
          <button
            type="button"
            className="secondary"
            disabled={disabled || !Object.keys(evidence).length}
            onClick={() => freeze(packet)}
          >
            Prepara anteprima · Scegli il limite
          </button>
        ) : (
          <>
            <details open={!rows.length && !busy}>
              <summary>Dati fissati per la sessione</summary>
              <pre tabIndex={0}>
                {snapshot.scope === 'thesis' ? snapshot.input : `${snapshot.question}\n\n${snapshot.context}`}
              </pre>
            </details>
            {error && (
              <small role="alert" className="amber">
                {error} Nessun nuovo tentativo automatico. L’ultimo invio potrebbe essere addebitato.
              </small>
            )}
            {busy ? (
              <button className="secondary" type="button" onClick={() => running.current?.abort()}>
                Interrompi la sequenza
              </button>
            ) : (
              <>
                {!!left && (
                  <>
                    <label>
                      Limite per questa autorizzazione
                      <select
                        value={limit}
                        disabled={disabled}
                        onChange={(e) => {
                          authorize(false)
                          setLimit(Number(e.target.value))
                        }}
                      >
                        {order.slice(rows.length).map((role, i) => (
                          <option value={i + 1} key={role}>
                            {i === 0 ? '1 invio' : `${i + 1} invii fino a`} · {mandates[role][0]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <small>
                      {limit === 1 ? 'Una richiesta a pagamento' : `Fino a ${limit} richieste a pagamento`},
                      massimo {limit * tokenCap} token in uscita per questa autorizzazione, ragionamento
                      incluso. Anche i dati ripetuti incidono sul costo. Store: false non garantisce
                      conservazione zero. Chiudi il comitato per fermare gli invii successivi. Solo «Salva
                      copia locale» conserva i pareri oltre questa sessione.
                    </small>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={consent}
                        disabled={disabled}
                        onChange={(e) => authorize(e.target.checked)}
                      />
                      Autorizzo {limit === 1 ? 'un invio' : `${limit} invii`} a OpenAI sui dati mostrati e il
                      riuso dei pareri per CIO e sintesi.
                    </label>
                    <button
                      className="secondary"
                      type="button"
                      disabled={disabled || !consent}
                      onClick={start}
                    >
                      <Send size={15} />
                      {rows.length ? 'Riprendi' : 'Avvia'} · {limit === 1 ? '1 invio' : `${limit} invii`}
                    </button>
                  </>
                )}
                <button
                  className="text-button"
                  type="button"
                  onClick={() => {
                    freeze(undefined)
                    setRows([])
                    setRestored(undefined)
                    setAttempts([])
                    setLimit(1)
                    authorize(false)
                    message('')
                    inspect('research')
                  }}
                >
                  Chiudi sessione · Mantieni le copie locali
                </button>
              </>
            )}
          </>
        )}
      </div>
    </details>
  )
}
