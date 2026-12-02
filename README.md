# Ingressi su ritracciamento [A/B] per TradingView (1D / 1W)

Indicatore Pine Script v6 che segnala dove comprare un'azione per costruire una posizione: un titolo in trend rialzista che ritraccia mentre anche il suo indice sta scendendo. Non è una strategia automatica e non apre operazioni. Mostra il punto d'ingresso con un grado (A o B), la zona d'acquisto, lo stop suggerito e come sono andati i segnali passati sul titolo.

La regola è stata scelta su metà dei titoli e sugli anni 2000-2019, poi misurata una volta sola su titoli e anni mai guardati. Lo script è stato confrontato barra per barra con il calcolo in Python, anche sui valori calcolati da TradingView. I numeri sono in [Cosa dicono i test](#cosa-dicono-i-test), compresi quelli che ridimensionano il risultato.

Nessun ingresso è sicuro. Dopo un segnale di grado A lo stop suggerito è stato toccato entro 20 sedute in circa un caso su cinque. Negli anni 2020-2026 il vantaggio misurato è circa la metà di quello degli anni precedenti e non si distingue con certezza dal caso.

## La regola

Tutto è calcolato sulle barre giornaliere del titolo e del suo indice.

| Condizione | Definizione |
|---|---|
| Trend | Chiusura sopra la media a 200 sedute, e la media è più alta di 20 sedute prima |
| Zona | Chiusura almeno 1 ATR (14 sedute) sotto la EMA a 20 sedute |
| Indice in calo | L'indice di riferimento ha chiuso almeno il 3% sotto la sua chiusura più alta delle ultime 20 sedute |
| Conferma 1 | L'indice è sopra la sua media a 200 sedute |
| Conferma 2 | Ribasso ordinato: in 5 sedute il titolo non ha perso più di 0,75 passi oltre l'indice (un passo è l'ATR in percentuale del prezzo, per la radice di 5) |
| Conferma 3 | Trend forte: la media a 50 sedute è sopra la media a 200 di almeno 3,5 ATR |

- **Grado A**: trend, zona, indice in calo e tutte e tre le conferme.
- **Grado B**: trend, zona, indice in calo e due conferme su tre.

Il punto centrale è l'indice. Il ritracciamento di un titolo in trend ha reso più del solito solo quando era il mercato a trascinarlo giù. Quando il titolo scende da solo, con l'indice fermo, nello studio non c'è alcun vantaggio: +0,10% rispetto a una barra qualsiasi in trend (t 0,4).

L'indice è scelto dal Paese del titolo, oppure a mano nelle impostazioni:

| Paese del titolo | Indice su TradingView |
|---|---|
| Stati Uniti | `SP:SPX` |
| Germania, Austria | `XETR:DAX` |
| Francia, Belgio | `EURONEXT:PX1` |
| Italia | `TVC:FTMIB` |
| Spagna, Portogallo | `BME:IBC` |
| Paesi Bassi | `EURONEXT:AEX` |
| Svizzera | `SIX:SMI` |
| Regno Unito, Irlanda | `TVC:UKX` |
| Svezia, Danimarca, Finlandia, Norvegia | `OMXSTO:OMXS30` |
| Altri | `SP:SPX`, con l'avviso che lì la regola non è stata verificata |

### In che senso si adatta al titolo

Le soglie sono misurate in ATR del titolo: un ritracciamento di 1 ATR può valere il 2% per un titolo tranquillo e il 6% per uno nervoso. Il titolo è confrontato con l'indice del suo mercato, non con uno uguale per tutti.

Non ci sono soglie tarate titolo per titolo, e lo storico del titolo non entra nella regola. È una scelta fatta sui dati: i titoli su cui i segnali avevano reso meglio fino a quel momento non sono andati meglio degli altri in seguito ([Lo storico sul titolo non predice](#lo-storico-sul-titolo-non-predice)).

## Cosa si vede sul grafico

- **Medie.** Media a 200 sedute, verde quando il titolo è in trend e grigia quando non lo è. Media a 50 sedute in grigio, EMA a 20 sedute in blu.
- **Zona d'acquisto.** Banda blu sotto la EMA 20, visibile solo quando il titolo è in trend. Il bordo alto, 1 ATR sotto la EMA, è la soglia: una chiusura lì sotto è "in zona". Il bordo basso, a 3 ATR, è solo un riferimento. La banda è più scura nelle sedute in cui l'indice è in calo: lì una chiusura in zona può diventare un segnale.
- **Etichetta A (verde).** Prima barra di grado A di un episodio.
- **Etichetta B (ambra).** Prima barra di un episodio che comincia con un grado B.
- **Triangoli.** Le altre barre con segnale dello stesso episodio, nel colore del grado. Un episodio è una serie di barre con segnale; ne comincia uno nuovo dopo almeno 10 sedute senza segnali (2 settimane sul grafico 1W).
- **Puntini rossi.** Lo stop suggerito per ogni barra con segnale: 3 ATR sotto la chiusura. La linea tratteggiata con l'etichetta "Stop" prolunga a destra quello dell'ultimo segnale, e resta sul grafico per 20 sedute (4 settimane sul grafico 1W).
- **Pannello.** Lo stato in una riga ("INGRESSO A", "In trend: aspettare il ritracciamento", "In zona, ma l'indice non è in calo", "Prezzo tirato: non inseguire", "Fuori trend: non comprare"), poi le condizioni una per una, in verde quelle soddisfatte. Sotto: la zona, lo stop comprando adesso e lo storico sul titolo.

Lo storico conta le barre con segnale già concluse e dice in quanti episodi sono cadute, perché le barre di uno stesso episodio raccontano la stessa occasione. Accanto c'è l'esito medio dopo 20 sedute, comprando all'apertura successiva, e la quota in guadagno. La riga "In trend" dà gli stessi numeri per una barra qualsiasi del titolo in trend, come termine di paragone. È una descrizione del passato su pochi casi, non una previsione.

Il pannello "Completo" aggiunge il valore di ogni conferma, l'indice usato e, nello storico, la quota di segnali in cui lo stop è stato toccato. Tutti i valori sono anche nella finestra dati di TradingView.

## Installazione su TradingView

1. Apri il grafico di un'azione con timeframe `1D` oppure `1W`.
2. Apri il **Pine Editor**, crea un nuovo indicatore e incolla tutto il contenuto di [`pine/ingressi_ritracciamento.pine`](pine/ingressi_ritracciamento.pine).
3. Salva e premi **Add to chart**.

Su altri timeframe, o con candele non standard come Heikin Ashi e Renko, l'indicatore non dà segnali e il pannello lo dice. Funziona con i prezzi rettificati per i dividendi (ADJ attivo) e con quelli non rettificati: lo studio dà le stesse conclusioni in entrambi i casi (sezione 10 dei risultati).

### Impostazioni

| Impostazione | Default | A cosa serve |
|---|---|---|
| Indice | vuoto | Vuoto: l'indice del Paese del titolo. Altrimenti il simbolo che scegli |
| Segnali di grado B | attivo | Mostra le etichette e i triangoli ambra |
| Zona di acquisto | attivo | Mostra la banda blu |
| Medie | attivo | Mostra EMA 20, media 50 e media 200 |
| Stop suggerito sui segnali | attivo | Mostra i puntini rossi e la linea dello stop |
| Barre con prezzo tirato | spento | Segna le barre in trend oltre 2 ATR sopra la EMA 20 |
| Pannello | Compatto | Compatto, Completo o Nascosto |
| Posizione | In alto a destra | Angolo del grafico in cui sta il pannello |
| Capitale | 0 | Se maggiore di zero, il pannello calcola quante azioni comprare |
| Rischio per operazione | 1% | Quota del capitale che si perde se lo stop viene toccato |

### Avvisi

In **Create alert** scegli l'indicatore e una di queste condizioni, con attivazione "Once per bar close":

- `Nuovo ingresso A`: compare un'etichetta A.
- `Nuovo ingresso B`: compare un'etichetta B.
- `Ingresso A o B (ogni barra)`: ogni barra con segnale.
- `Trend perso`: il titolo chiude sotto la media a 200 sedute, o la media smette di salire.

## Come usarlo

1. **Aspetta la chiusura.** Durante la seduta lo stato cambia con il prezzo; vale quello a barra chiusa. Nello studio si compra all'apertura della seduta successiva.
2. **Metti lo stop.** Il livello è il puntino rosso sotto la barra del segnale, 3 ATR sotto la chiusura.
3. **Decidi quanto comprare dallo stop.** Con capitale e rischio impostati, il pannello dà il numero di azioni per cui lo stop costa quella quota del capitale.
4. **Non serve correre sulla prima barra.** Nello studio le barre successive di un episodio hanno reso più della prima barra di grado A: +2,84% contro +2,54% nel 2000-2019, +1,89% contro +1,01% nel 2020-2026.
5. **Scegli prima l'uscita.** L'indicatore non dà un segnale di vendita. Lo studio ha misurato queste uscite sui segnali di grado A (tutti i titoli, 2000-2026, senza commissioni né slippage):

| Uscita | Rendimento medio | In guadagno | Stessa uscita da una barra qualsiasi in trend |
|---|---:|---:|---:|
| Stop a 3 ATR, uscita dopo 20 sedute | +2,37% | 63% | +0,60% |
| Stop a 3 ATR, uscita dopo 60 sedute | +3,59% | 53% | +1,39% |
| Stop a 4 ATR, uscita dopo 60 sedute | +4,01% | 59% | +1,70% |
| Stop che sale, 3 ATR sotto la chiusura più alta | +2,45% | 50% | +0,79% |
| Stop che sale, 4 ATR sotto la chiusura più alta | +3,43% | 51% | +1,44% |

"Prezzo tirato" non è un segnale di vendita. Dopo quelle barre il rendimento è stato un po' sotto il solito (-0,34% nel 2000-2019, t -1,6), troppo poco per agire: serve a non comprare in rincorsa.

Il grafico 1W legge i valori giornalieri dell'ultima seduta della settimana. Mostra quindi solo i segnali ancora validi a fine settimana, più o meno una barra con segnale su cinque, e il suo storico misura l'esito dopo 4 settimane. Per cercare gli ingressi conviene il grafico 1D.

## Cosa dicono i test

Tutte le tabelle sono in [`research/RISULTATI.md`](research/RISULTATI.md). Il rendimento è quello di chi compra all'apertura della seduta dopo il segnale e tiene 20 sedute. Il termine di paragone è una barra qualsiasi dello stesso titolo in trend, nello stesso campione.

### Grado A

| Campione | Segnali | Dopo 20 sedute | Barra qualsiasi in trend | Differenza (t) | In guadagno | Stop toccato entro 20 sedute |
|---|---:|---:|---:|---:|---:|---:|
| Progetto: metà dei titoli, 2000-2019 | 13.238 | +3,14% | +0,86% | +2,28% (6,2) | 70% contro 57% | 19% contro 30% |
| Validazione: un quarto dei titoli, 2000-2019 | 7.353 | +3,01% | +0,81% | +2,20% (5,2) | 69% contro 56% | 21% contro 30% |
| Test: titoli mai guardati, 2000-2019 | 6.634 | +3,02% | +0,84% | +2,18% (4,9) | 69% contro 57% | 19% contro 30% |
| Anni mai guardati, tutti i titoli, 2020-2026 | 12.068 | +1,99% | +0,81% | +1,18% (0,9) | 63% contro 55% | 26% contro 32% |
| Anni e titoli mai guardati, 2020-2026 | 2.859 | +2,30% | +0,72% | +1,58% (1,1) | 65% contro 54% | 26% contro 33% |

Il valore t dice quanto la differenza si distingue dal caso; sopra 2 è un buon segno.

Sui titoli mai guardati, negli stessi anni, la regola tiene: stessa differenza e t vicino a 5. Sugli anni mai guardati il segno resta, la differenza è circa la metà e non si distingue dal caso (t 0,9 e 1,1). I segnali arrivano tutti insieme nei ribassi di mercato, quindi sette anni contengono poche occasioni indipendenti: il t li conta per mese, non per segnale.

Il grado B è più debole: +1,37% sopra una barra qualsiasi in trend nel 2000-2019 (t 3,7) e +0,65% nel 2020-2026 (t 0,5).

Le soglie non sono state ritarate sugli anni recenti. Sono pochi ribassi di mercato, e una regola tarata lì non avrebbe più anni su cui essere verificata.

### Anni in cui ha perso

Rendimento medio dopo 20 sedute dei segnali di grado A: 2005 -0,39%, 2006 -0,73%, 2008 -2,25% (7 segnali), 2020 -4,49%, 2022 -2,93%, 2023 +0,07%. Lo stop non sempre aiuta: nel 2020 ha limitato il danno (+0,80% con lo stop a 3 ATR), nel 2006 lo ha peggiorato (-2,48%).

Il grado B ha perso negli anni di mercato ribassista: 2002 -3,05%, 2008 -2,38%, 2020 -6,88%. Nel 2001 e nel 2002 non c'è nessun segnale A, perché durante i cali l'indice era sotto la sua media a 200 sedute.

### Rischio

Dopo un segnale di grado A, su tutti i titoli e tutti gli anni:

- lo stop a 3 ATR è stato toccato entro 20 sedute nel 22% dei casi (30% per una barra qualsiasi in trend) ed entro 60 sedute nel 42% (52%);
- in un caso su dieci il prezzo è sceso di oltre 4,4 ATR entro 20 sedute;
- nel 28% dei casi il prezzo ha perso oltre il 10% entro 60 sedute (33% per una barra qualsiasi in trend).

### Frequenza

In media 2,5 barre di grado A e 2,5 di grado B per titolo all'anno, raccolte in 1,35 episodi di 3,7 barre. Non sono distribuite nel tempo: quando l'indice perde il 3% molti titoli danno il segnale insieme, e nei mercati tranquilli passano mesi senza segnali.

### Lo storico sul titolo non predice

I segnali di grado A con almeno 10 segnali precedenti sullo stesso titolo sono stati divisi in tre gruppi secondo l'esito medio di quei precedenti. Il gruppo con lo storico migliore ha reso +2,71% nel 2000-2019 e +1,96% nel 2020-2026; quello con lo storico peggiore +2,85% e +2,29%. La differenza non si distingue da zero (sezione 11 dei risultati). Lo storico nel pannello dice com'è andata, non su quale titolo il prossimo segnale funzionerà.

### Cosa è stato provato e scartato

Sul campione di progetto, rispetto a una barra qualsiasi del titolo:

| Idea | Differenza (t) |
|---|---:|
| Ritracciamento in trend, senza altre condizioni | +0,79% (3,2) |
| Ritracciamento con l'indice in calo di almeno il 3% | +1,55% (4,6) |
| Ritracciamento senza calo dell'indice | +0,06% (0,3) |
| Ritracciamento con presa di liquidità e recupero (minimo precedente violato, chiusura sopra) | +0,84% (3,0) |
| Ritracciamento con chiusura sopra il massimo del giorno prima | +0,51% (1,7) |
| Ritracciamento con volume oltre 2 volte la media | +0,61% (2,0) |
| Stesso ritracciamento sotto una media a 200 sedute che scende | +0,43% (0,6) |
| Nuovo massimo a 252 sedute | -0,55% (-2,9) |
| Nuovo massimo a 55 sedute con volume oltre 1,5 volte la media | -0,35% (-1,4) |

La presa di liquidità, la candela di conferma e il volume non aggiungono nulla al semplice ritracciamento. Comprare i nuovi massimi ha reso meno di una barra qualsiasi.

### Metodo e limiti

- **Dati.** Prezzi giornalieri di Yahoo Finance, rettificati per split e dividendi, con correzione delle barre sbagliate. 979 titoli e circa 4 milioni di barre: 611 titoli statunitensi dal 1999 e 368 europei dal 2007. Contano solo le barre con almeno 300 sedute di storia alle spalle e scambi sufficienti (mediana a 60 sedute di 2 milioni di dollari o 1 milione di euro).
- **Stati Uniti.** Titoli che hanno fatto parte dell'S&P 500, contati solo nei giorni in cui erano nell'indice. Dei 1.203 titoli passati dall'indice dal 1996, Yahoo ha i prezzi di 757: mancano soprattutto le società fallite o acquisite, quindi i risultati sono un po' più rosei del vero.
- **Europa.** Componenti attuali di dieci indici. Qui la composizione storica non c'è e il difetto è più forte: sono titoli che sappiamo essere arrivati fino a oggi. L'indice svedese su Yahoo comincia a novembre 2008: per le date precedenti lo studio usa il DAX.
- **Suddivisione.** I titoli sono divisi in progetto (metà), validazione (un quarto) e test (un quarto) da una funzione del simbolo, gli anni in 2000-2019 e 2020-2026. La regola è stata scelta guardando solo il progetto, dopo circa 200 varianti: i numeri del progetto sono perciò ottimistici, quelli degli altri campioni no.
- **Soglie.** Spostando una soglia alla volta il risultato cambia poco (sezione 9 dei risultati): la regola non dipende da un valore preciso.
- **Costi.** Nessuna commissione e nessuno slippage nei rendimenti.
- **Portafoglio.** Lo studio misura i segnali uno per uno. Non simula un portafoglio: quando arrivano cinquanta segnali nello stesso giorno non si possono comprare tutti.
- **Mercati.** Solo azioni grandi di Stati Uniti ed Europa occidentale. Su ETF, criptovalute, futures e piccole capitalizzazioni la regola non è stata verificata. Su ciò che non è un'azione di quei Paesi il pannello lo segnala.
- **Dati diversi.** TradingView e Yahoo non hanno sempre gli stessi prezzi, quindi qualche segnale al limite di una soglia può differire.

## Verifiche

| Controllo | Esito |
|---|---|
| La regola dell'indicatore è quella dello studio (`research/check_reference.py`) | Stesso grado su 8.043.181 barre di 1.092 titoli |
| Script Pine eseguito con PineTS contro il Python (`tests/parity/check_parity.py`) | 35 serie uguali su 10 titoli: 83.936 barre giornaliere e 17.469 settimanali |
| Valori calcolati da TradingView contro il Python (`tests/tradingview/check_export.py`) | 36 colonne uguali su 14.335 barre: Siemens Energy 1D e 1W, Apple 1D e 1W, Santander 1D, Eni 1D |
| Test unitari (`pytest`) | 24 superati |

Su TradingView lo script compila senza errori né avvisi. Nei confronti i segnali e i conteggi devono coincidere esattamente, i prezzi entro una parte su un milione.

PineTS è un motore Pine open source, non quello di TradingView. Per farlo comportare come TradingView servono due adattamenti, scritti in `tests/parity/run_pine.mjs`: eseguire le richieste annidate, e far durare ogni barra dell'indice fino all'apertura della successiva. Per questo il controllo che conta è il terzo, fatto sui file esportati da TradingView.

### L'indice va letto alla stessa data del titolo

TradingView abbina le barre di due simboli in base all'ora di chiusura. Se la seduta dell'indice finisce anche solo qualche minuto dopo quella del titolo, una `request.security` normale restituisce sulle barre storiche l'indice del giorno prima, mentre sulla barra in tempo reale dà quello di oggi. Misurato sul grafico con uno script di prova:

| Titolo e indice | Barre storiche con l'indice dello stesso giorno, richiesta normale | Con `lookahead` |
|---|---:|---:|
| Azioni USA e `SP:SPX` | 0 su 11.579 | 11.576 su 11.579 |
| Azioni spagnole e `BME:IBC` | 4 su 9.100 | 9.079 su 9.100 |
| Azioni svedesi e `OMXSTO:OMXS30` | 17 su 6.755 | 6.753 su 6.755 |

Lo script chiede l'indice due volte, con e senza `lookahead`, e tiene la barra più recente: quella dello stesso giorno quando esiste, altrimenti l'ultima già chiusa. Nelle poche barre che restano vale l'ultima barra dell'indice già chiusa, e il pannello completo ne mostra la data. Tutto avviene dentro una richiesta giornaliera sul titolo, così anche il grafico 1W legge l'ultima seduta della settimana.

Con questi tre indici, quando la barra del titolo chiude l'indice può non avere ancora il valore definitivo della giornata. Sono pochi minuti di scambi: la differenza può contare solo per un segnale proprio al limite di una soglia.

## Riprodurre lo studio

```bash
pip install -r requirements.txt
python research/data.py                 # scarica i prezzi da Yahoo nella cache
python research/panel.py                # tabella di lavoro, prezzi rettificati
python research/panel.py --unadjusted   # la stessa con prezzi non rettificati
python research/study.py --write        # riscrive research/RISULTATI.md
python research/check_reference.py      # la regola dell'indicatore è quella dello studio

pytest
cd tests/parity && npm install && cd ../..
python tests/parity/check_parity.py     # Pine (PineTS) contro Python
```

Per il controllo sui dati di TradingView: con l'indicatore sul grafico, menu del layout, **Download chart data** con formato ISO, una volta per il titolo e una per il suo indice. Poi:

```bash
python tests/tradingview/check_export.py "XETR_ENR, 1D.csv" "XETR_DAX, 1D.csv" --weekly "XETR_ENR, 1W.csv"
```

I file esportati non sono nel repository.

## Struttura

| Percorso | Contenuto |
|---|---|
| `pine/ingressi_ritracciamento.pine` | L'indicatore |
| `research/universe.py`, `research/universe/` | Titoli dello studio e loro suddivisione |
| `research/data.py` | Download e pulizia dei prezzi |
| `research/features.py`, `research/panel.py` | Grandezze per barra, esiti futuri, tabella di lavoro |
| `research/rule.py` | La regola, come è stata studiata |
| `research/stats.py`, `research/study.py` | Misure e tabelle |
| `research/RISULTATI.md` | Tutte le tabelle |
| `research/reference.py` | La regola ricalcolata come la calcola lo script |
| `research/check_reference.py` | Confronto fra la regola dello studio e quella dello script |
| `tests/` | Test unitari, parità con PineTS, controllo sui dati di TradingView |

La composizione storica dell'S&P 500 viene da [fja05680/sp500](https://github.com/fja05680/sp500) (licenza MIT, Copyright (c) 2019-2020 Farrell J. Aultman).

Questo indicatore descrive che cosa è successo in passato dopo certe situazioni. Non è una consulenza finanziaria e non garantisce risultati.
