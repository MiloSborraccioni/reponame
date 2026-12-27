import { useState } from 'react'
import { Download, ExternalLink, Library } from 'lucide-react'
import { calendarRequest, coverage, trialRequest, type Services } from './procurement'
import type { Book } from './book'
import { saveFile } from './forms'
import './sources.css'

const products = [
  [
    'lseg',
    'LSEG Data Platform',
    'https://www.lseg.com/en/data-analytics',
    'Prima scelta · chiedi una prova',
    'DataGrid via server: Fundamentals con segmenti geografici, I/B/E/S Estimates, Ownership, Insiders e chiusure con RIC. Verifica prima la copertura per ISIN. Workspace da solo non garantisce l’accesso.',
    'Mercati → Titoli',
    'LSEG_CLIENT_ID · LSEG_CLIENT_SECRET',
  ],
  [
    'calendar',
    'Trading Economics',
    'https://tradingeconomics.com/api/pricing.aspx',
    'Per le sorprese macro',
    'Economic Calendar via REST per uso aziendale interno, con consenso, effettivo, precedente e revisioni. Non serve lo streaming. Chiedi conferma scritta dei diritti per applicazione privata.',
    'Macro',
    'TRADING_ECONOMICS_API_KEY',
  ],
  [
    'ai',
    'OpenAI API',
    'https://platform.openai.com/api-keys',
    'Solo per le domande AI',
    'Progetto API con fatturazione e accesso a GPT-6.3 Astra. Il briefing locale resta gratuito. I risultati commerciali non vengono aggiunti automaticamente al contesto.',
    'Analista',
    'OPENAI_API_KEY',
  ],
  [
    'institutional',
    'FactSet',
    'https://www.factset.com/contact-us',
    'Alternativa · non duplicare',
    'Real-Time Quotes v4 per la ricerca dei listini e il primo livello. Estimates per revisioni a 30/90 giorni e Prices per liquidità e stress. Anche questi due moduli usano la ricerca listini.',
    'Mercati → Titoli',
    'FACTSET_USERNAME_SERIAL · FACTSET_API_KEY',
  ],
  [
    'market',
    'EODHD',
    'https://eodhd.com/commercial-pricing',
    'Facoltativo',
    'Solo se servono lo screener, i bilanci EODHD, il calendario o l’aggiornamento differito del portafoglio. Verifica la licenza commerciale.',
    'Mercati → Opportunità, Bilanci e Quotazioni',
    'EODHD_API_TOKEN',
  ],
] as const

export function Sources({ book, services }: { book: Book; services: Services }) {
  const [preview, setPreview] = useState(false)
  const { count, csv } = coverage(book)
  return (
    <>
      <section className="panel pad source-plan">
        <div className="panel-title">
          <h2>
            <Library size={18} />
            Dati e licenze
          </h2>
          <small>Uso interno · web privata</small>
        </div>
        <p>
          Puoi iniziare senza abbonamenti. Le credenziali configurate non garantiscono che il contratto
          includa i dati di un titolo.
        </p>
        <div className="source-public">
          <strong>Senza abbonamento</strong>
          <p>
            Macro · BCE, Fed, Tesoro USA ed Eurostat. Titoli · emittenti GLEIF e posizioni nette corte
            pubblicate dalla Consob (apri il file Excel originale). Il portafoglio, gli scenari e il diario
            restano locali.
          </p>
        </div>
        <h2>Prova la copertura prima di firmare</h2>
        <p>
          Scarica le richieste di prova. La matrice facoltativa per LSEG elenca tutti i titoli con ISIN e
          listino validi, senza quantità, pesi o prezzi. Controllala prima di inviarla. Meridian non spedisce
          nulla.
        </p>
        <div className="instrument-actions">
          <button className="primary" onClick={() => saveFile('meridian-lseg-trial.txt', trialRequest)}>
            <Download size={16} />
            Richiesta LSEG
          </button>
          <button
            className="secondary"
            onClick={() => saveFile('meridian-calendar-trial.txt', calendarRequest)}
          >
            <Download size={16} />
            Richiesta Trading Economics
          </button>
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
        <details>
          <summary>Leggi le richieste commerciali</summary>
          <p style={{ whiteSpace: 'pre-line' }} lang="en">
            {trialRequest}
          </p>
          <p style={{ whiteSpace: 'pre-line' }} lang="en">
            {calendarRequest}
          </p>
        </details>
      </section>
      <div className="source-cards">
        {products.map(([key, name, url, priority, text, where, keys]) => (
          <section className="panel pad source-plan" key={key}>
            <div className="panel-title">
              <h2>
                <a href={url} rel="noreferrer" target="_blank">
                  {name}
                  <ExternalLink size={15} />
                </a>
              </h2>
              <small className={services[key] ? 'green' : ''}>
                {services[key] ? 'Credenziali configurate' : 'Non configurato'}
              </small>
            </div>
            <strong>{priority}</strong>
            <p>{text}</p>
            <small>{where}</small>
            <code>{keys}</code>
          </section>
        ))}
      </div>
      <section className="panel pad source-plan">
        <h2>Da rinviare</h2>
        <p>
          S&amp;P Global Securities Finance per prestito titoli e trascrizioni S&amp;P Global per le
          conference call, Reuters per le notizie: non collegati. Valutali solo dopo la prova, con licenze
          dedicate.
        </p>
        <small>
          Inserisci solo i valori dei servizi scelti in{' '}
          <a href="https://cursor.com/dashboard/apps/security/secrets" target="_blank" rel="noreferrer">
            App Secrets
          </a>
          . Non inserirli nel CSV o in chat.
        </small>
      </section>
    </>
  )
}
