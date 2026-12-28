# Meridian

Terminale in italiano per portafogli di azioni in EUR e USD. Panoramica, posizioni, tesi, rischio, macro, diario, valutazioni, mercati e analista. Non esegue ordini e non si collega a banche.

## iPhone senza Mac

1. Conferma la pubblicazione con visibilità **Privata**. Apri il sito HTTPS pubblicato in Safari e accedi con il tuo account. Non usare un link di anteprima o un indirizzo `localhost`.
2. **Condividi → Aggiungi alla schermata Home → Apri come app web → Aggiungi**. In alcuni layout Condividi è nel menu della pagina. [Guida Apple](https://support.apple.com/it-it/guide/iphone/iphea86e5236/ios).
3. Avvia dall’icona, accedi di nuovo se richiesto e attendi il primo caricamento online. L’app privata apre la copia iniziale se l’archivio è vuoto o dimostrativo, salvando la demo in **Dati → Esporta**. Un portafoglio reale ha sempre precedenza, anche offline. **Dati → Posizioni originali dalle foto** consente di vedere l’elenco e ripristinarlo solo dopo conferma, con backup JSON locale dell’ultimo archivio. In caso di errore riprova online o importa un CSV. Browser e app possono avere archivi diversi: non c’è sincronizzazione delle modifiche.
4. **Cerca titoli** in alto apre la ricerca globale. In basso trovi **Mercati** e **Macro**; **Altro → Analista** apre il briefing. In Panoramica tocca o scorri sui titoli, cambia la misura o seleziona **Confronta** e tocca un secondo titolo. **Simula** applica una variazione al titolo oppure a tutte le posizioni dello stesso settore. Importi in euro a cambi costanti, senza modificare archivio e diario. **Grafici e pesi** mostra ripartizione e storico (da due rilevazioni datate).

La versione web usa localStorage e conserva solo la pagina dell’app nella cache offline, non le risposte delle API. Il contenuto locale può essere leggibile offline da chi ha accesso al dispositivo sbloccato: usa un dispositivo personale con codice. Esporta prima di rimuovere l’icona, cambiare indirizzo o cancellare dati. Le funzioni di rete richiedono accesso online.

### Riservatezza della copia iniziale

Il file iniziale è un **asset dell’app privata** separato da Git, dai pacchetti offline e dalla cache del service worker. La sua lettura automatica richiede un utente verificato in produzione privata. Non confondere l’eliminazione dei dati locali con la rimozione del file ospitato: chiunque ottenga accesso all’app può anche aprirne gli asset. **Prima di condividere l’app, cambiare visibilità o riutilizzarla per altri, rimuovere `opening.json` dagli asset dell’hosting** e verificare la rimozione. La sola cancellazione dal disco non basta. Per predisporlo esclusivamente su autorizzazione del proprietario, usare `node --import tsx tools/opening.ts /percorso/privato/posizioni.csv` e controllare cambio, sedi e valute. Nessuna data di mercato viene dedotta dal cambio.

### Ricerca internazionale

Nome, ticker, ISIN o nome con mercato, per esempio `Ferrari`, `AAPL`, `ASML Amsterdam` e `7203.T`. Le righe sono listini, non società uniche, e non includono prezzi. **Segui** salva un risultato sul dispositivo; per abbinare una posizione aprire il dossier → **Cerca società e listino**, verificare sede, valuta e classe e confermare l’ISIN. Non ogni listino ha un ISIN. La ricerca non invia dati ai fornitori: il server riceve il testo e l’offset, restituisce 24 voci per volta. Senza rete restano consultabili posizioni e seguiti locali.

Fonte: [FinanceDatabase, snapshot fissato](https://github.com/JerBouma/FinanceDatabase/tree/f702f24bf603decca2afc407f47c79fed9d0594a) ([MIT](server/FinanceDatabase.LICENSE)), sole azioni non indicate come delistate con nome e mercato disponibili. Non è un’anagrafica in tempo reale: verificare cambi di ticker e operazioni societarie. Per aggiornare, verificare la licenza e la revisione in `tools/catalog.py`, eseguire `python3 tools/catalog.py` e `npm test`. Il catalogo compresso rimane sul server.

## Servizi facoltativi

Configurare in [App Secrets](https://cursor.com/dashboard/apps/security/secrets), mai nel client, nella chat o nel repository. Le funzioni verificate in `api/` usano l'identità dell'hosting privato; in sviluppo l'identità è simulata. Non esporre il server di sviluppo. I limiti per minuto e la cache sono per istanza, non tetti di spesa: impostare anche i limiti disponibili presso i fornitori.

### Mercati → Fonti: cosa attivare

La versione web privata può partire senza abbonamenti. **Panoramica → Dati Premium** apre **Fonti** con i collegamenti ai fornitori, lo stato delle credenziali, tre richieste di prova copiabili in inglese e l’anteprima della matrice CSV facoltativa per LSEG. Solo la matrice rivela i titoli: include ISIN, borsa e valuta delle posizioni idonee, ordinati e senza duplicati, non quantità, prezzi, nomi o pesi. Controllala prima di condividerla, oppure usa un campione di titoli pubblici. Non parte alcuna email.

Per il solo aggiornamento automatico del portafoglio il connettore attuale è [EODHD Commercial Internal Use](https://eodhd.com/commercial-pricing). Prima di pagare chiedere una prova per listino e conferma dei diritti per uso cloud, calcolo interno, cache temporanea e dell’eventuale supplemento per server aziendale. Il prezzo differito non equivale al primo livello in tempo reale.

1. **Senza acquisti.** Oltre a BCE, Fed, Tesoro USA e GLEIF, **Macro → Carica Eurostat** interroga l’[API pubblica](https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-detailed-guidelines/api-statistics) per PIL reale, disoccupazione e produzione industriale di area euro a 21, Italia, Germania e Francia. Confrontare periodi e flag, non solo la data di acquisizione. In **Mercati → Titoli** scaricare l’[Excel CONSOB](https://www.consob.it/web/area-pubblica/pnc) in File e aprirlo nel pannello Posizioni nette corte. Lettura locale, senza upload o aggiornamento automatico. La somma delle comunicazioni correnti ≥ 0,50% non è lo short interest complessivo. Discese sotto soglia e storico sono separati.
2. **Ricerca azionaria: prima una prova [LSEG Data Platform](https://www.lseg.com/en/data-analytics/contact-sales).** Chiedere accesso server senza desktop Workspace, Service ID OAuth v2 (`LSEG_CLIENT_ID`) e segreto associato (`LSEG_CLIENT_SECRET`). Verificare [permesso DataGrid](https://community.developers.lseg.com/discussion/133612/error-using-the-api-insufficient-scope-when-calling-ld-get-data-using-the-lseg-data-library-for) `trapi.data.get.data.read` e supporto del percorso `/data/datagrid/beta1/` con ISIN e campi TR indicati nella richiesta. Il percorso è beta: se non abilitato, farsi fornire l’alternativa documentata e ricollaudare prima di firmare. Una licenza desktop non basta a garantirlo.
   - In **Mercati → Titoli**, selezionare un ISIN e un solo modulo per interrogazione: Fundamentals (cinque esercizi), Business & Geographic Segments, I/B/E/S Estimates EPS FY1 o FY2, Ownership (primi dieci), Insiders (90 giorni), Pricing & Reference (ultima chiusura con RIC). Non è un flusso in tempo reale e non aggiorna la valorizzazione. Le risposte non alimentano automaticamente l’AI.
   - Prima dell’acquisto verificare sul campione europeo e USA ciascun listino, valuta/unità, dati mancanti, date, numerosità delle stime, operazioni dei dirigenti e profondità storica contro esempi del fornitore. Chiedere per iscritto diritti di visualizzazione e calcolo interno su web privata e mobile, vincoli IP, quote, canoni e costi di borsa. Nessuna copertura è garantita dalla presenza delle chiavi.
3. **Calendario macro: [Trading Economics Economic Calendar REST](https://tradingeconomics.com/api/pricing.aspx).** Chiedere uso aziendale interno, lingua italiana, consenso degli economisti e revisioni; non occorre lo streaming. `TRADING_ECONOMICS_API_KEY` è la credenziale API rilasciata dal fornitore. In **Macro** scegliere un’area e premere Carica. Una richiesta da ieri ai prossimi sei giorni, date e ore di Roma. Scarto tra dato e consenso solo a parità di scala; previsione del fornitore distinta dal consenso.
4. **Solo per l’analista online:** progetto API OpenAI come sotto. **Non duplicare gli acquisti:** FactSet è un’alternativa, EODHD serve a funzioni distinte. Le revisioni storiche 30/90 giorni, il primo livello e lo stress di liquidità descritti sotto richiedono oggi i rispettivi moduli FactSet. Prestito titoli, trascrizioni S&P Global e notiziario Reuters non sono collegati. I connettori commerciali vanno verificati con accessi di prova: i test automatici usano risposte simulate.

### Mercati → Titoli: identificazione e alternativa FactSet

1. Importare un CSV con colonna facoltativa `isin`, oppure selezionare una posizione e associare l’ISIN del dossier sul dispositivo. Il controllo della cifra finale non verifica la proprietà, la classe azionaria o il rapporto ADR. Un aggiornamento senza ISIN mantiene il codice già associato; un cambio a parità di borsa/ticker richiede verifica e scollegamento esplicito.
2. **Verifica emittente** interroga il [registro GLEIF](https://www.gleif.org/en/lei-data/gleif-api) per ISIN, anche senza FactSet. Verificare nome, giurisdizione, stato della società e della registrazione LEI. L’assenza di una corrispondenza non invalida l’ISIN.
3. **Cerca listini** interroga [FactSet Real-Time Quotes v4](https://developer.factset.com/api-catalog/real-time-quotes-api) per le sedi attive autorizzate. Selezionare la sede corretta, verificando simbolo e valuta: sono ammesse solo unità principali EUR/USD nella valuta della posizione. Nessuna scelta automatica per ticker. L’ID listino serve per i prezzi; l’ID regionale `-R` per stime e storico.
4. Ogni interrogazione è manuale e può avere un costo. Il servizio riceve l’ISIN o l’identificativo necessario, non il portafoglio. Le risposte FactSet non vengono archiviate, usate per il valore contabile o inserite nel contesto automatico dell’AI. I moduli restano separati: un errore su un servizio non rende validi dati simulati e non blocca gli altri.

**Licenza della holding.** Richiedere a FactSet l’accesso alle API Real-Time Quotes (anagrafica e prezzi compositi), [Estimates](https://developer.factset.com/api-catalog/factset-estimates-api) e [Prices](https://developer.factset.com/api-catalog/factset-prices-api). Far confermare la copertura per ogni ISIN e listino europeo/statunitense, diritti professionali di visualizzazione e calcolo per uso interno, autorizzazioni delle borse in tempo reale, limiti di richieste, costi e compatibilità degli IP di uscita dell’hosting. Configurare `FACTSET_USERNAME_SERIAL` (USERNAME-SERIAL del conto API) e `FACTSET_API_KEY` (chiave generata dal [portale FactSet](https://developer.factset.com/)). “Configurato” indica presenza delle credenziali, non prova di abilitazione. Prima dell’uso operativo confrontare ogni modulo con il terminale del fornitore: dati, unità, date, frazionamenti e diritti effettivi. Le verifiche automatiche usano risposte simulate.

- **Primo livello**: fotografia richiesta alla migliore qualità autorizzata. Ultimo scambio e denaro/lettera possono avere ritardi diversi. Orari dei prezzi distinti dall’orario di acquisizione. Spread in punti base sul prezzo medio solo con mercato aperto, negoziazione non sospesa, entrambi i lati in tempo reale entro 60 secondi e denaro non superiore alla lettera.
- **Consenso**: medie, mediane, dispersione e numerosità per EPS, ricavi ed EBITDA dei prossimi due esercizi non pubblicati. Revisioni su osservazioni storiche a 30/90 giorni, con stessa società, metrica, valuta e fine esercizio. Non è una garanzia che lo storico del fornitore sia privo di rettifiche retroattive.
- **Liquidità**: volumi e rischio sulle ultime 20 e 60 osservazioni regionali rettificate per frazionamenti. Confronto locale della posizione attuale con 2×, 5× e 10×, anche a volumi dimezzati. Sono sedute equivalenti, non tempi di esecuzione garantiti: nessun modello di profondità, impatto sul prezzo o costi. Dati regionali non equivalenti alla liquidità disponibile su una singola sede.

### Altre fonti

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