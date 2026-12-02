# Liquidity Dip Buyer per TradingView (1D / 1W)

Strategia Pine Script v6 che legge tutta la storia del titolo sul grafico, tiene traccia delle zone di liquidità e dà segnali di acquisto e di vendita su timeframe giornaliero o settimanale. Insieme allo script c'è un backtester Python che replica la stessa logica barra per barra e che è servito a scegliere le regole e a misurarle su 51 titoli.

Non è una macchina da soldi e i numeri qui sotto lo dicono chiaramente: leggi la sezione [Risultati](#risultati) prima di usarla con denaro vero.

## Come funziona

- **Zone di liquidità.** Ogni swing low confermato (5 barre più alte a sinistra e a destra) è un livello sotto cui si accumulano gli stop di chi è long: liquidità *sell-side*. Ogni swing high è liquidità *buy-side*. Un livello resta attivo finché il prezzo non lo supera.
- **BUY.** Una barra scende sotto almeno un livello sell-side ancora attivo e chiude sopra l'EMA 200. In pratica: il prezzo va a prendere gli stop dentro un trend rialzista di lungo periodo.
- **SELL.** Una barra sale sopra un livello buy-side ancora attivo, oppure scatta lo stop di protezione (6 ATR sotto l'ingresso su 1D, 4 ATR su 1W).
- **Esecuzione.** Il segnale nasce alla chiusura della barra, l'ordine viene eseguito all'apertura della barra successiva. Gli swing sono confermati con 5 barre di ritardo, quindi i segnali non si ridisegnano (nessun repaint).

Queste regole non sono quelle da cui sono partito. L'idea più diffusa, cioè lo "sweep" con chiusura di nuovo sopra il livello e volume sopra la media, nei test non ha dato un vantaggio misurabile rispetto alla regola più semplice, e le rotture di struttura al rialzo non ne hanno dato affatto. Entrambi i filtri sono rimasti come opzioni disattivate.

## Installazione su TradingView

1. Apri un grafico su TradingView e imposta il timeframe su `1D` o `1W`.
2. In basso apri **Pine Editor**, crea un nuovo script e incolla tutto il contenuto di [`pine/liquidity_dip_strategy.pine`](pine/liquidity_dip_strategy.pine).
3. Premi **Aggiungi al grafico**. Compaiono le linee tratteggiate dei livelli attivi, le etichette BUY e SELL, la linea dello stop e una tabella riassuntiva in alto a destra.
4. La scheda **Strategy Tester** mostra il backtest di TradingView sul titolo aperto, con commissioni dello 0,1% per lato e il 100% del capitale per operazione.
5. Per ricevere gli avvisi: **Crea avviso**, condizione `LiqDip`, opzione **Solo chiamate alla funzione alert()**. Il messaggio contiene ticker, prezzo e stop.

Lo script lavora su tutte le barre che TradingView carica. Quante sono dipende dal tuo piano: con i piani base il grafico giornaliero di un titolo quotato da decenni non parte dall'inizio, quello settimanale quasi sempre sì.

### Input principali

| Input | Default | A cosa serve |
|---|---|---|
| Lunghezza swing | 5 | Barre per lato richieste per confermare uno swing |
| Filtro di trend (EMA) | attivo, 200 | Compra solo sopra l'EMA |
| Richiedi chiusura oltre il livello | spento | Sweep classico: la barra deve richiudere sopra il livello preso |
| Filtro volume | spento | Volume della barra sopra la media |
| Esci quando viene presa la liquidità opposta | attivo | Regola di vendita principale |
| Stop loss su 1D / su 1W | 6 ATR / 4 ATR | Stop di protezione, 0 per disattivarlo |
| Trailing stop, take profit, uscita su trend, uscita a tempo | spenti | Uscite alternative |
| Direzione | Solo long | Gli short sono disponibili ma nei test perdono |
| Opera solo a partire da | spento | Limita il backtest a una data d'inizio |

## Risultati

Il rapporto completo, con tutte le tabelle e il dettaglio titolo per titolo, è in [`backtest/REPORT.md`](backtest/REPORT.md). Dati Yahoo Finance fino al 30 novembre 2026, commissioni 0,1% per lato, nessuno slippage. Regole e parametri sono stati scelti su 16 titoli e poi controllati su altri 35 mai usati prima.

**Operazioni con i parametri di default**

| | Operazioni | In utile | Profit factor | Media per operazione | Tempo a mercato |
|---|---:|---:|---:|---:|---:|
| 1D, titoli di sviluppo | 1797 | 70,1% | 1,42 | +1,08% | 20% |
| 1D, titoli di verifica | 3435 | 70,6% | 1,54 | +1,37% | 21% |
| 1W, titoli di sviluppo | 369 | 73,4% | 2,02 | +4,70% |17% |
| 1W, titoli di verifica | 749 | 74,8% | 2,18 | +5,29% |19% |

**Cosa dicono davvero questi numeri**

- **Su 1D il segnale ha un vantaggio piccolo ma reale.** Nei 5 giorni dopo un BUY il rendimento medio è +0,70% contro +0,30% di un giorno qualsiasi in uptrend (+0,63% contro +0,34% sui titoli di verifica), con una significatività statistica intorno a 3. A 20 giorni il vantaggio è più debole.
- **Su 1W il vantaggio non è statisticamente dimostrato.** Le operazioni chiudono in utile, ma il rendimento dopo il segnale non è distinguibile da quello di una settimana qualsiasi in uptrend. Il buon profit factor viene soprattutto dal fatto che i titoli salivano.
- **Rende molto meno del buy & hold sul singolo titolo.** La strategia sta a mercato circa il 20% del tempo. Il CAGR mediano per titolo è fra l'1% e il 2% l'anno, contro l'8-10% di chi ha comprato e tenuto. Il drawdown mediano è comunque pesante: circa -50%.
- **Come portafoglio è paragonabile a SPY, non migliore.** Seguendo i segnali su tutta la watchlist con 5 posizioni dal 1995: CAGR 8,45%, drawdown massimo -47%, Sharpe 0,54. SPY nello stesso periodo: 9,08%, -56%, 0,55. Con 20 posizioni il drawdown scende a -28% e il CAGR a 5,60%.
- **Il decennio 2000-2009 è stato quasi nullo** su 1D (profit factor 1,11) e leggermente in perdita su 1W (0,95). Negli altri periodi dal 1962 il profit factor su 1D sta fra 1,44 e 2,01.
- **Gli short perdono**: profit factor 0,66 su 1D.
- **Lo stop peggiora i numeri**, come quasi sempre nelle strategie che comprano i ribassi. Senza stop il profit factor sale a 1,76-1,82, ma quel dato è gonfiato dal fatto che tutti i titoli testati sono sopravvissuti. Lo stop largo resta attivo di default per i titoli che non si riprendono.

## Limiti

- **Survivorship bias.** Tutti i 51 titoli esistono ancora e molti sono stati scelti perché famosi. Su titoli falliti o delistati i risultati sarebbero peggiori.
- **Non compilato su TradingView.** Da qui non posso usare il compilatore di TradingView. Lo script è stato eseguito con PineTS, un runtime Pine Script open source, e produce segnali e operazioni identici al motore Python in 96 combinazioni di titoli, timeframe e impostazioni. Resta possibile che il Pine Editor segnali un errore che PineTS non vede: se succede, mandami il messaggio.
- **I dati non sono gli stessi.** I prezzi Yahoo e quelli di TradingView differiscono per rettifiche, borsa di riferimento e profondità storica, quindi lo Strategy Tester non darà numeri identici al rapporto.
- **Costi sottostimati.** Niente slippage, niente tasse, niente dividendi. Sui titoli italiani poco liquidi lo slippage conta.
- **Non è una consulenza finanziaria.** Un backtest descrive il passato.

## Rifare i backtest sul Mac

Servono Python 3.10 o successivo e, solo per il controllo di parità, Node 20 o successivo.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# backtest di uno o più titoli (simboli Yahoo Finance)
python backtest/run_backtest.py AAPL ENI.MI
python backtest/run_backtest.py SPY --timeframe 1W --trades
python backtest/run_backtest.py AAPL --start 2010-01-01 --stop-atr 0
python backtest/run_backtest.py --help

# rigenera backtest/REPORT.md su tutti i 51 titoli (un paio di minuti)
python backtest/make_report.py

# test del motore
python -m pytest -q tests

# confronto fra lo script Pine e il motore Python
cd tests/parity && npm install && cd ../..
python tests/parity/check_parity.py
```

I dati vengono scaricati da Yahoo Finance e salvati in `backtest/.cache`. Cancella quella cartella per riscaricarli.

## Struttura

| Percorso | Contenuto |
|---|---|
| `pine/liquidity_dip_strategy.pine` | Lo script da incollare su TradingView |
| `backtest/engine.py` | Indicatori, segnali e simulazione degli ordini, con le stesse regole dello script |
| `backtest/run_backtest.py` | Backtest da riga di comando |
| `backtest/make_report.py` | Studio completo su 51 titoli, scrive `backtest/REPORT.md` |
| `backtest/portfolio.py` | Simulazione di portafoglio a posizioni di pari peso |
| `tests/` | Test del motore e controllo di parità Pine/Python |

`tests/parity` usa [PineTS](https://github.com/LuxAlgo/PineTS), distribuito con licenza AGPL-3.0, solo come strumento di verifica: non è incluso nello script né nel backtester.
