# Liquidity Buy Zones per TradingView (1D / 1W)

Indicatore Pine Script v6 che legge la storia del titolo sul grafico e mostra dove ha senso comprare per costruire una posizione e quando il trend si è rotto. Non è una strategia: non apre operazioni. Disegna una banda di trend, i livelli di liquidità e le etichette BUY e SELL, un po' come una PB EMA con in più i punti d'ingresso.

Le soglie non sono uguali per tutti: l'indicatore le tara sugli ultimi 5 anni del titolo che hai sul grafico. Lo script è stato compilato e provato su TradingView (Siemens Energy, GE, Eni) e le regole sono state misurate con Python su 51 titoli; leggi [Cosa dicono i test](#cosa-dicono-i-test) prima di usarlo con denaro vero.

## Come si adatta al titolo

A ogni barra l'indicatore guarda solo le barre precedenti dello stesso titolo, negli ultimi 5 anni, e ne ricava tre soglie. Le barre più vecchie vengono dimenticate: se il titolo cambia modo di muoversi, le soglie lo seguono. Il motivo dei 5 anni è in [Quanta storia usare](#quanta-storia-usare).

| Soglia | Come viene tarata | Effetto |
|---|---|---|
| Ampiezza della banda | 33° percentile della distanza dall'EMA 200, in ATR, nelle barre passate chiuse sopra l'EMA | Un titolo che in uptrend corre lontano dalla media ha una banda larga, uno che le resta vicino una banda stretta |
| Volatilità alta | ATR in percentuale del prezzo sopra la mediana degli ultimi 5 anni del titolo | "Alta" significa alta per quel titolo, non in assoluto |
| Ribasso profondo | Discesa dal massimo delle ultime 20 barre, in ATR, oltre l'85° percentile delle discese fatte dal titolo sopra l'EMA | Conta quanto è insolito il ribasso per quel titolo |

Oggi, sul grafico giornaliero, la banda è larga 4,9 ATR su SPY, 3,8 su NVDA, 3,2 su AAPL, 2,8 su ENI e 2,4 su KO. La prima versione usava 2 ATR per tutti.

Un ribasso sulla liquidità diventa BUY solo se la volatilità è alta o il ribasso è profondo. Gli altri sono segnali deboli: nei test non hanno dato alcun vantaggio, quindi di default non compaiono.

Finché nella finestra non ci sono 200 barre utili valgono soglie fisse (banda 2 ATR, ribasso profondo da 3 ATR) e il pannello dice quali. Su 1W cinque anni sono circa 260 barre: banda e ribasso restano spesso sulle soglie fisse, a meno di allungare la finestra.

## Come si legge

- **Banda di trend.** Va dall'EMA 200 (bordo inferiore) al bordo superiore tarato sul titolo. Chiusura sopra la banda: trend rialzista, banda verde. Chiusura sotto l'EMA: trend ribassista, banda rossa. Chiusura dentro la banda: zona neutra, banda grigia, resta valido l'ultimo trend.
- **Livelli di liquidità.** Ogni swing low confermato (5 barre più alte a sinistra e a destra) è un livello sotto cui si accumulano gli stop di chi è long. Ogni swing high è un livello sopra cui si accumulano gli stop di chi è short. Un livello resta attivo finché il prezzo non lo supera.
- **BUY.** Una barra scende sotto almeno uno swing low ancora attivo, chiude comunque sopra la banda, e la volatilità è alta o il ribasso è profondo per quel titolo.
- **Zona d'acquisto.** Il riquadro verde a destra dell'ultima barra va dal bordo superiore della banda allo swing low attivo più vicino: se il prezzo ci entra e chiude sopra la banda, può nascere un BUY. Gli swing low da cui può nascere un BUY sono tratteggiati in verde, gli altri in grigio.
- **SELL.** Prima chiusura sotto l'EMA 200 dopo un trend rialzista. Dice che il trend si è rotto, non che il prezzo è a un massimo.
- **Triangolo verde.** Prima chiusura sopra la banda dopo un trend ribassista o neutro: il trend è tornato rialzista.
- **Pannello.** In alto a destra, o in un altro angolo scelto negli input. Trend, livello d'acquisto più vicino con la distanza dal prezzo, liquidità più vicina sopra il prezzo, valori e ampiezza della banda, stato della taratura, volatilità e ribasso di adesso con il loro percentile sulla storia del titolo, barre trascorse dall'ultimo BUY, storico dei BUY sul titolo.
- **Storico su questo titolo.** Numero di BUY passati, rendimento medio 20 barre dopo (comprando all'apertura successiva) accanto a quello di una barra qualsiasi del titolo, e quota di BUY chiusi in positivo. È una descrizione del passato, non una previsione: nei test i titoli su cui i segnali avevano reso bene fino a quel momento non sono andati meglio degli altri in seguito.

I segnali nascono alla chiusura della barra e gli swing sono confermati con 5 barre di ritardo, quindi non si ridisegnano (nessun repaint).

## Installazione su TradingView

1. Apri un grafico su TradingView e imposta il timeframe su `1D` (consigliato) o `1W`.
2. In basso apri **Pine Editor**, crea un nuovo indicatore e incolla tutto il contenuto di [`pine/liquidity_zones_indicator.pine`](pine/liquidity_zones_indicator.pine).
3. Premi **Aggiungi al grafico**.
4. Per ricevere gli avvisi: **Crea avviso**, condizione `LiqZones`, poi scegli fra `BUY: ribasso in trend rialzista`, `SELL: trend rotto` e `Trend tornato rialzista`.

Swing, livelli di liquidità e storico dei BUY usano tutte le barre che TradingView carica; la taratura delle soglie usa gli ultimi 5 anni. Con il piano Ultimate il grafico giornaliero arriva a circa 40.000 barre, cioè all'inizio della quotazione per quasi tutti i titoli.

### Input

| Input | Default | A cosa serve |
|---|---|---|
| Tara le soglie sulla storia del titolo | attivo | Se lo disattivi torna la versione generica: banda fissa e nessun filtro sui BUY |
| Anni di storia usati per la taratura (0 = tutta) | 5 | Quanto passato conta per le soglie. 0 usa tutta la storia del titolo |
| Banda: percentile della distanza storica dall'EMA | 33 | Più alto: banda più larga e meno BUY |
| Volatilità alta: percentile minimo | 50 | Soglia sulla storia dell'ATR in percentuale del prezzo |
| Ribasso profondo: percentile minimo | 85 | Soglia sulla storia dei ribassi del titolo in uptrend |
| Ribasso misurato dal massimo delle ultime N barre | 20 | Finestra del massimo recente |
| Barre di storia richieste per la taratura | 200 | Con meno barre nella finestra valgono le soglie fisse |
| Senza taratura: ampiezza della banda | 2 ATR | Usata se la taratura è disattivata o la storia non basta |
| Senza taratura: ribasso profondo | 3 ATR | Usata se la storia non basta |
| Periodo EMA di trend | 200 | Bordo inferiore della banda |
| Periodo ATR | 14 | Unità di misura di banda e ribassi |
| Lunghezza swing | 5 | Barre per lato richieste per confermare uno swing |
| Livelli attivi massimi per lato | 40 | Quanti swing low e swing high tenere in memoria |
| Barre dopo il BUY su cui misurare il rendimento | 20 | Orizzonte dello storico nel pannello |
| Posizione del pannello | In alto a destra | Sposta il pannello in un altro angolo se copre le candele |
| Grafica | | Mostra o nasconde BUY, segnali deboli, SELL, triangoli, livelli, zona d'acquisto e pannello; colori |

I default sono quelli misurati nei test. Ottimizzarli a mano su un singolo grafico fa sembrare l'indicatore molto migliore di quanto sarà in futuro: vedi [Scegliere i parametri titolo per titolo](#scegliere-i-parametri-titolo-per-titolo-non-funziona).

## Cosa dicono i test

Il rapporto completo è in [`backtest/REPORT_INDICATORE.md`](backtest/REPORT_INDICATORE.md). Dati Yahoo Finance fino al 30 novembre 2026. Si misura cosa fa il prezzo dopo un segnale, comprando all'apertura della barra successiva, rispetto a una barra qualsiasi dello stesso titolo. I titoli sono divisi in 16 di sviluppo e 35 di verifica. `t` è la significatività statistica: sopra 2 è difficile che sia un caso.

### BUY su 1D

Circa un BUY l'anno per titolo.

| Dopo il BUY | Sviluppo: dopo un BUY | Sviluppo: barra qualsiasi | Sviluppo: differenza | Verifica: dopo un BUY | Verifica: barra qualsiasi | Verifica: differenza |
|---|---:|---:|---:|---:|---:|---:|
| 5 barre | +1,06% | +0,30% | +0,76% (t 3,7) | +0,99% | +0,35% | +0,63% (t 4,4) |
| 20 barre | +2,16% | +1,12% | +1,05% (t 2,7) | +2,62% | +1,33% | +1,28% (t 4,0) |
| 60 barre | +5,13% | +3,33% | +1,80% (t 2,7) | +6,40% | +4,00% | +2,41% (t 3,4) |

- **La taratura sul titolo dà più vantaggio con metà dei segnali.** Con la banda fissa a 2 ATR e nessun filtro i BUY erano circa due l'anno per titolo e la differenza a 20 barre era +0,76% (sviluppo) e +0,69% (verifica); a 60 barre +1,11% e +0,64%.
- **I segnali scartati non valevano niente.** A 20 barre i segnali deboli danno +0,27% (t 0,7) e +0,07% (t 0,2).
- **Il risultato non dipende da una soglia precisa.** Spostando una alla volta le soglie della taratura e la lunghezza della finestra, la differenza a 20 barre resta fra +0,90% e +1,65%, sempre con t di almeno 2,5.
- **Il vantaggio non è uguale in tutti i periodi.** A 20 barre: +1,72% nel 1962-1989 (t 3,0), +0,89% nel 1990-1999 (t 1,3), +0,51% nel 2000-2009 (t 0,7), +0,77% nel 2010-2019 (t 1,5), +1,29% nel 2020-2026 (t 2,1). È positivo in tutti i periodi, ma fra il 1990 e il 2019 non è statisticamente dimostrato, e nel 2000-2009 la versione tarata non ha fatto meglio di quella generica.
- **Oltre i tre mesi non fidarti del numero.** La differenza resta positiva anche a 250 barre, ma le finestre di segnali vicini si sovrappongono e la significatività è sopravvalutata; sul gruppo di verifica t scende comunque sotto 2.
- **Dopo un BUY il prezzo spesso scende ancora.** Nelle 20 barre successive il calo tipico sotto il prezzo d'acquisto è del 3,7%, e in un caso su dieci supera l'11,4%. È lo stesso di una barra qualsiasi sopra la banda: conviene entrare a rate.
- **Vicino all'EMA o sotto, lo stesso ribasso non dà vantaggio.** A 20 barre la differenza è +0,22% dentro la banda e +0,31% sotto l'EMA, nessuna delle due statisticamente significativa. Per questo lì non compare il BUY.

### Quanta storia usare

I mercati di oggi non si muovono come quelli di trent'anni fa, quindi ho confrontato quattro modi di tarare le soglie: su tutta la storia del titolo, sugli ultimi 10, 5 e 3 anni. Differenza a 20 barre dopo un BUY rispetto a una barra qualsiasi dello stesso titolo, tutti i 51 titoli.

| Taratura | Tutta la storia dei prezzi | 2006-2015 | 2016-2026 | 2021-2026 |
|---|---:|---:|---:|---:|
| Generica (nessuna taratura) | +0,71% (t 3,2) | +0,10% (t 0,2) | +0,56% (t 1,6) | +0,70% (t 1,6) |
| Su tutta la storia del titolo | +1,31% (t 4,5) | +0,47% (t 0,7) | +0,70% (t 1,4) | +1,12% (t 2,0) |
| Sugli ultimi 10 anni | +1,20% (t 4,4) | +0,41% (t 0,7) | +0,94% (t 2,0) | +1,20% (t 2,2) |
| **Sugli ultimi 5 anni** | +1,20% (t 4,3) | +0,24% (t 0,4) | +1,21% (t 2,5) | +1,54% (t 2,7) |
| Sugli ultimi 3 anni | +1,30% (t 4,6) | +0,31% (t 0,6) | +1,07% (t 2,2) | +1,46% (t 2,5) |

- **Negli ultimi dieci anni le soglie tarate sul passato recente hanno funzionato meglio.** Dal 2016 la taratura su tutta la storia dava +0,70% a 20 barre, quella sugli ultimi 5 anni +1,21%. A 60 barre +0,61% contro +1,74%. Per questo il default è 5 anni.
- **Sull'intera storia dei prezzi le quattro finestre si equivalgono.** Il guadagno è tutto nel periodo recente.
- **Il miglioramento viene soprattutto dal gruppo di verifica.** Dal 2016, a 20 barre: +0,70% contro +0,70% sui titoli di sviluppo, +1,43% contro +0,70% su quelli di verifica.
- **Nel 2006-2015 nessuna versione ha dato un vantaggio dimostrabile.** L'indicatore non funziona in ogni fase di mercato.
- **La finestra è stata scelta fra quattro guardando questi stessi risultati**, quindi il +1,21% è un po' ottimistico. Conta di più che 3, 5 e 10 anni diano tutti più di tutta la storia.
- **Cambiare le regole per il periodo recente non è servito.** Sul 2016-2026 ho provato altre EMA, altri swing, altri percentili, solo volatilità o solo ribasso: nessuna variante è stata migliore in modo coerente sui due gruppi di titoli e sui due sottoperiodi, quindi le regole sono rimaste quelle.

### Con ADJ attiva o disattivata

Il pulsante **ADJ** in basso a destra del grafico rettifica i prezzi per i dividendi. Sui titoli che ne pagano molti cambia la storia dei prezzi, quindi anche banda, livelli e segnali: su Eni, a inizio dicembre 2026, con ADJ attiva c'è un BUY del 20 novembre che con ADJ disattivata non esiste. Su un titolo senza dividendi rilevanti come Siemens Energy non cambia nulla.

I numeri di questa pagina sono calcolati con ADJ disattivata. Con ADJ attiva ([`backtest/REPORT_INDICATORE_ADJ.md`](backtest/REPORT_INDICATORE_ADJ.md)) il quadro è lo stesso, un po' più debole nell'ultimo decennio:

| Differenza dopo un BUY, 1D | ADJ disattivata | ADJ attiva |
|---|---:|---:|
| Sviluppo, 20 barre | +1,05% (t 2,7) | +1,02% (t 2,8) |
| Verifica, 20 barre | +1,28% (t 4,0) | +1,28% (t 4,0) |
| Sviluppo, 60 barre | +1,80% (t 2,7) | +1,88% (t 2,8) |
| Verifica, 60 barre | +2,41% (t 3,4) | +2,46% (t 3,5) |
| Tutti, 2016-2026, 20 barre, taratura su 5 anni | +1,21% (t 2,5) | +0,95% (t 1,9) |
| Tutti, 2016-2026, 20 barre, taratura su tutta la storia | +0,70% (t 1,4) | +0,69% (t 1,5) |

Con ADJ attiva, dal 2016 le finestre di 3, 5 e 10 anni danno tutte circa +0,9% contro +0,7% di tutta la storia: la taratura recente resta migliore, ma di meno, e i 5 anni non spiccano sulle altre due.

### Scegliere i parametri titolo per titolo non funziona

Il modo più ovvio per adattarsi al titolo è ottimizzare swing, EMA e banda su ciascun grafico. L'ho provato con 48 combinazioni, scegliendo barra per barra quella che sul titolo aveva reso di più fino a quel momento.

| 20 barre dopo il segnale | Sviluppo | Verifica |
|---|---:|---:|
| Parametri uguali per tutti | +0,65% | +0,60% |
| Parametri scelti titolo per titolo sul passato | +0,72% | +0,57% |
| Parametri migliori col senno di poi (non ottenibile) | +3,15% | +2,76% |

Scegliere sul passato non batte i parametri uguali per tutti, mentre la combinazione migliore vista col senno di poi sembra quattro o cinque volte più forte. Quel numero è ciò che si vede ottimizzando gli input a mano su un grafico, e non si ripete. Per questo l'indicatore non ottimizza i parametri: misura volatilità e ribassi sulla scala del titolo, che è la forma di adattamento che ha retto ai test.

Per lo stesso motivo lo storico nel pannello va letto come descrizione. A 20 barre i segnali sui titoli dove fino a quel momento avevano reso bene hanno dato +0,62% e +0,53%; dove avevano reso male, +0,73% e +0,70%.

### SELL su 1D

- **Dopo un SELL il titolo rende meno del solito, ma in media sale ancora.** Nelle 250 barre successive +11,5% contro +14,4% di una barra qualsiasi sui titoli di sviluppo, +15,3% contro +17,0% su quelli di verifica.
- **Vendere al SELL e rientrare al triangolo verde riduce i ribassi e costa rendimento.** Il drawdown massimo mediano passa da -82% a -62% (sviluppo) e da -77% a -58% (verifica), ed è minore sul 94% e sul 77% dei titoli. Il rendimento annuo mediano scende da 8,9% a 5,4% e da 9,9% a 6,3%, ed è maggiore del buy & hold solo su circa un titolo su dieci.
- **Non ho trovato un segnale che anticipi i massimi.** Vendere quando viene preso uno swing high, o quando il prezzo è molto sopra l'EMA, non è seguito da rendimenti più bassi: i titoli molto sopra la media hanno continuato a salire più degli altri.

### 1W

Sul settimanale il vantaggio dei BUY non è dimostrato nemmeno con la taratura. A 13 settimane la differenza è +3,16% sui titoli di sviluppo (t 2,6) e +0,58% su quelli di verifica (t 0,5); a 4 settimane sul gruppo di verifica è nulla. I BUY sono circa uno ogni cinque anni per titolo, e con 5 anni di finestra la taratura settimanale è solo parziale. La banda resta utile per leggere il trend; per i punti d'ingresso conviene il grafico giornaliero.

### Altre idee scartate

Comprare il ritorno del prezzo su una banda EMA 12/21 in uptrend non ha dato alcun vantaggio (+0,10% a 20 barre). Nemmeno il filtro sui volumi e lo "sweep" con richiusura sopra il livello, provati sulla versione strategia, hanno migliorato i risultati.

## Limiti

- **Le regole di taratura e la finestra di 5 anni sono state scelte guardando tutti i 51 titoli**, quindi il gruppo di verifica non è un controllo indipendente. Il vantaggio reale sarà probabilmente più piccolo di quello misurato.
- **Survivorship bias.** Tutti i titoli esistono ancora e molti sono stati scelti perché famosi. Su titoli falliti o delistati comprare i ribassi va peggio di quanto mostrano questi numeri.
- **Verifica su TradingView limitata a tre titoli.** Il 2 dicembre 2026 lo script è stato compilato dal Pine Editor senza errori né avvisi e provato su Siemens Energy (XETR:ENR, 1D e 1W), GE (NYSE:GE, 1D, storia dal 1962) ed Eni (MIL:ENI, 1D), senza errori di esecuzione e con ricalcolo in uno o due secondi. Su Siemens Energy i 6 BUY e i 2 SELL giornalieri e il BUY settimanale cadono sulle stesse date del codice Python; su Eni banda e ultimo BUY coincidono con il calcolo sui prezzi rettificati per i dividendi. Sugli altri titoli il controllo è fatto con PineTS, un runtime Pine Script open source: segnali, banda, soglie tarate, livelli e storico identici al codice Python su 7 titoli, 2 timeframe e 7 combinazioni di impostazioni.
- **Titoli con poca storia.** Sotto le 200 barre utili l'indicatore usa le soglie fisse; nei primi anni dopo la quotazione le soglie tarate si muovono ancora molto. Siemens Energy, quotata dal 2020, ha banda e ribasso tarati solo dall'aprile 2024.
- **I dati non sono gli stessi.** I prezzi Yahoo e quelli di TradingView differiscono per rettifiche, borsa di riferimento e profondità storica: qualche segnale può cadere su barre diverse. Su GE, per esempio, TradingView conta 65 BUY conclusi e il calcolo su Yahoo 59.
- **Niente tasse e slippage** nei rendimenti misurati; i dividendi entrano solo nel rapporto con ADJ attiva.
- **Non è una consulenza finanziaria.** Un test descrive il passato.

## Rifare le verifiche sul Mac

Servono Python 3.10 o successivo e, solo per il controllo di parità, Node 20 o successivo.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# rigenera backtest/REPORT_INDICATORE.md su tutti i 51 titoli
python backtest/make_indicator_report.py

# lo stesso studio con prezzi rettificati per i dividendi (ADJ attiva)
python backtest/make_indicator_report.py --adjusted

# test del codice Python
python -m pytest -q tests

# confronto fra gli script Pine e il codice Python
cd tests/parity && npm install && cd ../..
python tests/parity/check_parity.py
```

I dati vengono scaricati da Yahoo Finance e salvati in `backtest/.cache`. Cancella quella cartella per riscaricarli.

## Struttura

| Percorso | Contenuto |
|---|---|
| `pine/liquidity_zones_indicator.pine` | L'indicatore da incollare su TradingView |
| `backtest/zones.py` | Banda, taratura sul titolo, regime, BUY e SELL con le stesse regole dell'indicatore |
| `backtest/per_ticker_tuning.py` | La prova scartata: parametri scelti titolo per titolo sul passato |
| `backtest/make_indicator_report.py` | Studio dei segnali su 51 titoli, scrive `backtest/REPORT_INDICATORE.md` (con `--adjusted`: `backtest/REPORT_INDICATORE_ADJ.md`) |
| `backtest/engine.py` | Indicatori di base, swing e livelli di liquidità; simulazione degli ordini per la versione strategia |
| `tests/` | Test del codice Python e controllo di parità Pine/Python |

`tests/parity` usa [PineTS](https://github.com/LuxAlgo/PineTS), distribuito con licenza AGPL-3.0, solo come strumento di verifica: non è incluso negli script.

## Versione strategia

[`pine/liquidity_dip_strategy.pine`](pine/liquidity_dip_strategy.pine) è la prima versione, scritta come strategia per lo Strategy Tester di TradingView: compra sopra l'EMA 200 senza la banda, vende quando viene preso uno swing high e usa uno stop in ATR. Non serve per usare l'indicatore. I suoi risultati sono in [`backtest/REPORT.md`](backtest/REPORT.md) e si rigenerano con `python backtest/make_report.py`; `python backtest/run_backtest.py AAPL ENI.MI` fa il backtest di singoli titoli.
