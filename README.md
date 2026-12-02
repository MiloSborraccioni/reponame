# Liquidity Buy Zones per TradingView (1D / 1W)

Indicatore Pine Script v6 che legge tutta la storia del titolo sul grafico e mostra dove ha senso comprare per costruire una posizione e quando il trend si è rotto. Non è una strategia: non apre operazioni. Disegna una banda di trend, i livelli di liquidità e le etichette BUY e SELL, un po' come una PB EMA con in più i punti d'ingresso.

Le regole sono state scelte e misurate con Python su 51 titoli. I numeri dicono che il BUY dà un piccolo vantaggio sul prezzo d'ingresso e che il SELL serve a limitare i ribassi, non a guadagnare di più: leggi [Cosa dicono i test](#cosa-dicono-i-test) prima di usarlo con denaro vero.

## Come si legge

- **Banda di trend.** Va dall'EMA 200 (bordo inferiore) all'EMA 200 + 2 ATR (bordo superiore). Chiusura sopra la banda: trend rialzista, banda verde. Chiusura sotto l'EMA: trend ribassista, banda rossa. Chiusura dentro la banda: zona neutra, banda grigia, resta valido l'ultimo trend.
- **Livelli di liquidità.** Ogni swing low confermato (5 barre più alte a sinistra e a destra) è un livello sotto cui si accumulano gli stop di chi è long. Ogni swing high è un livello sopra cui si accumulano gli stop di chi è short. Un livello resta attivo finché il prezzo non lo supera.
- **BUY.** Una barra scende sotto almeno uno swing low ancora attivo e chiude comunque sopra la banda. È un ribasso che va a prendere gli stop dentro un trend forte.
- **Zona d'acquisto.** Il riquadro verde a destra dell'ultima barra va dal bordo superiore della banda allo swing low attivo più vicino: se il prezzo ci entra e chiude sopra la banda, nasce un BUY. Gli swing low da cui può nascere un BUY sono tratteggiati in verde, gli altri in grigio.
- **SELL.** Prima chiusura sotto l'EMA 200 dopo un trend rialzista. Dice che il trend si è rotto, non che il prezzo è a un massimo.
- **Triangolo verde.** Prima chiusura sopra la banda dopo un trend ribassista o neutro: il trend è tornato rialzista.
- **Pannello in alto a destra.** Trend attuale, livello d'acquisto più vicino con la distanza dal prezzo, liquidità più vicina sopra il prezzo, valori della banda, barre trascorse dall'ultimo BUY.

I segnali nascono alla chiusura della barra e gli swing sono confermati con 5 barre di ritardo, quindi non si ridisegnano (nessun repaint).

## Installazione su TradingView

1. Apri un grafico su TradingView e imposta il timeframe su `1D` (consigliato) o `1W`.
2. In basso apri **Pine Editor**, crea un nuovo indicatore e incolla tutto il contenuto di [`pine/liquidity_zones_indicator.pine`](pine/liquidity_zones_indicator.pine).
3. Premi **Aggiungi al grafico**.
4. Per ricevere gli avvisi: **Crea avviso**, condizione `LiqZones`, poi scegli fra `BUY: ribasso in trend rialzista`, `SELL: trend rotto` e `Trend tornato rialzista`.

L'indicatore lavora su tutte le barre che TradingView carica. Quante sono dipende dal tuo piano: con i piani base il grafico giornaliero di un titolo quotato da decenni non parte dall'inizio, quello settimanale quasi sempre sì.

### Input

| Input | Default | A cosa serve |
|---|---|---|
| Periodo EMA di trend | 200 | Bordo inferiore della banda |
| Ampiezza della banda | 2 ATR | Distanza del bordo superiore dall'EMA; i BUY nascono solo sopra |
| Periodo ATR | 14 | Volatilità usata per la banda |
| Lunghezza swing | 5 | Barre per lato richieste per confermare uno swing |
| Livelli attivi massimi per lato | 40 | Quanti swing low e swing high tenere in memoria |
| Grafica | | Mostra o nasconde BUY, SELL, triangoli, livelli, zona d'acquisto e pannello; colori |

## Cosa dicono i test

Il rapporto completo è in [`backtest/REPORT_INDICATORE.md`](backtest/REPORT_INDICATORE.md). Dati Yahoo Finance fino al 30 novembre 2026. Si misura cosa fa il prezzo dopo un segnale, comprando all'apertura della barra successiva, rispetto a una barra qualsiasi. I titoli sono divisi in 16 di sviluppo e 35 di verifica.

### BUY su 1D

Circa 2 segnali l'anno per titolo.

| Dopo il BUY | Sviluppo: dopo un BUY | Sviluppo: barra qualsiasi sopra la banda | Verifica: dopo un BUY | Verifica: barra qualsiasi sopra la banda |
|---|---:|---:|---:|---:|
| 5 barre | +0,78% | +0,31% | +0,76% | +0,35% |
| 20 barre | +1,91% | +1,22% | +2,09% | +1,37% |
| 60 barre | +4,55% | +3,88% | +4,86% | +4,27% |
| 250 barre | +17,39% | +17,01% | +19,78% | +19,26% |

- **Il vantaggio c'è nel primo mese ed è piccolo.** Circa mezzo punto in più a 5 barre e 0,7 punti a 20 barre, con significatività statistica fra 2,3 e 3,7. La differenza è positiva in tutti e cinque i periodi dal 1962 a oggi.
- **Oltre i tre mesi non si distingue dal caso.** Chi compra per tenere un anno ottiene in media lo stesso risultato di chi compra in un giorno qualsiasi di trend forte. Il BUY migliora il prezzo d'ingresso, non sceglie i titoli migliori.
- **Dopo un BUY il prezzo spesso scende ancora.** Nelle 20 barre successive il calo tipico sotto il prezzo d'acquisto è del 3,9%, e in un caso su dieci supera l'11,8%. È lo stesso di una barra qualsiasi: conviene entrare a rate.
- **Vicino all'EMA o sotto, lo stesso ribasso non dà vantaggio.** A 20 barre la differenza è +0,20% dentro la banda e +0,31% sotto l'EMA, nessuna delle due statisticamente significativa. Per questo lì non compare il BUY.

### SELL su 1D

- **Dopo un SELL il titolo rende meno del solito, ma in media sale ancora.** Nelle 250 barre successive +11,7% contro +15,1% di una barra qualsiasi sui titoli di sviluppo, +14,8% contro +18,0% su quelli di verifica.
- **Vendere al SELL e rientrare al triangolo verde riduce i ribassi e costa rendimento.** Il drawdown massimo mediano passa da -82% a -64% (sviluppo) e da -77% a -61% (verifica), ed è minore su circa otto titoli su dieci. Il rendimento annuo mediano scende da 8,9% a 5,4% e da 9,9% a 6,1%, ed è maggiore del buy & hold solo su circa un titolo su dieci.
- **Non ho trovato un segnale che anticipi i massimi.** Vendere quando viene preso uno swing high, o quando il prezzo è molto sopra l'EMA, non è seguito da rendimenti più bassi: i titoli molto sopra la media hanno continuato a salire più degli altri.

### 1W

Sul settimanale il vantaggio dei BUY non è dimostrato. A 13 settimane la differenza è +1,4 punti in entrambi i gruppi ma con significatività 1,6, e a 52 settimane diventa negativa. La banda resta utile per leggere il trend; per i punti d'ingresso conviene il grafico giornaliero.

### Idee scartate

Comprare il ritorno del prezzo su una banda EMA 12/21 in uptrend non ha dato alcun vantaggio (+0,09% a 20 barre). Nemmeno il filtro sui volumi e lo "sweep" con richiusura sopra il livello, provati sulla versione strategia, hanno migliorato i risultati.

## Limiti

- **Survivorship bias.** Tutti i 51 titoli esistono ancora e molti sono stati scelti perché famosi. Su titoli falliti o delistati comprare i ribassi va peggio di quanto mostrano questi numeri.
- **Non compilato su TradingView.** Da qui non posso usare il compilatore di TradingView. Lo script è stato eseguito con PineTS, un runtime Pine Script open source, e produce segnali, banda e livelli identici al codice Python su 6 titoli, 2 timeframe e 3 combinazioni di impostazioni. Resta possibile che il Pine Editor segnali un errore che PineTS non vede: se succede, mandami il messaggio.
- **L'ampiezza della banda è stata scelta guardando tutti i titoli**, quindi per quel parametro il gruppo di verifica non è un controllo indipendente.
- **I dati non sono gli stessi.** I prezzi Yahoo e quelli di TradingView differiscono per rettifiche, borsa di riferimento e profondità storica: qualche segnale può cadere su barre diverse.
- **Niente dividendi, tasse e slippage** nei rendimenti misurati.
- **Non è una consulenza finanziaria.** Un test descrive il passato.

## Rifare le verifiche sul Mac

Servono Python 3.10 o successivo e, solo per il controllo di parità, Node 20 o successivo.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# rigenera backtest/REPORT_INDICATORE.md su tutti i 51 titoli
python backtest/make_indicator_report.py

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
| `backtest/zones.py` | Banda, regime, BUY e SELL con le stesse regole dell'indicatore |
| `backtest/make_indicator_report.py` | Studio dei segnali su 51 titoli, scrive `backtest/REPORT_INDICATORE.md` |
| `backtest/engine.py` | Indicatori di base, swing e livelli di liquidità; simulazione degli ordini per la versione strategia |
| `tests/` | Test del codice Python e controllo di parità Pine/Python |

`tests/parity` usa [PineTS](https://github.com/LuxAlgo/PineTS), distribuito con licenza AGPL-3.0, solo come strumento di verifica: non è incluso negli script.

## Versione strategia

[`pine/liquidity_dip_strategy.pine`](pine/liquidity_dip_strategy.pine) è la prima versione, scritta come strategia per lo Strategy Tester di TradingView: compra sopra l'EMA 200 senza la banda, vende quando viene preso uno swing high e usa uno stop in ATR. Non serve per usare l'indicatore. I suoi risultati sono in [`backtest/REPORT.md`](backtest/REPORT.md) e si rigenerano con `python backtest/make_report.py`; `python backtest/run_backtest.py AAPL ENI.MI` fa il backtest di singoli titoli.
