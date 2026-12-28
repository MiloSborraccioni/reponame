import { useState, useEffect, useEffectEvent, useRef } from 'react'
import { Cloud, CloudCheck, CloudOff, History, RefreshCw } from 'lucide-react'
import { type Book } from './book'
import { storageKey, readArchive } from './opening'
import { withArchiveLock } from './archiveWrite'
import {
  anchor,
  remember,
  direction,
  download,
  versionDiff,
  upload,
  backupKey,
  digest,
  listVersions,
  type Version,
} from './vault'

const stamp = (v: Version) =>
  new Date(v.saved).toLocaleString('it-IT', {
    dateStyle: 'short',
    timeStyle: 'medium',
    timeZone: 'Europe/Rome',
  }) + ' Roma'
type Action = 'auto' | 'inspect' | 'publish' | 'restore' | 'undo'
export function useVault(book: Book, available: boolean, safeToPull: boolean, replace: (next: Book) => void) {
  const [linked, link] = useState(() => !!anchor())
  const [busy, setBusy] = useState(false)
  const [versions, show] = useState<Version[]>()
  const [message, report] = useState('')
  const [attention, warn] = useState(false)
  const current = useRef({ book, available, safeToPull })
  current.current = { book, available, safeToPull }
  const lock = useRef(false)
  const active = available && linked && !book.demo
  async function run(action: Action, v?: Version) {
    if (!available || lock.current) return
    lock.current = true
    setBusy(true)
    const automatic = action === 'auto'
    try {
      const base = anchor()
      if (automatic && (!base || !active)) return
      const raw = JSON.stringify(book)
      const id = await digest(raw)
      const list = await listVersions()
      const head = list[0]
      show(list)
      const route = direction(base, head, id)
      const guard = () => {
        const stored = localStorage.getItem(storageKey)
        if (
          !current.current.available ||
          current.current.book !== book ||
          (stored !== raw && !(book.demo && stored === null)) ||
          JSON.stringify(anchor()) !== JSON.stringify(base)
        )
          throw Error('La copia locale è cambiata. Ricarica prima di continuare.')
      }
      const accept = (saved: Version, hash: string) => {
        remember({
          vault: saved.vault,
          revision: saved.revision,
          digest: hash,
        })
        link(true)
        report(`Allineato · v${saved.revision} · ${stamp(saved)}`)
        warn(false)
      }
      if (action === 'inspect' || automatic) {
        if (route === 'unlinked' || route === 'conflict') {
          warn(true)
          report(
            route === 'conflict'
              ? 'Modifiche diverse sui due dispositivi. Scegli quale copia usare.'
              : 'Archivio diverso o non disponibile. Sincronizzazione sospesa.',
          )
          return
        }
        if (route === 'current' && head) {
          guard()
          accept(head, id)
          return
        }
        if (!automatic) {
          report(
            head
              ? 'Confronta i dati e scegli la copia da usare.'
              : 'Nessuna copia online. Puoi iniziare da questo dispositivo.',
          )
          warn(false)
          return
        }
      }
      if (action === 'publish' || (automatic && route === 'upload')) {
        if (book.demo) return
        // Never overwrite a revision that appeared after the user viewed the list.
        if (!automatic && (v?.revision !== head?.revision || v?.vault !== head?.vault))
          throw Error('Nuova versione disponibile: controllala prima di proseguire.')
        if (
          !automatic &&
          !window.confirm(
            'Salvare posizioni, storico, contabilità e tesi nel database privato e attivare la sincronizzazione su questo dispositivo?',
          )
        )
          return
        guard()
        const saved = await upload(raw, head)
        show([saved, ...list].slice(0, 30))
        await withArchiveLock(storageKey, () => {
          // Another local edit during upload is a pending change, not the saved base.
          if (JSON.stringify(anchor()) !== JSON.stringify(base))
            throw Error('Stato di sincronizzazione cambiato. Controlla le copie.')
          accept(saved, id)
        })
        return
      }
      if (automatic && (!current.current.safeToPull || document.hidden)) {
        report('Nuova versione · torna alla Panoramica per riceverla')
        return
      }
      const chosen = automatic ? head : v
      if (action !== 'undo' && (!chosen || !head || chosen.vault !== head.vault)) return
      const incoming =
        action === 'undo' ? readArchive(localStorage.getItem(backupKey) ?? '') : await download(chosen!)
      const next = JSON.stringify(incoming)
      const hash = await digest(next)
      if (
        !automatic &&
        !window.confirm(
          `Usare ${incoming.stocks.length} posizioni e ${incoming.trades.length} operazioni al posto della copia locale? Salverò quella attuale prima della sostituzione. ${action === 'undo' || chosen?.revision !== head?.revision ? 'La sincronizzazione verrà sospesa.' : 'La sincronizzazione verrà attivata.'}`,
        )
      )
        return
      await withArchiveLock(storageKey, () => {
        guard()
        if (automatic && (!current.current.safeToPull || document.hidden)) return
        if (raw !== next) {
          localStorage.setItem(backupKey, raw)
          // A failed write must never leave a new base associated with an old book.
          remember(null)
          link(false)
          localStorage.setItem(storageKey, next)
          replace(incoming)
        }
        if (action !== 'undo' && chosen?.revision === head?.revision && head) accept(head, hash)
        else {
          remember(null)
          link(false)
          report('Copia locale ripristinata. Sincronizzazione sospesa: controlla prima di salvare online.')
          warn(false)
        }
      })
    } catch (err) {
      warn(true)
      report(
        err instanceof Error && err.constructor === Error
          ? err.message
          : 'Sincronizzazione non riuscita. Verifica rete, spazio disponibile e versione locale.',
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const sync = useEffectEvent(() => {
    if (!document.hidden && navigator.onLine) void run('auto')
  })
  useEffect(() => {
    if (!active) return
    const kickoff = setTimeout(sync, 700)
    const timer = setInterval(sync, 45000)
    window.addEventListener('online', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearTimeout(kickoff)
      clearInterval(timer)
      window.removeEventListener('online', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [active, book, safeToPull])
  function pause() {
    remember(null)
    link(false)
    report('Sincronizzazione disattivata qui. Le copie online restano disponibili.')
    warn(false)
  }
  return {
    available,
    active,
    busy,
    attention,
    message,
    versions,
    run,
    pause,
    linked,
  }
}
function VersionPreview({ book, version }: { book: Book; version: Version }) {
  const [copy, set] = useState<Book>()
  const [state, report] = useState('')
  const diff = copy && versionDiff(book, copy)
  return (
    <div>
      <button
        className="secondary"
        disabled={state === 'Lettura…'}
        onClick={async () => {
          set(undefined)
          report('Lettura…')
          try {
            set(await download(version))
            report('')
          } catch {
            report('Copia non disponibile o non valida. Aggiorna l’elenco.')
          }
        }}
      >
        Confronta v{version.revision} senza ripristinare
      </button>
      <small role="status">{state}</small>
      {diff &&
        (diff.identical ? (
          <p>Le copie coincidono.</p>
        ) : (
          <>
            <small>
              Dispositivo → v{version.revision} · operazioni {book.trades.length} → {copy!.trades.length}
            </small>
            <small>
              Entrano: {diff.added.join(', ') || '—'} · Escono: {diff.removed.join(', ') || '—'}
            </small>
            <small>Posizioni modificate: {diff.changed.join(', ') || '—'}</small>
            <small>Altre sezioni diverse: {diff.sections.join(', ') || '—'}</small>
          </>
        ))}
    </div>
  )
}

export function VaultDesk({ vault, book }: { vault: ReturnType<typeof useVault>; book: Book }) {
  const { available, active, busy, attention, message, versions, run, pause, linked } = vault
  const head = versions?.[0]
  const [revision, select] = useState<number>()
  const selected = versions?.find((v) => v.revision === revision) ?? head
  if (!available) return <p>Archivio locale. Sincronizzazione disponibile dalla web app privata online.</p>
  return (
    <section className="vault-desk panel pad">
      <h2>{active ? <CloudCheck /> : <Cloud />} Archivio privato</h2>
      <p>
        Questo dispositivo · {book.stocks.length} posizioni · {book.trades.length} operazioni
        {book.demo ? ' · Demo' : ''}
      </p>
      <p>
        Collega Mac e iPhone allo stesso account. Le modifiche salvate generano fino a 30 versioni online. In
        Panoramica le nuove versioni arrivano automaticamente; due modifiche concorrenti richiedono una
        scelta. La demo non viene caricata.
      </p>
      <div className="vault-controls">
        <button disabled={busy} className="secondary" onClick={() => run('inspect')}>
          <RefreshCw />
          Controlla le copie
        </button>
        {linked && (
          <button disabled={busy} className="secondary" onClick={pause}>
            <CloudOff />
            Scollega dispositivo
          </button>
        )}
      </div>
      <p role="status" className={attention ? 'amber' : ''}>
        {busy ? 'Verifica in corso…' : message}
      </p>
      {versions && (
        <>
          {head && (
            <div className="vault-history">
              <label>
                <History />
                Versioni salvate
                <select
                  aria-label="Versioni salvate"
                  value={selected?.revision}
                  onChange={(e) => select(Number(e.target.value))}
                >
                  {versions.map((v) => (
                    <option key={v.revision} value={v.revision}>
                      v{v.revision} · {stamp(v)}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                {selected?.positions} posizioni · {selected?.transactions} operazioni
              </p>
            </div>
          )}
          {selected && (
            <VersionPreview key={`${selected.vault}:${selected.revision}`} book={book} version={selected} />
          )}
          <div className="vault-controls">
            {selected && (
              <button className="secondary" disabled={busy} onClick={() => run('restore', selected)}>
                Usa v{selected.revision} qui
              </button>
            )}
            {!book.demo && (
              <button disabled={busy} className="primary" onClick={() => run('publish', head)}>
                Salva copia locale online
              </button>
            )}
          </div>
        </>
      )}
      {localStorage.getItem(backupKey) && (
        <button disabled={busy} className="text-button" onClick={() => run('undo')}>
          Recupera copia precedente del dispositivo
        </button>
      )}
    </section>
  )
}
