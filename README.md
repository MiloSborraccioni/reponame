# Meridian

Terminale in italiano per portafogli di azioni in EUR e USD. Panoramica, posizioni, tesi, rischio, macro, diario, valutazioni, mercati e analista. Non esegue ordini e non si collega a banche.

## iPhone senza Mac

1. Conferma la pubblicazione con visibilità **Privata**. Apri il sito HTTPS pubblicato in Safari e accedi con il tuo account. Non usare un link di anteprima o un indirizzo `localhost`.
2. **Condividi → Aggiungi alla schermata Home → Apri come app web → Aggiungi**. In alcuni layout Condividi è nel menu della pagina. [Guida Apple](https://support.apple.com/it-it/guide/iphone/iphea86e5236/ios).
3. Avvia dall’icona, accedi di nuovo se richiesto e attendi il primo caricamento online. Importa il CSV da **Dati → Importa** nell’app installata: browser e app possono avere archivi diversi. Non c’è sincronizzazione automatica tra dispositivi.
4. **Altro → Mercati** per ricerca, bilanci e flusso prezzi; **Altro → Analista** per il briefing; **Altro → Macro** per le curve e gli eventi.

La versione web usa localStorage e conserva solo la pagina dell’app nella cache offline, non le risposte delle API. Il contenuto locale può essere leggibile offline da chi ha accesso al dispositivo sbloccato: usa un dispositivo personale con codice. Esporta prima di rimuovere l’icona, cambiare indirizzo o cancellare dati. Le funzioni di rete richiedono accesso online.

## Servizi facoltativi

Configurare in [App Secrets](https://cursor.com/dashboard/apps/security/secrets), mai nel client, nella chat o nel repository. Le funzioni verificate in `api/` usano l'identità dell'hosting privato; in sviluppo l'identità è simulata. Non esporre il server di sviluppo. I limiti per minuto e la cache sono per istanza, non tetti di spesa: impostare anche i limiti disponibili presso i fornitori.

- `EODHD_API_TOKEN`: verificare [licenza commerciale per uso interno](https://eodhd.com/commercial-pricing), copertura dei singoli strumenti e accesso a Live (Delayed), Fundamentals, Screener ed Economic Events. Senza token, screener e bilanci sono esempi fittizi. Con token, richiedere il listino o il singolo ticker genera richieste al fornitore. Il calendario presenta le date senza presumere il fuso degli orari del feed.
- **Mercati → Quotazioni**: dopo l’importazione, verificare simbolo, valuta, listino e rapporto ADR prima della conferma. Fino a 15 ticker; EODHD riceve i codici, non le quantità o il prezzo di carico. Solo con consenso salvato su questo dispositivo, all’avvio e ogni 15 minuti in primo piano. Non è tempo reale. L'ultimo prezzo differito serve alla valutazione corrente, non modifica cambio, operazioni, CSV o storico. Se manca una quotazione, è anteriore alla data di rilevazione o ha più di cinque giorni, si torna ai prezzi locali per tutto il portafoglio. La variazione è a cambio costante; non si sommano sedute con date diverse.
- `OPENAI_API_KEY`: [chiave API OpenAI](https://platform.openai.com/api-keys), accesso a [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) e fatturazione API separata. L’analista online richiede `gpt-6.3-astra` con ragionamento alto, senza ripiego su altri modelli; riporta l’identificativo restituito da OpenAI. Il limite di 8.192 token di uscita include il ragionamento. Il briefing locale non richiede AI. Prima di ogni invio esaminare domanda e contesto; si possono escludere ticker, settori e pesi individuali. Il server richiede `store:false`; non è una garanzia di conservazione zero del fornitore. Verificare sempre i riferimenti.
- Monitor macro: serie BCE, curve nominali e reali del [Tesoro USA](https://home.treasury.gov/resource-center/data-chart-center/interest-rates), calendari ufficiali BCE/Fed e comunicati. Gli spread usano date comuni; la sensibilità allo shock di tasso è un’ipotesi, non un beta stimato. La priorità delle notizie usa parole chiave dei titoli ed esposizione, non analisi del testo integrale. Se una fonte cambia formato o non risponde la copertura può essere parziale.

## Progetto iOS nativo alternativo (solo funzioni locali e fonti BCE/Fed)

1. Usa un Mac con Xcode (progetto provato con Xcode 27.2). Dal repository, con Node 24, esegui `npm ci` e `npm run build`. **Nel pacchetto ZIP già compilato questi due passaggi non servono**: mantieni `dist` accanto a `ios`.
2. Apri `ios/Meridian.xcodeproj`, seleziona il target Meridian → Signing & Capabilities e il tuo team Apple. Se necessario scegli un Bundle Identifier univoco. Non inserire credenziali nel progetto.
3. Seleziona l’iPhone collegato (iOS 17 o superiore), abilita la modalità sviluppatore se richiesta e avvia con Run. Per il simulatore non serve il team. Il progetto non distribuisce l’app su App Store o TestFlight.
4. In **Dati → Importa**, seleziona il CSV da File e verifica il cambio, la data e il riepilogo prima di confermare. La modalità demo contiene posizioni e grafici simulati. Usa **Altro** per macro, diario e valutazioni.

L’app usa una vista WebKit locale e un componente Swift per protezione del file (blocco dispositivo), esportazione, stampa, aggiornamento delle fonti e oscuramento nell’elenco app recenti. Non sincronizza il Mac e l’iPhone. Il progetto Xcode è incluso; per rigenerarlo dopo modifiche alla struttura usa `xcodegen generate --spec ios/project.yml` dopo la build web. Ricompila `dist/index.html` a ogni modifica del client.

## Web e offline

Con Node 24: `npm ci`, `npm test`, `npm run build`, `npm start` (http://127.0.0.1:4173). `npm run dev` per sviluppo. Il server locale serve la build e gli stessi handler delle funzioni web. È anche possibile aprire `dist/index.html` sul Mac senza servizi online.

Per una copia **privata** già popolata, dopo la build:

```sh
node tools/offline.ts ~/Downloads/posizioni.csv ~/Downloads/Meridian.html
```

Il file risultante contiene i dati iniziali **in chiaro**, anche dopo il ripristino demo; non condividerlo. La copia personalizzata non sostituisce un archivio già salvato nel browser. Nel browser il salvataggio è in localStorage (non cifrato; il comportamento su `file:` dipende dal browser). Su iPhone i dati sono nel contenitore dell’app. Non usare un profilo condiviso. Disinstallare l’app o cancellare l’archivio può far perdere i dati. Il CSV reimporta solo le posizioni, il JSON completo è per consultazione. Non caricare file personali, export o foto nel repository.

## Dati e limiti

Scarica il modello da **Dati → Importa**. Una riga per coppia borsa/ticker, UTF-8, massimo 500 posizioni. Non usare separatori delle migliaia. Esempio sintetico:

```csv
symbol;name;exchange;sector;currency;quantity;cost;price;change;dayEUR
TEST;Azienda esempio;BIT;Industria;EUR;10;11,50;12,00;0,84;1,00
```

- `cost` e `price` sono unitari nella valuta di quotazione; `change` e `dayEUR` sono facoltativi e indicano rispettivamente percentuale di seduta e contributo in euro. Il risultato dal carico usa un cambio comune (USD per EUR) ed esclude effetto cambio storico, imposte e liquidità. Un ADR va inserito per unità negoziata.
- Riconcilia con il dossier titoli e normalizza gli export al modello. **Dati → Quotazioni** registra una fotografia per data. Lo storico del controvalore include flussi, non è un rendimento corretto per i flussi né una serie giornaliera interpolata.
- Registra gli eseguiti successivi alla fotografia in ordine cronologico. Non reinserire quelli già incorporati. Si assume costo medio ponderato, quantità long e costi nella valuta del titolo. Una vendita non è interamente un guadagno. Il diario converte i flussi al cambio dell’operazione, separa dividendi e P/L realizzato e permette un filtro tattico mensile. I prezzi rimangono quelli inseriti fino alla rilevazione successiva.
- Le soglie sono avvisi locali, non notifiche push. Lo stress test combina shock di prezzo e cambio moltiplicativamente, senza coperture. La stima per multipli richiede un EPS positivo e una fonte inseriti dall’utente; non è una previsione né un DCF. Nessuna consulenza finanziaria.
- Serie e comunicati: [BCE Data Portal](https://data.ecb.europa.eu/), [BCE RSS](https://www.ecb.europa.eu/rss/press.html), [Fed RSS](https://www.federalreserve.gov/feeds/press_monetary.xml). Gli indicatori hanno frequenze diverse. L’aggiornamento macro sul web è automatico ogni 15 minuti in primo piano e manuale, non modifica il cambio del portafoglio e non invia posizioni. `npm run snapshot` aggiorna la base offline prima della build. L’archivio fornito all’avvio non è un feed in tempo reale.