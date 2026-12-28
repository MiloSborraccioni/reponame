import { useState } from 'react'
import { Copy, Download, ExternalLink, Library } from 'lucide-react'
import {
  calendarRequest,
  coverage,
  factsetRequest,
  trialRequest,
  quotesRequest,
  type Services,
} from './procurement'
import type { Book } from './book'
import { dateLabel, fmt } from './book'
import { marketData } from './marketData'
import type { Usage } from './priceHistory'
import { saveFile } from './forms'
import './sources.css'

const products = [
  [
    'market',
    'EODHD',
    'https://eodhd.com/commercial-pricing',
    'Prezzi e Radar',
    'Prova Commercial Internal Use · Live (Delayed), Fundamentals e Screener. Prezzi azionari differiti di circa 15–20 minuti. Solo questo connettore aggiorna il portafoglio: fino a 15 posizioni, ogni 15 minuti con app aperta, a cambio fisso. Chiedi conferma del supplemento server.',
    'Mercati → Quotazioni · conferma codici, sedi e valute',
    'EODHD_API_TOKEN',
    'Piani aziendali e prova',
  ],
  [
    'institutional',
    'FactSet',
    'https://developer.factset.com/contact',
    'Revisioni e liquidità',
    'Per confrontare il consenso a 30/90 giorni e stimare la liquidità, prova Real-Time Quotes v4 per individuare il listino, Estimates v2 e Prices v1. Il primo livello è su richiesta: non rivaluta automaticamente il portafoglio. Fai quotare il tempo reale a parte.',
    'Mercati → Titoli',
    'FACTSET_USERNAME_SERIAL · FACTSET_API_KEY',
    'Contatta FactSet',
  ],
  [
    'lseg',
    'LSEG Data Platform',
    'https://www.lseg.com/en/data-analytics/contact-sales',
    'Segmenti e azionisti',
    'Chiedi una prova DataGrid via server, non il solo Workspace. Fundamentals, segmenti, I/B/E/S FY1 e FY2, Ownership, Insiders e chiusure con RIC. Verifica copertura europea e accesso all’endpoint beta per ISIN. Interrogazione manuale, non aggiorna il portafoglio.',
    'Mercati → Titoli',
    'LSEG_CLIENT_ID · LSEG_CLIENT_SECRET',
    'Richiedi prova e preventivo',
  ],
  [
    'calendar',
    'Trading Economics',
    'https://billing.tradingeconomics.com/contact/',
    'Sorprese macro',
    'Economic Calendar via REST per uso aziendale interno, con consenso, effettivo, precedente e revisioni. Non serve lo streaming. Chiedi conferma scritta dei diritti per applicazione privata.',
    'Macro',
    'TRADING_ECONOMICS_API_KEY',
    'Contatta vendite · API Access',
  ],
  [
    'ai',
    'OpenAI API',
    'https://platform.openai.com/settings/organization/billing/overview',
    'Analista AI',
    'Progetto API con fatturazione e accesso a GPT-6.3 Astra. Il briefing locale resta gratuito. I risultati commerciali non vengono aggiunti automaticamente al contesto.',
    'Analista',
    'OPENAI_API_KEY oppure OPENAI_KEY (ne basta una)',
    'Fatturazione API',
  ],
] as const

const letters: Partial<Record<keyof Services, string>> = {
  market: quotesRequest,
  lseg: trialRequest,
  calendar: calendarRequest,
  institutional: factsetRequest,
}

function Letter({ text, provider }: { text: string; provider: string }) {
  const [status, note] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      note('Richiesta copiata. Incollala nel modulo del fornitore.')
    } catch {
      note('Apri il testo e copialo manualmente oppure scaricalo.')
    }
  }
  return (
    <>
      <div className="letter-actions">
        <button className="secondary" onClick={copy}>
          <Copy size={15} />
          Copia richiesta
        </button>
        <button className="secondary" onClick={() => saveFile(`meridian-${provider}-trial.txt`, text)}>
          <Download size={15} />
          Scarica
        </button>
      </div>
      {status && <small role="status">{status}</small>}
      <details>
        <summary>Leggi il testo · nessun titolo incluso</summary>
        <p style={{ whiteSpace: 'pre-line' }} lang="en">
          {text}
        </p>
      </details>
    </>
  )
}

function CheckEod({ explore }: { explore: () => void }) {
  const [result, set] = useState<Usage>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  async function check() {
    wait(true)
    set(undefined)
    warn('')
    try {
      set(await marketData<Usage>({ action: 'usage' }))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="letter-actions">
        <button className="secondary" disabled={busy} onClick={check}>
          {busy ? 'Verifica…' : 'Verifica EODHD'}
        </button>
        <button className="primary" onClick={explore}>
          Apri Radar
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div role="status">
          <strong className="green">EODHD risponde</strong> · {fmt(result.used, 0)} / {fmt(result.limit, 0)}{' '}
          chiamate
          <small>
            Intero account ·{' '}
            {result.date ? `contatore del ${dateLabel(result.date)} (UTC)` : 'data non indicata'}. La verifica
            non conferma la copertura dei singoli titoli.
          </small>
        </div>
      )}
      <small>
        La verifica legge solo i consumi, senza inviare titoli. Licenza personale per investimenti propri; per
        la holding occorrono diritti aziendali.
      </small>
    </>
  )
}

export function Sources({
  book,
  services,
  explore,
}: {
  book: Book
  services: Services
  explore: () => void
}) {
  const [preview, setPreview] = useState(false)
  const [index, select] = useState(0)
  const [key, name, url, , text, where, keys, cta] = products[index]
  const request = letters[key]
  const { count, csv } = coverage(book)
  return (
    <>
      <section className="panel pad source-plan">
        <div className="panel-title">
          <h2>
            <Library size={18} />
            Dati Premium
          </h2>
          <small>Uso interno · web privata</small>
        </div>
        <small>Scegli l’obiettivo. Verifica i singoli listini prima di acquistare più abbonamenti.</small>
        <div className="providers" role="group" aria-label="Servizio">
          {products.map(([id, title, , need], i) => (
            <button key={id} aria-pressed={i === index} onClick={() => select(i)}>
              <small>{need}</small>
              <b>{title}</b>
            </button>
          ))}
        </div>
        <div className="panel-title">
          <h2>{name}</h2>
          <small className={services[key] ? 'green' : ''}>
            {services[key] ? 'Credenziali presenti' : 'Non configurato'}
          </small>
        </div>
        {key === 'market' && services.market ? <CheckEod explore={explore} /> : <p>{text}</p>}
        <a className="vendor-link" href={url} rel="noreferrer" target="_blank">
          {cta}
          <ExternalLink size={15} />
        </a>
        {key === 'calendar' && (
          <a href="https://tradingeconomics.com/api/pricing.aspx" target="_blank" rel="noreferrer">
            Piani e condizioni della prova
          </a>
        )}
        {key === 'ai' && (
          <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
            Chiavi del progetto API
          </a>
        )}
        {request && <Letter key={key} text={request} provider={key === 'market' ? 'eodhd' : key} />}
        <small>{where}</small>
        <details>
          <summary>Configurazione dopo l’acquisto</summary>
          <p>
            Inserisci le credenziali solo in{' '}
            <a href="https://cursor.com/dashboard/apps/security/secrets" target="_blank" rel="noreferrer">
              App Secrets
            </a>{' '}
            e riapri Meridian dopo l’aggiornamento. Non inviarle in chat. Verifica i dati con il fornitore.
          </p>
          <code>{keys}</code>
        </details>
      </section>
      {key === 'lseg' && (
        <section className="panel pad source-plan">
          <h2>Verifica copertura LSEG</h2>
          <p>
            La matrice facoltativa per LSEG elenca tutti i titoli con ISIN e listino validi, senza quantità,
            pesi o prezzi. Controllala prima di inviarla. Meridian non spedisce nulla.
          </p>
          <div className="instrument-actions">
            <button className="secondary" disabled={!count} onClick={() => setPreview(!preview)}>
              {preview ? 'Nascondi' : 'Verifica'} elenco ISIN
            </button>
          </div>
          <small>
            {book.demo
              ? 'Importa le posizioni per creare la matrice. I titoli demo sono esclusi.'
              : `${count} di ${book.stocks.length} posizioni incluse. Completa gli ISIN mancanti in Titoli.`}
          </small>
          {preview && count > 0 && (
            <div className="source-public">
              <pre>{csv}</pre>
              <button className="secondary" onClick={() => saveFile('meridian-copertura.csv', csv)}>
                <Download size={16} />
                Scarica matrice CSV
              </button>
            </div>
          )}
        </section>
      )}
      <section className="panel pad source-plan">
        <h2>Senza abbonamento</h2>
        <p>
          Macro · BCE, Fed, Tesoro USA ed Eurostat. Titoli · emittenti GLEIF e posizioni nette corte
          pubblicate dalla Consob (file Excel originale). Il portafoglio, gli scenari e il diario restano
          locali.
        </p>
        <h2>Da rinviare</h2>
        <p>
          S&amp;P Global Securities Finance per prestito titoli e trascrizioni S&amp;P Global per le
          conference call, Reuters per le notizie: non collegati. Valutali solo dopo la prova, con licenze
          dedicate.
        </p>
      </section>
    </>
  )
}
