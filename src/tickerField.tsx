import { useEffect, useId, useState } from 'react'
import type { Equity } from '../server/directory'
import { directoryCode } from './listingSearch'
import { validCode, venues } from './market'
import './tickerField.css'

type Props = {
  label: string
  value: string
  list: string
  disabled: boolean
  change: (text: string) => void
}

// Keep typeahead on Meridian. A paid request only follows an explicit action.
export function TickerField({ label, value, list, disabled, change }: Props) {
  const id = useId()
  const [items, setItems] = useState<Equity[]>()
  const [failed, fail] = useState(false)
  const query = value.trim()
  const search = query.length >= 2 && !validCode(query) && /[\p{L}\p{N}]/u.test(query)
  useEffect(() => {
    if (!search) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/directory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: query }),
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        })
        if (!response.ok) throw Error()
        const { items } = await response.json()
        if (!controller.signal.aborted) setItems(items.filter(directoryCode).slice(0, 6))
      } catch {
        if (!controller.signal.aborted) fail(true)
      }
    }, 180)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, search])
  return (
    <div className="ticker-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        disabled={disabled}
        value={value}
        list={search ? undefined : list}
        autoComplete="off"
        spellCheck={false}
        placeholder="Nome, ticker o ISIN"
        maxLength={80}
        onChange={(e) => {
          const next = e.target.value.toUpperCase()
          if (next.trim() !== query) {
            setItems(undefined)
            fail(false)
          }
          change(validCode(next.trim()) ? next.trim() : next)
        }}
      />
      {search && (
        <div className="ticker-matches" aria-live="polite">
          <small>
            {failed
              ? 'Catalogo non disponibile. Inserisci il ticker completo.'
              : !items
                ? 'Ricerca nel catalogo…'
                : items.length
                  ? 'Scegli la sede · verifica la copertura su EODHD'
                  : 'Nessuna sede compatibile tra i primi risultati. Prova il ticker completo.'}
          </small>
          {items?.map((item) => {
            const code = directoryCode(item)
            return (
              <button type="button" disabled={disabled} key={code} onClick={() => change(code)}>
                <strong>
                  {code} · {venues[code.split('.')[1] as keyof typeof venues]}
                </strong>
                {item.name}
                <small>
                  {item.currency} · {item.isin || 'ISIN n.d.'}
                </small>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
