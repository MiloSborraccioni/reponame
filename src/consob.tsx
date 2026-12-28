import { useRef, useState } from 'react'
import { Download, ExternalLink, FileSpreadsheet } from 'lucide-react'
import { maxFileSize, readConsob, type Pnc, type Publication } from '../server/consob'
import { AnalystNote } from './analystNote'
import { dateLabel, fmt, today } from './book'
import { validIsin } from './isin'
import './consob.css'

function Disclosures({ items }: { items: Pnc[] }) {
  const [limit, show] = useState(5)
  return (
    <>
      <ul className="pnc-list">
        {items.slice(0, limit).map(({ holder, percent, date }, i) => (
          <li key={i}>
            <div>
              {holder}
              <small>Posizione del {dateLabel(date)}</small>
            </div>
            <b>{fmt(percent)}%</b>
          </li>
        ))}
      </ul>
      {items.length > limit && (
        <button type="button" className="secondary" onClick={() => show(limit + 10)}>
          Mostra altre ({items.length - limit} rimanenti)
        </button>
      )}
    </>
  )
}

export function ConsobResult({ file, isin }: { file: Publication; isin: string }) {
  const group = file.byIsin.get(isin)
  if (!group)
    return (
      <small>
        Nessuna comunicazione per {isin} nel file. Il titolo potrebbe non essere di competenza CONSOB o avere
        un altro ISIN. L’assenza di dati non implica posizioni corte pari a zero.
      </small>
    )
  const { current, below, past } = group
  const total = current.reduce((sum, item) => sum + item.percent, 0)
  const last = below[0]?.date > (past[0]?.date ?? '') ? below[0] : past[0]
  const issuer = (current[0] ?? last).issuer
  return (
    <div className="pnc-result">
      <strong>
        {issuer} · {isin}
      </strong>
      {current.length ? (
        <>
          <div className="pnc-total">
            <span>
              Somma PNC correnti ≥ 0,50% ·{' '}
              {current.length === 1 ? '1 detentore' : `${current.length} detentori`}
            </span>
            <b>{fmt(total)}%</b>
          </div>
          <Disclosures items={current} />
        </>
      ) : (
        <small>
          Solo storico o discese sotto soglia. Nessuna PNC corrente pubblicata ≥ 0,50%: non equivale a zero.
        </small>
      )}
      {below.length > 0 && (
        <details>
          <summary>Discese sotto lo 0,50% · {below.length}</summary>
          <small>
            Ultimo valore reso pubblico a ogni discesa. Non è una stima della posizione attuale né una
            conferma della chiusura. Escluso dalla somma.
          </small>
          <Disclosures items={below} />
        </details>
      )}
      {past.length > 0 && (
        <details>
          <summary>Storico ≥ 0,50% · {past.length}</summary>
          <small>Comunicazioni precedenti, poi modificate. Escluse dalla somma.</small>
          <Disclosures items={past} />
        </details>
      )}
      {current.length > 0 && (
        <AnalystNote
          context={`CONSOB · ${isin} · ${dateLabel(file.published)}`}
          title={
            current.length === 1
              ? 'Una sola PNC pubblica corrente'
              : `La posizione maggiore pesa il ${fmt((current[0].percent / total) * 100, 1)}% delle PNC pubbliche correnti`
          }
          positives={[]}
          risks={[
            `${current[0].holder}: ${fmt(current[0].percent)}% del capitale. Il dato non misura tutte le posizioni corte.`,
          ]}
          watch={
            current.length === 1
              ? 'Se la quota scende sotto lo 0,50%, la PNC esce dalla somma anche senza una chiusura completa.'
              : 'Nel prossimo file distinguere le variazioni dei singoli detentori dai passaggi di soglia.'
          }
        />
      )}
    </div>
  )
}

export function Consob({ isin }: { isin: string }) {
  const picker = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<Publication>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const id = isin.trim().toUpperCase()
  async function open(source: File) {
    setFile(undefined)
    setError('')
    if (source.size > maxFileSize) {
      setError('Il file supera 4 MiB. Scegli l’Excel originale delle PNC.')
      return
    }
    setBusy(true)
    try {
      const data = new Uint8Array(await source.arrayBuffer())
      setFile(readConsob(data, today()))
    } catch {
      setError(
        'File non leggibile. Dalla pagina Fonte CONSOB scarica l’Excel delle PNC e aprilo senza modificarlo.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel pad instrument-panel pnc" aria-label="Posizioni nette corte pubbliche">
      <div className="panel-title">
        <h2>Posizioni nette corte</h2>
        <a href="https://www.consob.it/web/area-pubblica/pnc" target="_blank" rel="noreferrer">
          Fonte CONSOB <ExternalLink size={14} />
        </a>
      </div>
      <small>
        Solo azioni di competenza CONSOB. Ricerca per ISIN esatto, anche NL. Le PNC pubbliche non misurano lo
        short interest complessivo né il prestito titoli.
      </small>
      <div className="instrument-actions">
        <a
          className="secondary"
          href="https://www.consob.it/documents/d/area-pubblica/pncpubbl?download="
          target="_blank"
          rel="noreferrer"
        >
          <Download /> 1. Scarica Excel CONSOB
        </a>
        <button type="button" className="primary" disabled={busy} onClick={() => picker.current?.click()}>
          <FileSpreadsheet />{' '}
          {busy ? 'Lettura in corso…' : file ? '2. Sostituisci file' : '2. Apri file XLSX'}
        </button>
        <input
          hidden
          type="file"
          ref={picker}
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(event) => {
            const source = event.target.files?.[0]
            event.target.value = ''
            if (source) void open(source)
          }}
        />
        {file && (
          <button type="button" className="secondary" onClick={() => setFile(undefined)}>
            Rimuovi dalla vista
          </button>
        )}
      </div>
      <small>
        {file
          ? 'Cambia titolo per consultare lo stesso file. Per aggiornare, scarica e apri un nuovo Excel.'
          : 'Su iPhone salva l’originale in File, poi selezionalo in Download.'}{' '}
        Lettura locale in memoria: né il file né l’ISIN vengono inviati.
      </small>
      {error && (
        <small className="amber" role="alert">
          {error}
        </small>
      )}
      <div role="status" hidden={!file && validIsin(id)}>
        {file && (
          <small className="pnc-date">
            File pubblicato il {dateLabel(file.published)} · {file.byIsin.size} ISIN tra correnti e storico
            {file.published !== today() && ' · Verifica se esiste una versione più recente.'}
          </small>
        )}
        {!validIsin(id) ? (
          <small>Seleziona o inserisci un ISIN valido in Analisi per titolo.</small>
        ) : (
          file && <ConsobResult key={id} file={file} isin={id} />
        )}
      </div>
      <details>
        <summary>Soglie e copertura · pubblicazione dallo 0,50%</summary>
        <p>
          Per ogni detentore la notifica parte dallo 0,10% del capitale dell’emittente, a scatti di 0,10
          punti. La pubblicazione parte dallo 0,50% e include un ultimo valore quando la PNC scende sotto
          questa soglia. La data della posizione è quella in cui ha raggiunto la quota indicata.
        </p>
        <p>
          Le PNC includono i derivati e sottraggono le posizioni lunghe. Alcune possono essere tecniche, ad
          esempio durante aumenti di capitale. La somma riguarda solo le quote pubbliche correnti nell’Excel,
          non tutte le vendite allo scoperto.
        </p>
        <p>
          L’Excel è normalmente pubblicato verso le 16:00 (Roma) nei giorni di mercato aperto. Elaborazione
          informativa di Meridian, non ufficiale. Fa fede la pubblicazione CONSOB.
        </p>
      </details>
    </section>
  )
}
