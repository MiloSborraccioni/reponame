# Meridian

Terminale in italiano per portafogli di azioni in EUR e USD. Le sette viste comprendono panoramica, posizioni, tesi, rischio, macro, diario e valutazione per multipli. Non esegue ordini e non richiede credenziali bancarie.

## iPhone

1. Usa un Mac con Xcode (progetto provato con Xcode 27.2). Dal repository, con Node 24, esegui `npm ci` e `npm run build`. **Nel pacchetto ZIP già compilato questi due passaggi non servono**: mantieni `dist` accanto a `ios`.
2. Apri `ios/Meridian.xcodeproj`, seleziona il target Meridian → Signing & Capabilities e il tuo team Apple. Se necessario scegli un Bundle Identifier univoco. Non inserire credenziali nel progetto.
3. Seleziona l’iPhone collegato (iOS 17 o superiore), abilita la modalità sviluppatore se richiesta e avvia con Run. Per il simulatore non serve il team. Il progetto non distribuisce l’app su App Store o TestFlight.
4. In **Dati → Importa**, seleziona il CSV da File e verifica il cambio, la data e il riepilogo prima di confermare. La modalità demo contiene posizioni e grafici simulati. Usa **Altro** per macro, diario e valutazioni.

L’app usa una vista WebKit locale e un componente Swift per protezione del file (blocco dispositivo), esportazione, stampa, aggiornamento delle fonti e oscuramento nell’elenco app recenti. Non sincronizza il Mac e l’iPhone. Il progetto Xcode è incluso; per rigenerarlo dopo modifiche alla struttura usa `xcodegen generate --spec ios/project.yml` dopo la build web. Ricompila `dist/index.html` a ogni modifica del client.

## Web e offline

Con Node 24: `npm ci`, `npm test`, `npm run build`, `npm start` (http://127.0.0.1:4173). `npm run dev` per sviluppo. Il server è solo locale e serve il file compilato e `/api/macro`. È anche possibile aprire `dist/index.html` sul Mac senza rete né funzionalità di aggiornamento macro.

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
- Banca Sella non è collegata. Riconcilia con il dossier titoli e normalizza gli export al modello. **Dati → Quotazioni** registra una fotografia per data. Lo storico del controvalore include flussi, non è un rendimento corretto per i flussi né una serie giornaliera interpolata. Nessun prezzo azionario è aggiornato automaticamente.
- Registra gli eseguiti successivi alla fotografia in ordine cronologico. Non reinserire quelli già incorporati. Si assume costo medio ponderato, quantità long e costi nella valuta del titolo. Una vendita non è interamente un guadagno. Il diario converte i flussi al cambio dell’operazione, separa dividendi e P/L realizzato e permette un filtro tattico mensile. I prezzi rimangono quelli inseriti fino alla rilevazione successiva.
- Le soglie sono avvisi locali, non notifiche push. Lo stress test combina shock di prezzo e cambio moltiplicativamente, senza coperture. La stima per multipli richiede un EPS positivo e una fonte inseriti dall’utente; non è una previsione né un DCF. Nessuna consulenza finanziaria.
- Serie e comunicati: [BCE Data Portal](https://data.ecb.europa.eu/), [BCE RSS](https://www.ecb.europa.eu/rss/press.html), [Fed RSS](https://www.federalreserve.gov/feeds/press_monetary.xml). Gli indicatori hanno frequenze diverse. Le variazioni sono calcolate tra le ultime due osservazioni. L’aggiornamento è manuale (cache web 15 minuti), non modifica il cambio del portafoglio e non invia posizioni. `npm run snapshot` aggiorna la base offline prima della build. L’archivio fornito all’avvio non è un feed in tempo reale.