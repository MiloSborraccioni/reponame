# Meridian Intelligence

**Mattina** apre l’agenda di Roma: stati, soglie, revisioni e dossier incompleti. **Sera** (predefinita dalle 17:00 a Roma all’apertura) ordina per impatto assoluto. In assenza anche di un solo contributo di seduta confronta tutte le posizioni con il carico. Scorri le schede o usa le frecce; apri il dossier per verificare la tesi. Queste letture dipendono dal portafoglio aperto sul dispositivo, non dal monitor.

**Avvisi locali**: solo dopo conferma, non in demo. Segnalano nuove priorità attive dell’agenda durante la visita a Intelligence, non gli avvisi già presenti. Cambiando pagina si disattivano; richiedono il permesso del sistema e la pagina in esecuzione. Non svegliano il telefono. Le notifiche Web Push del monitor sono separate e richiedono anche l’iscrizione sul dispositivo.

## Monitor facoltativo

Usare solo nell’app privata, con Postgres e `EODHD_API_TOKEN` configurato sul server. Verificare licenza, conservazione e costi prima di attivare. L'apertura legge lo stato, senza contattare EODHD. Scegliere e controllare fino a 50 codici tra portafoglio e lista di studio, anche se si usano mappature diverse in Quotazioni. **Autorizza** salva sul server la selezione per l’utente, senza quantità, pesi o tesi. **Controlla ora** oppure l’invocazione automatica esegue fino a tre richieste per codice: ultima barra Cboe al minuto in seduta ordinaria, notizie (30 giorni), utili (365 giorni prima e 180 dopo). Cache notizie e utili fino a 15 minuti; nessun prezzo riscrive l’archivio. Un solo avvio ogni 15 minuti per utente, anche dopo un errore.

Ogni avvio verifica un gruppo di massimo tre codici. Con 50 codici servono 17 avvii per giro, non è un servizio di quotazione live. Ogni gruppo conserva i propri ultimi due controlli; le edizioni si completano con la prima lettura utile di ogni gruppo nella fascia, senza ulteriori push per la stessa edizione. Aumentare la frequenza del runner aumenta il consumo. Attivando gli avvisi aggiuntivi, una revisione della stima di almeno il 5% in valore assoluto sul modulo della precedente (non zero, stessa data, periodo e valuta), oppure un nuovo titolo di notizia delle ultime 24 ore con parole chiave critiche, può attivare un push. Il filtro lessicale italiano/inglese non verifica che la notizia riguardi direttamente l'emittente.

**Rileggi stato** recupera l’ultimo controllo e il confronto col precedente. I due controlli restano sul server fino a sostituzione o disattivazione. Lo scarto di prezzo usa solo osservazioni successive, senza rettifica per dividendi o frazionamenti. Nuove notizie = link assenti nell’elenco precedente; nuovi EPS = passaggio da assente a pubblicato per lo stesso evento. Dati mancanti non equivalgono a zero. Prezzi, date e articoli possono essere parziali o datati.

Il server richiede una notifica generica se il prezzo si muove di almeno il 3% fra due controlli consecutivi nella stessa seduta, oppure per utili del giorno (in attesa/pubblicati). Solo barre completate con scambi, entro 15 minuti dall’inizio del minuto al rispettivo controllo. Gli avvisi di prezzo del monitor e le soglie nell’agenda Intelligence richiedono la seduta ordinaria (lun–ven, Europa 09:00–17:30 Roma, USA 09:30–16:00 New York, senza calendario festivo); l’agenda richiede inoltre prezzi intraday attivi entro 15 minuti. Un solo tentativo aggregato per controllo, senza ripetere lo stesso codice/giorno/direzione o stato: i marcatori sono salvati prima dell’invio ed eliminati ai controlli successivi dopo sette giorni. Nessuna garanzia di consegna. Il server non legge il portafoglio per controllare soglie o scadenze personali.

Vendere o cancellare il portafoglio non revoca il monitor. **Disattiva e cancella** azzera codici, controlli, edizioni e marcatori; rimane il limite di frequenza associato all’utente. Non annulla richieste già partite. **Rileggi stato** per confermare se la connessione cade.

## Controlli in primo piano

**Autorizza in questa scheda** avvia i controlli anche senza Mac mentre Meridian è visibile e online, in tutte le sezioni. La cadenza minima è 15 minuti (fino a 9 richieste EODHD per gruppo). Il consenso non è persistente: chiudi, ricarica o premi **Interrompi** nella barra in alto. Passando in background non partono nuove richieste; al rientro si fa al massimo un controllo, senza recuperare quelli saltati. La lista deve corrispondere a quella già autorizzata sul server. Tentativi concorrenti, anche da Mac o da un altro dispositivo, condividono il limite: in caso di rifiuto la scheda sospende la sessione. Interrompere non annulla costi già maturati e non disattiva il runner indipendente.

## Edizioni programmate

In **Configura fino a 50 codici → Edizioni automatiche** scegliere **Salva senza push** oppure **Salva e invia push generici**, poi autorizzare. Di base le edizioni sono disattivate. La modifica della configurazione sostituisce lo storico e le edizioni, mantenendo i marcatori delle notifiche già tentate per le fasce e i codici confermati. Gli avvisi di prezzo e utili restano separati dalla scelta delle edizioni.

I controlli automatici della scheda e il runner possono generare un’edizione. Dal lunedì al venerdì il server salva la prima verifica completata con almeno un prezzo valido, una notizia o un evento utili nelle fasce di Roma **07:00–10:00** (apertura) e **17:00–22:00** (chiusura), ora finale esclusa. Nessun recupero automatico delle fasce perse. Non sono prezzi ufficiali di apertura o chiusura. Le fonti possono includere eventi passati: i conteggi si riferiscono alle finestre del monitor, non alle sole novità di oggi.

**Rileggi stato** mostra l’ultima sintesi datata per ciascuna fascia, due in tutto. Aprire l’edizione per vedere i segnali per codice e le variazioni dal controllo immediatamente precedente, anche se manuale. Non vengono inviati altri dati né eseguite chiamate aggiuntive ai fornitori. Con il consenso ai push delle edizioni e l’iscrizione del dispositivo, viene tentato un avviso generico per fascia (massimo due al giorno), aggregato con eventuali altri avvisi dello stesso controllo. **Controlla ora** aggiorna il radar, non crea né sostituisce edizioni.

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
4. Con il Mac impostato sul fuso di Roma, aprire `crontab -e`. Per le due edizioni aggiungere la prima riga (08:00 e 19:00 di Roma). Aggiungere anche la seconda per campionare la seduta alle 10:00, 16:00 e 17:00 di Roma e permettere il confronto ±3% tra controlli consecutivi (fino a 45 richieste al giorno per tre codici). Con entrambe le righe il controllo delle 17:00 può già generare l’edizione serale; le 19:00 non la sovrascrivono. Due soli controlli fuori seduta non permettono di rilevare i movimenti intraday.

   ```cron
   0 8,19 * * 1-5 /percorso/assoluto/run-meridian
   0 10,16,17 * * 1-5 /percorso/assoluto/run-meridian
   ```

5. Testare anche l’esecuzione senza interazione. Cron non recupera gli appuntamenti persi durante lo stop. Per interrompere, rimuovere le righe, disattivare il monitor e revocare la chiave dedicata.
