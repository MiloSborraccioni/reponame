import { useState, type MouseEvent } from 'react'
import { ArrowUpRight, ChartCandlestick, LogIn } from 'lucide-react'
import { layoutAddress, layoutKey, savedLayout, tradingView } from './tradingView'

function compactWindow(event: MouseEvent<HTMLAnchorElement>) {
  // Keep native link handling on touch devices and for modified clicks.
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !window.matchMedia('(min-width: 960px) and (pointer: fine)').matches
  )
    return
  event.preventDefault()
  window.open(
    event.currentTarget.href,
    '_blank',
    'popup,noopener,noreferrer,width=900,height=720,resizable=yes,scrollbars=yes',
  )
}

export function TradingViewProfile() {
  const [layout, setLayout] = useState(savedLayout)
  const [draft, edit] = useState(layout)
  const [error, report] = useState('')
  const url = layout || `${tradingView}/chart/`
  const login = `${new URL(url).origin}/accounts/signin/`
  const external = { target: '_blank', rel: 'noopener noreferrer' }

  function save(value: string) {
    const address = layoutAddress(value)
    if (value && !address) {
      report('Usa l’indirizzo completo del layout, per esempio https://it.tradingview.com/chart/AbCd1234/.')
      return
    }
    try {
      if (address) localStorage.setItem(layoutKey, address)
      else localStorage.removeItem(layoutKey)
    } catch {
      report('Memoria locale non disponibile. Il collegamento non è stato modificato.')
      return
    }
    report('')
    setLayout(address)
    edit(address)
  }

  return (
    <section className="panel tv-profile" aria-label="Il mio TradingView">
      <div>
        <h2>
          <ChartCandlestick size={19} /> Il mio TradingView
        </h2>
        <p>
          Usa il tuo profilo, gli indicatori e gli script Pine sul sito ufficiale. Meridian non vede le tue
          credenziali.
        </p>
      </div>
      <div className="tv-actions">
        <a className="primary" href={url} onClick={compactWindow} {...external}>
          {layout ? 'Apri il mio layout' : 'Apri Supergrafici'} <ArrowUpRight size={17} />
        </a>
        <a href={login} {...external}>
          <LogIn size={16} /> Accedi su TradingView
        </a>
        <a className="tv-tab" href={url} {...external}>
          Apri in una scheda ↗
        </a>
      </div>
      <details>
        <summary>{layout ? 'Layout salvato · Modifica' : 'Collega il tuo layout'}</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (draft.trim()) save(draft)
          }}
        >
          <p>
            Apri il layout salvato su TradingView e copia l’indirizzo dalla barra del browser. Non serve
            attivare la condivisione. Il collegamento resta solo su questo dispositivo e si apre senza
            cambiare titolo o intervallo.
          </p>
          <input
            type="url"
            aria-label="Indirizzo del layout TradingView"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://it.tradingview.com/chart/…"
            value={draft}
            maxLength={2048}
            onChange={(e) => {
              edit(e.target.value)
              report('')
            }}
          />
          <div>
            <button className="secondary" disabled={!draft.trim() || draft === layout}>
              Salva layout
            </button>
            {layout && (
              <button type="button" className="text-button" onClick={() => save('')}>
                Rimuovi collegamento
              </button>
            )}
          </div>
          {error && <small role="alert">{error}</small>}
          {layout && !error && draft === layout && (
            <small role="status">Collegamento salvato. Il layout originale rimane su TradingView.</small>
          )}
        </form>
      </details>
    </section>
  )
}
