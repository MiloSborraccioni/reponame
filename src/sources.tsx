import { useState } from 'react'
import { ArrowRight, Copy, Download, ExternalLink, Gauge, KeyRound, Library } from 'lucide-react'
import {
  calendarRequest,
  sixRequest,
  capitalIqRequest,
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
import { ProviderCheck } from './providerCheck'
import { keyLabel, serviceMessages, useServiceStatus } from './serviceStatus'
import './sources.css'

const products = [
  [
    'six',
    'SIX Web API',
    'https://www.six-group.com/en/products-services/financial-information/delivery-methods/api/demo.html',
    'Prezzi per sede',
    'Ultimo scambio, denaro e lettera con orari distinti, più cinque anni di chiusure e volumi se disponibili. Richiedi i moduli Intraday Snapshot ed End of Day History v3 per i MIC esatti, inclusi i segmenti di Milano. La licenza stabilisce il ritardo.',
    'Mercati → Titoli · ISIN, sede e valuta',
    'SIX_CLIENT_CERT · SIX_PRIVATE_KEY',
    'Richiedi la prova SIX',
  ],
  [
    'capitalIq',
    'S&P Capital IQ API',
    'https://www.marketplace.spglobal.com/en/solutions/api-solutions-(61953ac7-ea64-4fac-926a-feb7f846c2be)',
    'Bilanci a confronto',
    'Ricavi, EBITDA e utile netto degli ultimi cinque esercizi, in EUR al cambio storico. Chiedi accesso API v3 a Premium Financials tramite GDSP, non il solo terminale. Stime e revisioni non sono incluse in questa interrogazione.',
    'Mercati → Titoli · ISIN',
    'CAPITAL_IQ_USERNAME · CAPITAL_IQ_PASSWORD',
    'Accesso API S&P Global',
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
  six: sixRequest,
  capitalIq: capitalIqRequest,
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

function Configuration({ keys }: { keys: string }) {
  return (
    <>
      <code>{keys}</code>
      <p>
        Inserisci le credenziali solo in{' '}
        <a href="https://cursor.com/dashboard/apps/security/secrets" target="_blank" rel="noreferrer">
          App Secrets
        </a>{' '}
        e riapri Meridian dopo l’aggiornamento. Non inviarle in chat.
      </p>
    </>
  )
}

function KeyStatus({ provider }: { provider: keyof Services }) {
  const status = useServiceStatus()
  return (
    <small
      className="source-key"
      data-configured={status.phase === 'verified' ? status.last[provider] : undefined}
    >
      <KeyRound aria-hidden size={14} />
      {keyLabel(status, provider)}
    </small>
  )
}

export function EodUsage({ used, limit, date }: Usage) {
  return (
    <div className="source-usage" role="status">
      <strong>
        {fmt(used, 0)} / {fmt(limit, 0)} chiamate
      </strong>
      <meter
        aria-label="Quota giornaliera EODHD utilizzata"
        min={0}
        max={limit}
        value={Math.min(used, limit)}
      />
      <small>Intero account · {date ? `contatore del ${dateLabel(date)} (UTC)` : 'data non indicata'}</small>
      {used >= limit && <small className="amber">Il contatore ha raggiunto il limite giornaliero.</small>}
    </div>
  )
}

type SourcesProps = {
  book: Book
  services: Services
  explore: () => void
  navigate?: (tab: 'Opportunità' | 'Quotazioni' | 'Eulerpool' | 'Titoli') => void
}

function EodControls({ explore, navigate }: Pick<SourcesProps, 'explore' | 'navigate'>) {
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
      <div className="source-actions">
        {navigate && (
          <>
            <button className="primary" onClick={() => navigate('Quotazioni')}>
              Quotazioni <ArrowRight aria-hidden />
            </button>
            <button className="secondary" onClick={() => navigate('Opportunità')}>
              Opportunità
            </button>
          </>
        )}
        <button className="secondary" onClick={explore}>
          Apri Radar
        </button>
        <button className="secondary" disabled={busy} aria-busy={busy} onClick={check}>
          <Gauge aria-hidden />
          {busy ? 'Verifica…' : 'Verifica quota'}
        </button>
      </div>
      <small>La verifica della quota legge solo i consumi dell’account, senza inviare titoli.</small>
      {error && (
        <p className="error" role="alert">
          Quota non disponibile. {error}
        </p>
      )}
      {result && <EodUsage {...result} />}
    </>
  )
}

import { MeterDesk } from './meterDesk'
export function Sources({ book, services, explore, navigate }: SourcesProps) {
  const [index, select] = useState(0)
  const status = useServiceStatus()
  const [key, name, url, , text, where, keys, cta] = products[index]
  const request = letters[key]
  return (
    <>
      {status.phase === 'verified' && status.last.eulerpool !== undefined ? (
        <ProviderCheck book={book} services={services} />
      ) : (
        <p role="status">
          {serviceMessages[status.phase] || 'Il server non ha indicato lo stato di tutte le fonti.'} Le prove
          su un titolo sono sospese.
        </p>
      )}
      <MeterDesk />
      <div className="source-desk">
        <small>Web privata · Chiave e quota non confermano la copertura dei singoli titoli.</small>
        <section className="panel pad source-plan" aria-label="EODHD">
          <div className="panel-title">
            <h2>EODHD</h2>
            <KeyStatus provider="market" />
          </div>
          <p>Prezzi del portafoglio, storico e notizie in Radar, selezione in Opportunità e bilanci.</p>
          {services.market ? (
            <>
              <small>
                {book.demo
                  ? 'Per verificare la copertura in Quotazioni, importa prima le posizioni da Dati.'
                  : 'Quotazioni → Verifica copertura · fino a 6 richieste per ticker al clic.'}
              </small>
              <EodControls explore={explore} navigate={navigate} />
            </>
          ) : status.phase === 'verified' && status.last.market === false ? (
            <small>Configura EODHD sul server per attivare i controlli.</small>
          ) : null}
          <details>
            <summary>Configura EODHD · piani e richiesta di prova</summary>
            <div className="source-setup">
              <Configuration keys="EODHD_API_TOKEN" />
              <p>
                In Quotazioni conferma codici, sedi e valute. All‑In‑One include la diretta Cboe fino a 50
                sottoscrizioni, condivise tra i dispositivi. Il prezzo al minuto può coprire gli intervalli
                senza scambi in diretta. Oltre 15 minuti il dato è escluso dal controvalore intraday.
              </p>
              <p>
                Licenza personale per investimenti propri. Per la holding chiedi Commercial Internal Use con
                WebSocket per Europa e USA, Live (Delayed), Fundamentals e Screener. Verifica ritardi e
                supplemento server.
              </p>
              <a
                className="vendor-link"
                href="https://eodhd.com/commercial-pricing"
                rel="noreferrer"
                target="_blank"
              >
                Piani aziendali e prova <ExternalLink size={15} />
              </a>
              <Letter text={quotesRequest} provider="eodhd" />
            </div>
          </details>
        </section>
        <section className="panel pad source-plan" aria-label="Eulerpool">
          <div className="panel-title">
            <h2>Eulerpool</h2>
            <KeyStatus provider="eulerpool" />
          </div>
          <p>
            Prima scelta in Opportunità sugli otto listini europei in euro. In Bilanci interviene anche negli
            Stati Uniti se EODHD è incompleto. In Quotazioni può recuperare uno scambio recente su richiesta.
            Una chiusura giornaliera non aggiorna mai i prezzi intraday.
          </p>
          {services.eulerpool ? (
            <small>
              Opportunità → Eulerpool · scegli il listino e avvia l’analisi per verificare i dati.
            </small>
          ) : status.phase === 'verified' && status.last.eulerpool === false ? (
            <small>Configura Eulerpool sul server per usare la prova in Opportunità.</small>
          ) : null}
          <dl className="source-cost">
            <div>
              <dt>Analisi</dt>
              <dd>Fino a 2 richieste</dd>
            </div>
            <div>
              <dt>Bilancio</dt>
              <dd>Fino a 4 richieste</dd>
            </div>
          </dl>
          <small>Per titolo · La ricerca nel listino non consuma quota Eulerpool.</small>
          {services.market && services.eulerpool && (
            <small>
              Se servono dati aggiuntivi: fino a 2 richieste EODHD per ricostruire la scheda di mercato oppure
              1 per il bilancio.
            </small>
          )}
          {services.eulerpool && navigate && (
            <button className="primary" onClick={() => navigate('Eulerpool')}>
              Apri Eulerpool <ArrowRight aria-hidden />
            </button>
          )}
          <details>
            <summary>Configura Eulerpool · chiave di prova</summary>
            <div className="source-setup">
              <Configuration keys="EULERPOOL_API_TOKEN oppure EULERPOOL_API_KEY (ne basta una)" />
              <a
                className="vendor-link"
                href="https://eulerpool.com/developers/quickstart"
                target="_blank"
                rel="noreferrer"
              >
                Guida e chiave Eulerpool <ExternalLink size={15} />
              </a>
            </div>
          </details>
        </section>
      </div>
      <section className="panel pad source-plan">
        <div className="panel-title">
          <h2>
            <Library size={18} />
            Altri servizi premium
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
          <KeyStatus provider={key} />
        </div>
        <p>{text}</p>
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
        {request && <Letter key={key} text={request} provider={key} />}
        <small>{where}</small>
        {navigate && (key === 'six' || key === 'capitalIq') && (
          <button className="secondary" onClick={() => navigate('Titoli')}>
            Apri Titoli <ArrowRight size={15} />
          </button>
        )}
        <details key={`configuration-${key}`}>
          <summary>Configura prova o abbonamento</summary>
          {key === 'six' && (
            <p>
              Usa il certificato client firmato e la chiave privata PEM corrispondente, generata sul tuo
              dispositivo.{' '}
              <a
                href="https://web.apiportal.six-group.com/portal/bfi/documentation"
                target="_blank"
                rel="noreferrer"
              >
                Guida ai certificati SIX
              </a>
              .
            </p>
          )}
          {key === 'capitalIq' && (
            <p>Usa solo le credenziali dell’utenza API rilasciate da S&amp;P Market Intelligence.</p>
          )}
          <Configuration keys={keys} />
        </details>
      </section>
      {key === 'lseg' && <LsegCoverage book={book} />}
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

function LsegCoverage({ book }: { book: Book }) {
  const [preview, setPreview] = useState(false)
  const { count, csv } = coverage(book)
  return (
    <section className="panel pad source-plan">
      <h2>Verifica copertura LSEG</h2>
      <p>
        La matrice facoltativa per LSEG elenca tutti i titoli con ISIN e listino validi, senza quantità, pesi
        o prezzi. Controllala prima di inviarla. Meridian non spedisce nulla.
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
  )
}
