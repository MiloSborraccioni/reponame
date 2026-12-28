# Meridian Intelligence

**Mattina** apre l’agenda di Roma: stati, soglie, revisioni e dossier incompleti. **Sera** (predefinita dalle 17:00 a Roma all’apertura) ordina per impatto assoluto. In assenza anche di un solo contributo di seduta confronta tutte le posizioni con il carico. Scorri le schede o usa le frecce; apri il dossier per verificare la tesi. Queste letture dipendono dal portafoglio aperto sul dispositivo, non dal monitor.

**Avvisi locali**: solo dopo conferma, non in demo. Segnalano nuove priorità attive dell’agenda durante la visita a Intelligence, non gli avvisi già presenti. Cambiando pagina si disattivano; richiedono il permesso del sistema e la pagina in esecuzione. Non svegliano il telefono. Le notifiche Web Push del monitor sono separate e richiedono anche l’iscrizione sul dispositivo.

## Monitor facoltativo

Usare solo nell’app privata, con Postgres e `EODHD_API_TOKEN` configurato sul server. Verificare licenza, conservazione e costi prima di attivare. L'apertura legge lo stato, senza contattare EODHD. Scegliere e controllare fino a tre codici di listino, anche se si usano mappature diverse in Quotazioni. **Autorizza** salva sul server la selezione per l’utente, senza quantità, pesi o tesi. **Controlla ora** oppure l’invocazione automatica esegue fino a tre richieste per codice: ultima barra Cboe al minuto in seduta ordinaria, notizie (30 giorni), utili (365 giorni prima e 180 dopo). Cache notizie e utili fino a 15 minuti; nessun prezzo riscrive l’archivio. Un solo avvio ogni 15 minuti per utente, anche dopo un errore.

**Rileggi stato** recupera l’ultimo controllo e il confronto col precedente. I due controlli restano sul server fino a sostituzione o disattivazione. Lo scarto di prezzo usa solo osservazioni successive, senza rettifica per dividendi o frazionamenti. Nuove notizie = link assenti nell’elenco precedente; nuovi EPS = passaggio da assente a pubblicato per lo stesso evento. Dati mancanti non equivalgono a zero. Prezzi, date e articoli possono essere parziali o datati.

Il server richiede una notifica generica se il prezzo si muove di almeno il 3% fra due controlli consecutivi nella stessa seduta, oppure per utili del giorno (in attesa/pubblicati). Solo barre completate con scambi, entro 15 minuti dall’inizio del minuto al rispettivo controllo. Gli avvisi di prezzo del monitor e le soglie nell’agenda Intelligence richiedono la seduta ordinaria (lun–ven, Europa 09:00–17:30 Roma, USA 09:30–16:00 New York, senza calendario festivo); l’agenda richiede inoltre prezzi intraday attivi entro 15 minuti. Un solo tentativo aggregato per controllo, senza ripetere lo stesso codice/giorno/direzione o stato: i marcatori sono salvati prima dell’invio ed eliminati ai controlli successivi dopo sette giorni. Nessuna garanzia di consegna. Il server non legge il portafoglio per controllare soglie o scadenze personali.

Vendere o cancellare il portafoglio non revoca il monitor. **Disattiva e cancella** azzera codici, controlli e marcatori; rimane il limite di frequenza associato all’utente. Non annulla richieste già partite. **Rileggi stato** per confermare se la connessione cade.

## Esecuzione programmata dal Mac

Non viene installato né attivato automaticamente alcun servizio. Serve un Mac acceso, connesso, con utente collegato, Node 24 e una chiave personale Grok Build dello stesso utente autorizzato sull’app privata. Il gestore del team può disabilitare le chiavi. Il [protocollo ufficiale](https://docs.grok.com/build/agents-window/cloud-agent/apps) usa `x-cursor-app-token`. Non usare cookie, credenziali EODHD, chiavi di team, URL di anteprima o server di sviluppo.

1. Sul Mac personale salvare la chiave nel Portachiavi come password generica, servizio `meridian-intelligence`, account uguale a `whoami`. Copiare `tools/intelligence.ts` in una directory personale protetta. Non salvare segreti in file, log, plist o cron.
2. Creare uno script personale `run-meridian` (permessi `700`) sostituendo origine e percorsi con quelli verificati. L’origine è l’indirizzo HTTPS esatto della propria app privata, senza percorso: verificare attentamente la destinazione della chiave.

   ```sh
   #!/bin/sh
   set -eu
   MERIDIAN_ORIGIN='https://sostituire.invalid'
   CURSOR_API_KEY="$(/usr/bin/security find-generic-password -s meridian-intelligence -a "$(/usr/bin/id -un)" -w)"
   export CURSOR_API_KEY MERIDIAN_ORIGIN
   exec /percorso/assoluto/node /percorso/assoluto/intelligence.ts
   ```

3. Dopo aver autorizzato i codici, eseguire lo script dal Mac, consentire l’accesso al Portachiavi solo se appropriato e verificare **Rileggi stato**. Una prova consuma quota. Il runner non segue redirect e non stampa chiave, risposte o titoli. L’azione `run` su `POST /api/intelligence` usa soltanto la selezione già autorizzata per il proprietario della chiave; non può leggerla o cambiarla. Fallimenti, limite di frequenza, Portachiavi bloccato o assenza totale di fonti danno esito non riuscito.
4. Con il Mac impostato sul fuso di Roma, `crontab -e` e aggiungere ad esempio `0 8,10,16,17,19 * * 1-5 /percorso/assoluto/run-meridian` per le 08:00, 10:00, 16:00, 17:00 e 19:00 di Roma nei feriali (fino a 45 richieste al giorno per tre codici). Testare anche l’esecuzione senza interazione. Cron non recupera gli appuntamenti persi durante lo stop. Per interrompere, rimuovere la riga, disattivare il monitor e revocare la chiave dedicata.
