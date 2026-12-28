import { useState } from 'react'
import type { EuropeanBoard } from './europe'
import { hasCloses } from './europeCoverage'
import { importMilanReferences, maxMilanMiB, maxMilanRows, milanFileName } from './milanReference'

type Props = { board: EuropeanBoard; apply: (updated: EuropeanBoard) => void }

export function MilanReferenceUpload({ board, apply }: Props) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ board: EuropeanBoard; message: string; error?: boolean }>()
  if (board.exchange !== 'MI') return null
  const pairs = board.rows.filter(hasCloses).length

  async function load(files: File[]) {
    setBusy(true)
    setResult(undefined)
    try {
      const { board: updated, added } = await importMilanReferences(board, files)
      if (added) apply(updated)
      setResult({ board: updated, message: `Nuove coppie di riferimenti NextHistory: ${added}.` })
    } catch (e) {
      setResult({ board, message: (e as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <details>
      <summary>Importa riferimenti NextHistory · Milano</summary>
      <small>
        Dopo la chiusura estrai dagli ZIP autorizzati i due CSV di NextHistory Cash, tabella 10b. Seleziona
        insieme {milanFileName(board.date)} e {milanFileName(board.prior)}. Lettura locale, senza invio né
        salvataggio. Aggiornando il listino perderai l’importazione.
      </small>
      <small>
        UTF-8, intestazione originale, separatore punto e virgola, decimali con punto, senza virgolette.
        Massimo {maxMilanMiB} MiB e {maxMilanRows.toLocaleString('it-IT')} righe dati per file.
      </small>
      <small>
        Solo ClosingPrice in EUR per entrambe le sedute, stesso identificativo e ISIN univoco sul segmento
        confermato (MTAA, EXGM o BGEM). Esclusi duplicati e conflitti. Scambi e riferimenti esistenti restano
        invariati.
      </small>
      <div className="euro-actions">
        <label>
          Due CSV BRED_LST_MTA
          <input
            type="file"
            accept=".csv"
            multiple
            disabled={busy}
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              if (files.length) void load(files)
            }}
          />
        </label>
      </div>
      <small role="status">
        {busy
          ? 'Verifica locale in corso… '
          : result?.board === board && !result.error && result.message + ' '}
        Due chiusure: {pairs}/{board.rows.length}. Senza coppia: {board.rows.length - pairs}.
      </small>
      {result?.board === board && result.error && (
        <small role="alert" className="amber">
          {result.message}
        </small>
      )}
    </details>
  )
}
