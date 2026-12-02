# Liquidity Buy Zones: quanto valgono i segnali

Generato da `backtest/make_indicator_report.py`. Dati Yahoo Finance fino al 2026-11-30, prezzi rettificati per gli split ma non per i dividendi (come il grafico TradingView con ADJ disattivato).

L'indicatore non apre operazioni. Qui si misura cosa fa il prezzo dopo un segnale, comprando all'apertura della barra successiva, rispetto a una barra qualsiasi **dello stesso titolo**. La colonna Differenza è la media di questi scarti, quindi un titolo che sale molto non gonfia il risultato. `t` è la significatività della differenza (errori raggruppati per mese): sopra 2 è difficile che sia un caso.

- **Titoli di sviluppo** (16): SPY, AAPL, JPM, XOM, KO, GE, INTC, BA, NKE, F, ENI.MI, ISP.MI, SAP.DE, CSCO, PFE, CAT.
- **Titoli di verifica** (35): QQQ, IWM, MSFT, NVDA, AMZN, GOOGL, BAC, C, CVX, JNJ, MRK, PEP, PG, WMT, HD, MCD, DIS, MMM, IBM, ORCL, T, VZ, AMD, ADBE, UNH, NFLX, TSLA, META, UCG.MI, ENEL.MI, STLAM.MI, LDO.MI, SIE.DE, MC.PA, ASML.AS.

## Come l'indicatore si adatta al titolo

Le soglie sono calcolate barra per barra sulla storia del titolo, usando solo le barre precedenti:

- **Ampiezza della banda**: il 33° percentile della distanza dall'EMA 200 (in ATR) nelle barre passate chiuse sopra l'EMA.
- **Volatilità alta**: ATR in percentuale del prezzo sopra il 50° percentile della storia del titolo.
- **Ribasso profondo**: discesa dal massimo delle ultime 20 barre (in ATR) oltre l'85° percentile delle discese che il titolo ha fatto sopra l'EMA.
- Un candidato (presa di uno swing low con chiusura sopra la banda) diventa **BUY** se la volatilità è alta o il ribasso è profondo. Altrimenti è un segnale debole e viene scartato.
- Finché il titolo non ha 200 barre di storia valgono soglie fisse: banda 2 ATR, ribasso profondo da 3 ATR.

La versione generica usata come confronto ha la banda fissa a 2 ATR per tutti i titoli e nessun filtro: ogni candidato è un BUY.

## Avvertenze

- Swing a 5 barre ed EMA 200 sono stati scelti sui titoli di sviluppo. Le regole di taratura sono state scelte guardando entrambi i gruppi, quindi i titoli di verifica non sono un controllo indipendente: contano di più la tenuta nei diversi periodi (sezione 4) e la stabilità al variare delle soglie (sezione 8).
- Tutti i titoli esistono ancora oggi e molti sono stati scelti perché famosi (survivorship bias). Questo gonfia soprattutto i rendimenti a 6-12 mesi e il confronto con il buy & hold.


## Timeframe 1D

### 1. Dopo un BUY il prezzo sale più del solito?

Confronto con una barra qualsiasi dello stesso titolo.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 834 | +1.06% | +0.29% | +0.77% | 3.6 | 58.3% | 52.3% |
| 20 barre | 831 | +2.53% | +1.10% | +1.42% | 3.6 | 61.7% | 55.9% |
| 60 barre | 827 | +5.72% | +3.31% | +2.40% | 3.4 | 64.8% | 59.0% |
| 120 barre | 816 | +10.87% | +6.77% | +4.09% | 3.5 | 67.9% | 61.3% |
| 250 barre | 802 | +21.02% | +14.73% | +6.29% | 3.8 | 72.1% | 64.4% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1373 | +1.01% | +0.35% | +0.66% | 4.1 | 59.4% | 52.8% |
| 20 barre | 1372 | +2.56% | +1.32% | +1.24% | 3.8 | 61.1% | 56.1% |
| 60 barre | 1364 | +6.17% | +3.99% | +2.18% | 2.8 | 63.2% | 60.0% |
| 120 barre | 1353 | +11.16% | +8.17% | +3.00% | 2.5 | 65.9% | 63.1% |
| 250 barre | 1327 | +22.39% | +17.98% | +4.41% | 1.9 | 71.4% | 67.2% |

Stesso calcolo, ma il confronto è con le barre dello stesso titolo chiuse sopra la banda: così la differenza misura il ribasso sulla liquidità, non il semplice fatto di essere in un trend forte. Sugli orizzonti lunghi le finestre di segnali vicini si sovrappongono per molti mesi, quindi lì `t` sopravvaluta la significatività.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 834 | +1.06% | +0.30% | +0.76% | 3.6 | 58.3% | 52.8% |
| 20 barre | 831 | +2.53% | +1.20% | +1.33% | 3.4 | 61.7% | 56.9% |
| 60 barre | 827 | +5.72% | +3.80% | +1.91% | 2.7 | 64.8% | 60.6% |
| 120 barre | 816 | +10.87% | +7.98% | +2.88% | 2.5 | 67.9% | 63.9% |
| 250 barre | 802 | +21.02% | +16.84% | +4.18% | 2.5 | 72.1% | 68.2% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1373 | +1.01% | +0.35% | +0.66% | 4.1 | 59.4% | 52.9% |
| 20 barre | 1372 | +2.56% | +1.36% | +1.20% | 3.7 | 61.1% | 55.9% |
| 60 barre | 1364 | +6.17% | +4.24% | +1.93% | 2.4 | 63.2% | 60.3% |
| 120 barre | 1353 | +11.16% | +8.73% | +2.44% | 2.0 | 65.9% | 63.9% |
| 250 barre | 1327 | +22.39% | +18.99% | +3.40% | 1.4 | 71.4% | 68.5% |

### 2. Tarare le soglie sul titolo serve?

Tre regole a confronto, ciascuna contro una barra qualsiasi dello stesso titolo. I segnali deboli sono i candidati che la versione tarata scarta.

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, generico (banda 2 ATR, nessun filtro) | 1620 | 2.1 | +0.48% | 2.8 | 57.1% |
| 5 barre, **tarato sul titolo: BUY** | 834 | 1.1 | +0.77% | 3.6 | 58.3% |
| 5 barre, tarato sul titolo: segnali deboli scartati | 361 | 0.5 | +0.25% | 1.4 | 55.7% |
| 20 barre, generico (banda 2 ATR, nessun filtro) | 1615 | 2.1 | +0.76% | 2.5 | 59.8% |
| 20 barre, **tarato sul titolo: BUY** | 831 | 1.1 | +1.42% | 3.6 | 61.7% |
| 20 barre, tarato sul titolo: segnali deboli scartati | 359 | 0.5 | +0.33% | 0.8 | 56.8% |
| 60 barre, generico (banda 2 ATR, nessun filtro) | 1604 | 2.1 | +1.11% | 2.0 | 62.5% |
| 60 barre, **tarato sul titolo: BUY** | 827 | 1.1 | +2.40% | 3.4 | 64.8% |
| 60 barre, tarato sul titolo: segnali deboli scartati | 355 | 0.5 | -0.09% | -0.1 | 59.4% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, generico (banda 2 ATR, nessun filtro) | 3104 | 2.2 | +0.39% | 3.5 | 56.3% |
| 5 barre, **tarato sul titolo: BUY** | 1373 | 1.0 | +0.66% | 4.1 | 59.4% |
| 5 barre, tarato sul titolo: segnali deboli scartati | 819 | 0.6 | -0.07% | -0.5 | 51.6% |
| 20 barre, generico (banda 2 ATR, nessun filtro) | 3101 | 2.2 | +0.69% | 2.9 | 60.4% |
| 20 barre, **tarato sul titolo: BUY** | 1372 | 1.0 | +1.24% | 3.8 | 61.1% |
| 20 barre, tarato sul titolo: segnali deboli scartati | 819 | 0.6 | +0.12% | 0.4 | 58.6% |
| 60 barre, generico (banda 2 ATR, nessun filtro) | 3087 | 2.2 | +0.64% | 1.2 | 61.5% |
| 60 barre, **tarato sul titolo: BUY** | 1364 | 1.0 | +2.18% | 2.8 | 63.2% |
| 60 barre, tarato sul titolo: segnali deboli scartati | 815 | 0.6 | -0.51% | -0.8 | 60.4% |

### 3. Perché i BUY nascono solo sopra la banda

La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda tarata. Confronto con una barra qualsiasi dello stesso titolo nella stessa posizione. Tutti i titoli.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre, chiusura sopra la banda (candidati BUY) | 3387 | +0.80% | +0.34% | +0.46% | 4.1 | 56.8% | 53.0% |
| 5 barre, chiusura dentro la banda | 5025 | +0.55% | +0.31% | +0.24% | 2.1 | 55.0% | 53.3% |
| 5 barre, chiusura sotto l'EMA | 14312 | +0.45% | +0.35% | +0.10% | 0.8 | 52.7% | 51.8% |
| 20 barre, chiusura sopra la banda (candidati BUY) | 3381 | +2.19% | +1.32% | +0.87% | 3.7 | 60.2% | 56.4% |
| 20 barre, chiusura dentro la banda | 5014 | +1.37% | +1.14% | +0.23% | 0.9 | 57.3% | 56.5% |
| 20 barre, chiusura sotto l'EMA | 14272 | +1.59% | +1.28% | +0.31% | 0.9 | 56.5% | 55.4% |

### 4. Tenuta nel tempo (tutti i titoli)

Contro una barra qualsiasi dello stesso titolo nello stesso periodo.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, 1962-1989, generico | 1082 | 2.1 | +0.31% | 1.0 | 55.8% |
| 5 barre, 1962-1989, **tarato sul titolo** | 542 | 1.0 | +1.18% | 3.2 | 62.4% |
| 5 barre, 1990-1999, generico | 876 | 2.6 | +0.80% | 3.8 | 60.6% |
| 5 barre, 1990-1999, **tarato sul titolo** | 434 | 1.3 | +0.92% | 3.5 | 61.3% |
| 5 barre, 2000-2009, generico | 749 | 1.6 | +0.40% | 1.5 | 56.7% |
| 5 barre, 2000-2009, **tarato sul titolo** | 307 | 0.7 | +0.21% | 0.5 | 55.4% |
| 5 barre, 2010-2019, generico | 1214 | 2.4 | +0.28% | 1.6 | 56.5% |
| 5 barre, 2010-2019, **tarato sul titolo** | 499 | 1.0 | +0.42% | 1.7 | 59.1% |
| 5 barre, 2020-2026, generico | 803 | 2.3 | +0.10% | 0.5 | 53.2% |
| 5 barre, 2020-2026, **tarato sul titolo** | 425 | 1.2 | +0.19% | 0.6 | 54.6% |
| 20 barre, 1962-1989, generico | 1082 | 2.1 | +0.51% | 1.0 | 58.1% |
| 20 barre, 1962-1989, **tarato sul titolo** | 542 | 1.0 | +1.80% | 3.1 | 62.0% |
| 20 barre, 1990-1999, generico | 876 | 2.6 | +0.66% | 1.1 | 64.2% |
| 20 barre, 1990-1999, **tarato sul titolo** | 434 | 1.3 | +0.97% | 1.5 | 64.1% |
| 20 barre, 2000-2009, generico | 749 | 1.6 | +0.60% | 1.0 | 57.7% |
| 20 barre, 2000-2009, **tarato sul titolo** | 307 | 0.7 | +0.60% | 0.7 | 56.7% |
| 20 barre, 2010-2019, generico | 1214 | 2.4 | +0.37% | 1.0 | 60.2% |
| 20 barre, 2010-2019, **tarato sul titolo** | 499 | 1.0 | +0.58% | 1.1 | 59.5% |
| 20 barre, 2020-2026, generico | 795 | 2.3 | +0.58% | 1.2 | 60.9% |
| 20 barre, 2020-2026, **tarato sul titolo** | 421 | 1.2 | +0.91% | 1.5 | 63.2% |

### 5. Quanto può scendere ancora dopo un BUY

Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.

| Barre |  | Calo tipico (mediana) | Un caso su dieci scende oltre | Casi oltre -5% | Casi oltre -10% |
|---|---:|---:|---:|---:|---:|
| 20 | dopo un BUY | -3.9% | -11.7% | 40.2% | 13.7% |
| 20 | dopo una barra qualsiasi sopra la banda | -3.8% | -11.4% | 39.3% | 13.6% |
| 60 | dopo un BUY | -6.2% | -18.7% | 57.8% | 30.0% |
| 60 | dopo una barra qualsiasi sopra la banda | -6.4% | -18.8% | 59.0% | 31.3% |

### 6. Il SELL (trend rotto)

Rendimento dopo un SELL rispetto a una barra qualsiasi dello stesso titolo. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1067 | +0.17% | +0.28% | -0.12% | -0.5 | 55.2% | 52.1% |
| 20 barre | 1064 | +0.75% | +1.08% | -0.33% | -0.9 | 57.0% | 55.5% |
| 60 barre | 1059 | +2.89% | +3.21% | -0.33% | -0.6 | 59.4% | 58.6% |
| 120 barre | 1057 | +6.32% | +6.55% | -0.23% | -0.3 | 61.0% | 60.9% |
| 250 barre | 1046 | +11.42% | +14.25% | -2.83% | -2.1 | 61.8% | 63.9% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1934 | +0.46% | +0.34% | +0.12% | 0.7 | 53.3% | 52.7% |
| 20 barre | 1929 | +1.22% | +1.28% | -0.06% | -0.2 | 55.8% | 55.9% |
| 60 barre | 1916 | +3.52% | +3.84% | -0.32% | -0.6 | 60.4% | 59.8% |
| 120 barre | 1906 | +7.69% | +7.88% | -0.20% | -0.2 | 64.3% | 62.8% |
| 250 barre | 1882 | +15.28% | +17.27% | -1.99% | -1.4 | 65.8% | 67.0% |

Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), con commissioni dello 0.1% per lato. Valori mediani fra i titoli.

**Sviluppo**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 8.85% | -82% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 4.96% | -61% | 2.8 | 53% | 88% | 6% |

**Verifica**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 9.87% | -77% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 6.19% | -59% | 2.5 | 56% | 83% | 11% |

### 7. Scegliere i parametri titolo per titolo (prova scartata)

L'alternativa più ovvia per adattarsi al titolo: provare 48 combinazioni di swing (3, 5, 8, 13), EMA (50, 100, 200) e banda fissa (0, 1, 2, 3 ATR) e usare, barra per barra, quella che sul titolo ha reso di più fino a quel momento. Contano solo i segnali con esito già noto; servono almeno 10 segnali; le prime 750 barre non entrano nel conto. Codice in `backtest/per_ticker_tuning.py`.

**Sviluppo, 5 barre**

|  | Casi | Differenza | t |
|---|---:|---:|---:|
| Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR) | 1533 | +0.42% | 2.4 |
| Parametri scelti titolo per titolo sul passato | 1014 | +0.41% | 1.9 |
| Parametri uguali per tutti, solo dove finora hanno reso sul titolo | 1062 | +0.43% | 2.4 |
| Parametri uguali per tutti, dove finora non hanno reso sul titolo | 471 | +0.40% | 1.3 |
| Parametri migliori col senno di poi (non realizzabile) | 799 | +1.24% | 7.8 |

**Verifica, 5 barre**

|  | Casi | Differenza | t |
|---|---:|---:|---:|
| Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR) | 2932 | +0.38% | 3.5 |
| Parametri scelti titolo per titolo sul passato | 2253 | +0.23% | 1.9 |
| Parametri uguali per tutti, solo dove finora hanno reso sul titolo | 1869 | +0.42% | 3.4 |
| Parametri uguali per tutti, dove finora non hanno reso sul titolo | 1063 | +0.32% | 2.0 |
| Parametri migliori col senno di poi (non realizzabile) | 888 | +1.51% | 8.5 |

**Sviluppo, 20 barre**

|  | Casi | Differenza | t |
|---|---:|---:|---:|
| Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR) | 1528 | +0.65% | 2.1 |
| Parametri scelti titolo per titolo sul passato | 988 | +0.72% | 1.8 |
| Parametri uguali per tutti, solo dove finora hanno reso sul titolo | 1127 | +0.62% | 2.0 |
| Parametri uguali per tutti, dove finora non hanno reso sul titolo | 401 | +0.73% | 1.3 |
| Parametri migliori col senno di poi (non realizzabile) | 456 | +3.15% | 6.8 |

**Verifica, 20 barre**

|  | Casi | Differenza | t |
|---|---:|---:|---:|
| Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR) | 2929 | +0.60% | 2.6 |
| Parametri scelti titolo per titolo sul passato | 2320 | +0.57% | 2.2 |
| Parametri uguali per tutti, solo dove finora hanno reso sul titolo | 1791 | +0.53% | 2.0 |
| Parametri uguali per tutti, dove finora non hanno reso sul titolo | 1138 | +0.70% | 2.2 |
| Parametri migliori col senno di poi (non realizzabile) | 837 | +2.76% | 7.2 |

L'ultima riga sceglie la combinazione conoscendo già tutta la storia: è il numero che si vede ottimizzando gli input a mano sul grafico, e non è ottenibile in anticipo.

### 8. Stabilità al variare delle soglie di taratura

BUY contro una barra qualsiasi dello stesso titolo, 20 barre dopo. Una soglia spostata alla volta.

|  | Sviluppo: casi | Differenza | t | Verifica: casi | Differenza | t |
|---|---:|---:|---:|---:|---:|---:|
| **Default** | 831 | +1.42% | 3.6 | 1372 | +1.24% | 3.8 |
| Banda al 20° percentile | 1245 | +0.99% | 2.7 | 2187 | +1.05% | 3.8 |
| Banda al 50° percentile | 398 | +1.74% | 3.2 | 695 | +2.08% | 4.3 |
| Ribasso profondo dal 70° percentile | 1062 | +1.18% | 3.4 | 1906 | +0.95% | 3.4 |
| Ribasso profondo dal 90° percentile | 698 | +1.57% | 3.7 | 1150 | +1.45% | 4.0 |
| Volatilità alta dal 40° percentile | 872 | +1.33% | 3.5 | 1481 | +1.11% | 3.6 |
| Volatilità alta dal 60° percentile | 788 | +1.37% | 3.4 | 1282 | +1.21% | 3.6 |
| Ribasso dal massimo di 10 barre | 884 | +1.31% | 3.5 | 1504 | +1.02% | 3.3 |
| Ribasso dal massimo di 40 barre | 690 | +1.67% | 3.8 | 1177 | +1.34% | 3.8 |
| Taratura dopo 100 barre | 824 | +1.37% | 3.5 | 1354 | +1.12% | 3.5 |
| Taratura dopo 500 barre | 853 | +1.35% | 3.3 | 1426 | +1.21% | 3.7 |

### 9. Altre idee provate e scartate

Tutti i titoli. Confronto con una barra qualsiasi dello stesso titolo sopra l'EMA.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 20 barre | 189859 | +1.35% | +1.25% | +0.10% | 0.7 | 56.8% | 56.4% |
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 250 barre | 185447 | +16.83% | +17.23% | -0.40% | -0.5 | 67.5% | 67.6% |
| Vendere quando viene preso uno swing high, 20 barre | 22568 | +1.15% | +1.24% | -0.09% | -0.6 | 56.4% | 56.3% |
| Vendere quando viene preso uno swing high, 250 barre | 22091 | +17.29% | +17.20% | +0.09% | 0.1 | 67.6% | 67.5% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 20 barre | 50382 | +1.49% | +1.41% | +0.08% | 0.4 | 56.6% | 57.3% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 250 barre | 49672 | +24.18% | +19.21% | +4.97% | 3.6 | 72.4% | 69.0% |

Una regola di vendita utile dovrebbe avere una differenza chiaramente negativa.

### 10. Dettaglio per titolo

La colonna della banda mostra l'ampiezza che l'indicatore usa oggi su ogni titolo.

<details><summary>Apri la tabella</summary>

| Titolo | Banda oggi (ATR) | BUY | BUY all'anno | Deboli scartati | SELL | Rendimento medio 20 barre dopo un BUY | Rendimento medio 20 barre di una barra qualsiasi |
|---|---:|---:|---:|---:|---:|---:|---:|
| SPY | 3.8 | 51 | 1.5 | 18 | 36 | +1.41% | +0.78% |
| AAPL | 3.3 | 54 | 1.2 | 25 | 56 | +4.44% | +2.26% |
| JPM | 2.9 | 46 | 1.0 | 36 | 62 | +0.89% | +1.10% |
| XOM | 2.3 | 66 | 1.0 | 12 | 103 | +2.83% | +0.77% |
| KO | 2.8 | 63 | 1.0 | 28 | 77 | +2.36% | +0.98% |
| GE | 2.8 | 77 | 1.2 | 27 | 90 | +2.44% | +0.87% |
| INTC | 2.4 | 49 | 1.0 | 25 | 65 | -1.00% | +1.56% |
| BA | 2.8 | 70 | 1.1 | 28 | 77 | +1.72% | +1.20% |
| NKE | 3.3 | 34 | 0.7 | 28 | 45 | +2.25% | +1.47% |
| F | 2.1 | 63 | 1.2 | 9 | 81 | +4.69% | +0.75% |
| ENI.MI | 2.1 | 34 | 1.1 | 11 | 50 | +2.81% | +0.56% |
| ISP.MI | 2.7 | 27 | 0.9 | 26 | 41 | +3.46% | +1.06% |
| SAP.DE | 2.5 | 37 | 1.3 | 27 | 57 | +2.15% | +1.00% |
| CSCO | 3.4 | 26 | 0.7 | 14 | 27 | +6.00% | +1.96% |
| PFE | 2.2 | 55 | 1.0 | 29 | 100 | +3.62% | +0.78% |
| CAT | 2.7 | 82 | 1.3 | 18 | 100 | +2.03% | +1.13% |
| QQQ | 3.7 | 38 | 1.4 | 21 | 32 | +1.70% | +0.81% |
| IWM | 2.8 | 29 | 1.1 | 19 | 36 | +1.62% | +0.75% |
| MSFT | 3.2 | 43 | 1.1 | 27 | 46 | +2.97% | +2.01% |
| NVDA | 3.5 | 28 | 1.0 | 26 | 27 | +4.94% | +3.67% |
| AMZN | 3.1 | 24 | 0.8 | 19 | 37 | +7.35% | +3.01% |
| GOOGL | 3.3 | 31 | 1.4 | 14 | 27 | +0.38% | +1.71% |
| BAC | 2.7 | 52 | 1.0 | 51 | 79 | +4.02% | +0.87% |
| C | 2.8 | 59 | 1.2 | 19 | 62 | +1.78% | +0.86% |
| CVX | 2.2 | 64 | 1.0 | 35 | 115 | +1.03% | +0.75% |
| JNJ | 2.8 | 63 | 1.0 | 31 | 75 | +1.69% | +1.14% |
| MRK | 2.9 | 64 | 1.0 | 19 | 69 | +0.51% | +1.02% |
| PEP | 2.2 | 49 | 0.9 | 47 | 90 | +0.73% | +0.93% |
| PG | 2.5 | 70 | 1.1 | 29 | 109 | +1.46% | +0.84% |
| WMT | 2.8 | 38 | 0.7 | 34 | 65 | +0.98% | +1.77% |
| HD | 3.1 | 30 | 0.7 | 36 | 47 | +5.02% | +1.89% |
| MCD | 2.7 | 45 | 0.7 | 41 | 67 | +2.47% | +1.23% |
| DIS | 3.0 | 48 | 0.7 | 35 | 73 | +1.68% | +1.39% |
| MMM | 2.5 | 62 | 1.0 | 28 | 102 | +1.29% | +0.74% |
| IBM | 2.5 | 77 | 1.2 | 20 | 103 | +0.44% | +0.77% |
| ORCL | 2.6 | 44 | 1.1 | 24 | 55 | +4.84% | +2.27% |
| T | 2.3 | 35 | 0.8 | 15 | 52 | +2.87% | +0.54% |
| VZ | 2.1 | 37 | 0.9 | 10 | 67 | +1.34% | +0.52% |
| AMD | 2.5 | 59 | 1.3 | 14 | 71 | +6.05% | +2.29% |
| ADBE | 2.8 | 29 | 0.7 | 34 | 54 | +3.68% | +1.91% |
| UNH | 3.2 | 20 | 0.5 | 37 | 40 | +1.46% | +1.95% |
| NFLX | 3.7 | 21 | 0.9 | 16 | 20 | +10.09% | +3.31% |
| TSLA | 2.3 | 17 | 1.0 | 2 | 31 | -2.55% | +4.26% |
| META | 3.8 | 15 | 1.0 | 8 | 16 | +5.84% | +2.41% |
| UCG.MI | 2.3 | 19 | 0.7 | 25 | 46 | +2.15% | +0.44% |
| ENEL.MI | 2.4 | 33 | 1.2 | 11 | 48 | +1.49% | +0.32% |
| STLAM.MI | 3.1 | 25 | 0.9 | 5 | 23 | +3.87% | +0.46% |
| LDO.MI | 2.8 | 24 | 1.1 | 9 | 32 | +7.81% | +1.03% |
| SIE.DE | 2.5 | 26 | 0.9 | 25 | 56 | +2.29% | +0.95% |
| MC.PA | 2.8 | 29 | 1.1 | 13 | 32 | +2.43% | +0.76% |
| ASML.AS | 3.2 | 26 | 0.9 | 20 | 32 | +6.89% | +2.46% |

</details>


## Timeframe 1W

### 1. Dopo un BUY il prezzo sale più del solito?

Confronto con una barra qualsiasi dello stesso titolo.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 150 | +2.70% | +1.26% | +1.44% | 1.8 | 64.0% | 55.5% |
| 13 barre | 148 | +6.12% | +3.56% | +2.56% | 2.0 | 67.6% | 58.8% |
| 26 barre | 148 | +10.84% | +7.11% | +3.72% | 1.8 | 74.3% | 61.3% |
| 52 barre | 143 | +19.64% | +14.78% | +4.86% | 1.6 | 70.6% | 64.5% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 267 | +1.51% | +1.49% | +0.03% | 0.0 | 56.2% | 56.9% |
| 13 barre | 263 | +5.44% | +4.22% | +1.22% | 1.1 | 64.3% | 61.0% |
| 26 barre | 261 | +9.50% | +8.43% | +1.07% | 0.6 | 67.0% | 64.6% |
| 52 barre | 255 | +14.78% | +17.56% | -2.78% | -1.1 | 69.8% | 69.1% |

Stesso calcolo, ma il confronto è con le barre dello stesso titolo chiuse sopra la banda: così la differenza misura il ribasso sulla liquidità, non il semplice fatto di essere in un trend forte. Sugli orizzonti lunghi le finestre di segnali vicini si sovrappongono per molti mesi, quindi lì `t` sopravvaluta la significatività.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 150 | +2.70% | +1.22% | +1.48% | 1.9 | 64.0% | 55.9% |
| 13 barre | 148 | +6.12% | +3.72% | +2.40% | 1.9 | 67.6% | 59.1% |
| 26 barre | 148 | +10.84% | +7.56% | +3.28% | 1.6 | 74.3% | 62.6% |
| 52 barre | 143 | +19.64% | +14.91% | +4.73% | 1.6 | 70.6% | 65.8% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 267 | +1.51% | +1.37% | +0.14% | 0.2 | 56.2% | 56.8% |
| 13 barre | 263 | +5.44% | +4.04% | +1.41% | 1.2 | 64.3% | 60.9% |
| 26 barre | 261 | +9.50% | +8.18% | +1.32% | 0.8 | 67.0% | 64.7% |
| 52 barre | 255 | +14.78% | +16.42% | -1.64% | -0.7 | 69.8% | 68.4% |

### 2. Tarare le soglie sul titolo serve?

Tre regole a confronto, ciascuna contro una barra qualsiasi dello stesso titolo. I segnali deboli sono i candidati che la versione tarata scarta.

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, generico (banda 2 ATR, nessun filtro) | 316 | 0.4 | +1.06% | 2.0 | 61.7% |
| 4 barre, **tarato sul titolo: BUY** | 150 | 0.2 | +1.44% | 1.8 | 64.0% |
| 4 barre, tarato sul titolo: segnali deboli scartati | 64 | 0.1 | +0.22% | 0.3 | 59.4% |
| 13 barre, generico (banda 2 ATR, nessun filtro) | 314 | 0.4 | +1.63% | 1.9 | 66.2% |
| 13 barre, **tarato sul titolo: BUY** | 148 | 0.2 | +2.56% | 2.0 | 67.6% |
| 13 barre, tarato sul titolo: segnali deboli scartati | 64 | 0.1 | +0.96% | 0.9 | 64.1% |
| 26 barre, generico (banda 2 ATR, nessun filtro) | 313 | 0.4 | +1.04% | 0.7 | 66.1% |
| 26 barre, **tarato sul titolo: BUY** | 148 | 0.2 | +3.72% | 1.8 | 74.3% |
| 26 barre, tarato sul titolo: segnali deboli scartati | 64 | 0.1 | -0.98% | -0.4 | 56.2% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, generico (banda 2 ATR, nessun filtro) | 608 | 0.5 | +0.26% | 0.4 | 59.9% |
| 4 barre, **tarato sul titolo: BUY** | 267 | 0.2 | +0.03% | 0.0 | 56.2% |
| 4 barre, tarato sul titolo: segnali deboli scartati | 128 | 0.1 | +1.25% | 1.7 | 64.8% |
| 13 barre, generico (banda 2 ATR, nessun filtro) | 601 | 0.5 | +1.09% | 1.2 | 66.7% |
| 13 barre, **tarato sul titolo: BUY** | 263 | 0.2 | +1.22% | 1.1 | 64.3% |
| 13 barre, tarato sul titolo: segnali deboli scartati | 127 | 0.1 | +0.89% | 0.7 | 69.3% |
| 26 barre, generico (banda 2 ATR, nessun filtro) | 598 | 0.5 | +0.44% | 0.3 | 66.1% |
| 26 barre, **tarato sul titolo: BUY** | 261 | 0.2 | +1.07% | 0.6 | 67.0% |
| 26 barre, tarato sul titolo: segnali deboli scartati | 126 | 0.1 | +0.69% | 0.4 | 69.8% |

### 3. Perché i BUY nascono solo sopra la banda

La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda tarata. Confronto con una barra qualsiasi dello stesso titolo nella stessa posizione. Tutti i titoli.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre, chiusura sopra la banda (candidati BUY) | 609 | +2.07% | +1.33% | +0.74% | 1.5 | 60.3% | 56.7% |
| 4 barre, chiusura dentro la banda | 1097 | +1.85% | +1.11% | +0.75% | 1.3 | 58.7% | 55.6% |
| 4 barre, chiusura sotto l'EMA | 2024 | +2.42% | +1.77% | +0.65% | 0.8 | 57.6% | 56.4% |
| 13 barre, chiusura sopra la banda (candidati BUY) | 602 | +5.47% | +3.95% | +1.52% | 2.0 | 66.1% | 60.6% |
| 13 barre, chiusura dentro la banda | 1093 | +4.62% | +3.31% | +1.32% | 1.5 | 65.5% | 59.4% |
| 13 barre, chiusura sotto l'EMA | 2009 | +5.19% | +4.55% | +0.64% | 0.5 | 59.0% | 59.7% |

### 4. Tenuta nel tempo (tutti i titoli)

Contro una barra qualsiasi dello stesso titolo nello stesso periodo.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, 1962-1989, generico | 185 | 0.4 | +0.90% | 1.4 | 57.8% |
| 4 barre, 1962-1989, **tarato sul titolo** | 106 | 0.2 | +1.41% | 1.6 | 60.4% |
| 4 barre, 1990-1999, generico | 189 | 0.6 | -0.44% | -0.4 | 59.3% |
| 4 barre, 1990-1999, **tarato sul titolo** | 79 | 0.2 | -0.83% | -0.6 | 55.7% |
| 4 barre, 2000-2009, generico | 116 | 0.3 | -1.96% | -2.0 | 46.6% |
| 4 barre, 2000-2009, **tarato sul titolo** | 43 | 0.1 | -2.42% | -1.5 | 41.9% |
| 4 barre, 2010-2019, generico | 266 | 0.5 | +1.14% | 1.2 | 70.3% |
| 4 barre, 2010-2019, **tarato sul titolo** | 107 | 0.2 | +1.26% | 1.0 | 69.2% |
| 4 barre, 2020-2026, generico | 168 | 0.5 | +1.05% | 0.7 | 58.9% |
| 4 barre, 2020-2026, **tarato sul titolo** | 82 | 0.2 | -0.31% | -0.2 | 56.1% |
| 13 barre, 1962-1989, generico | 185 | 0.4 | +1.11% | 0.9 | 65.9% |
| 13 barre, 1962-1989, **tarato sul titolo** | 106 | 0.2 | +0.90% | 0.6 | 65.1% |
| 13 barre, 1990-1999, generico | 189 | 0.6 | +0.01% | 0.0 | 67.2% |
| 13 barre, 1990-1999, **tarato sul titolo** | 79 | 0.2 | -1.02% | -0.7 | 59.5% |
| 13 barre, 2000-2009, generico | 116 | 0.3 | -1.66% | -1.1 | 55.2% |
| 13 barre, 2000-2009, **tarato sul titolo** | 43 | 0.1 | -0.34% | -0.1 | 62.8% |
| 13 barre, 2010-2019, generico | 266 | 0.5 | +1.59% | 1.3 | 71.1% |
| 13 barre, 2010-2019, **tarato sul titolo** | 107 | 0.2 | +1.79% | 1.2 | 73.8% |
| 13 barre, 2020-2026, generico | 159 | 0.5 | +1.92% | 0.7 | 67.3% |
| 13 barre, 2020-2026, **tarato sul titolo** | 76 | 0.2 | +1.62% | 0.5 | 61.8% |

### 5. Quanto può scendere ancora dopo un BUY

Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.

| Barre |  | Calo tipico (mediana) | Un caso su dieci scende oltre | Casi oltre -5% | Casi oltre -10% |
|---|---:|---:|---:|---:|---:|
| 4 | dopo un BUY | -4.2% | -12.8% | 43.4% | 16.8% |
| 4 | dopo una barra qualsiasi sopra la banda | -3.7% | -11.3% | 38.4% | 13.1% |
| 13 | dopo un BUY | -6.4% | -19.6% | 60.3% | 33.6% |
| 13 | dopo una barra qualsiasi sopra la banda | -6.5% | -19.3% | 59.2% | 31.9% |

### 6. Il SELL (trend rotto)

Rendimento dopo un SELL rispetto a una barra qualsiasi dello stesso titolo. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 206 | +2.82% | +1.25% | +1.57% | 1.5 | 66.5% | 55.4% |
| 13 barre | 205 | +3.04% | +3.53% | -0.49% | -0.3 | 62.0% | 58.5% |
| 26 barre | 205 | +6.62% | +7.06% | -0.44% | -0.2 | 61.0% | 60.8% |
| 52 barre | 202 | +10.27% | +14.53% | -4.27% | -1.4 | 62.4% | 63.9% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 361 | +2.74% | +1.47% | +1.28% | 1.2 | 60.4% | 56.3% |
| 13 barre | 360 | +5.47% | +4.20% | +1.27% | 1.0 | 65.0% | 60.2% |
| 26 barre | 355 | +9.76% | +8.37% | +1.38% | 0.8 | 66.8% | 63.5% |
| 52 barre | 352 | +17.92% | +17.47% | +0.46% | 0.1 | 67.3% | 67.3% |

Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), con commissioni dello 0.1% per lato. Valori mediani fra i titoli.

**Sviluppo**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 7.92% | -81% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 5.13% | -65% | 0.5 | 61% | 94% | 6% |

**Verifica**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 9.66% | -74% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 6.51% | -65% | 0.6 | 67% | 69% | 9% |

### 7. Scegliere i parametri titolo per titolo

Prova fatta solo su 1D: su 1W i segnali per titolo sono troppo pochi per scegliere fra combinazioni.

### 8. Stabilità al variare delle soglie di taratura

BUY contro una barra qualsiasi dello stesso titolo, 13 barre dopo. Una soglia spostata alla volta.

|  | Sviluppo: casi | Differenza | t | Verifica: casi | Differenza | t |
|---|---:|---:|---:|---:|---:|---:|
| **Default** | 148 | +2.56% | 2.0 | 263 | +1.22% | 1.1 |
| Banda al 20° percentile | 234 | +2.74% | 2.7 | 430 | +1.44% | 1.3 |
| Banda al 50° percentile | 80 | +2.37% | 1.5 | 123 | +0.08% | 0.1 |
| Ribasso profondo dal 70° percentile | 181 | +2.53% | 2.3 | 328 | +0.93% | 0.9 |
| Ribasso profondo dal 90° percentile | 132 | +2.63% | 1.9 | 238 | +1.40% | 1.1 |
| Volatilità alta dal 40° percentile | 157 | +2.52% | 2.1 | 286 | +1.12% | 1.0 |
| Volatilità alta dal 60° percentile | 138 | +2.79% | 2.1 | 248 | +1.20% | 1.1 |
| Ribasso dal massimo di 10 barre | 150 | +3.01% | 2.4 | 261 | +0.89% | 0.7 |
| Ribasso dal massimo di 40 barre | 137 | +3.12% | 2.3 | 235 | +1.53% | 1.2 |
| Taratura dopo 100 barre | 148 | +2.14% | 1.7 | 248 | +0.97% | 0.8 |
| Taratura dopo 500 barre | 148 | +2.63% | 2.0 | 295 | +1.26% | 1.1 |

### 9. Altre idee provate e scartate

Tutti i titoli. Confronto con una barra qualsiasi dello stesso titolo sopra l'EMA.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 13 barre | 42106 | +3.87% | +3.80% | +0.07% | 0.2 | 60.9% | 60.3% |
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 52 barre | 41253 | +14.61% | +15.72% | -1.11% | -1.4 | 66.6% | 67.4% |
| Vendere quando viene preso uno swing high, 13 barre | 4585 | +3.85% | +3.81% | +0.04% | 0.1 | 60.7% | 60.4% |
| Vendere quando viene preso uno swing high, 52 barre | 4493 | +16.60% | +15.83% | +0.77% | 0.9 | 67.9% | 67.3% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 13 barre | 8701 | +4.25% | +4.57% | -0.32% | -0.6 | 62.5% | 62.9% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 52 barre | 8524 | +20.51% | +19.44% | +1.07% | 0.8 | 72.2% | 70.9% |

Una regola di vendita utile dovrebbe avere una differenza chiaramente negativa.

### 10. Dettaglio per titolo

La colonna della banda mostra l'ampiezza che l'indicatore usa oggi su ogni titolo.

<details><summary>Apri la tabella</summary>

| Titolo | Banda oggi (ATR) | BUY | BUY all'anno | Deboli scartati | SELL | Rendimento medio 13 barre dopo un BUY | Rendimento medio 13 barre di una barra qualsiasi |
|---|---:|---:|---:|---:|---:|---:|---:|
| SPY | 4.4 | 6 | 0.2 | 6 | 5 | +3.40% | +2.38% |
| AAPL | 3.4 | 11 | 0.2 | 2 | 10 | +10.95% | +7.86% |
| JPM | 2.5 | 12 | 0.3 | 8 | 15 | +12.15% | +3.59% |
| XOM | 2.9 | 18 | 0.3 | 6 | 14 | +6.57% | +2.36% |
| KO | 3.4 | 4 | 0.1 | 6 | 10 | +8.46% | +2.99% |
| GE | 2.9 | 19 | 0.3 | 4 | 19 | +12.03% | +2.82% |
| INTC | 2.1 | 11 | 0.2 | 2 | 19 | -3.26% | +5.29% |
| BA | 2.9 | 12 | 0.2 | 3 | 15 | +4.70% | +3.63% |
| NKE | 3.4 | 4 | 0.1 | 2 | 11 | +1.10% | +5.05% |
| F | 2.2 | 10 | 0.2 | 0 | 15 | +0.69% | +2.88% |
| ENI.MI | 1.7 | 2 | 0.1 | 2 | 12 | +5.61% | +1.57% |
| ISP.MI | 2.8 | 2 | 0.1 | 9 | 7 | +12.49% | +1.72% |
| SAP.DE | 2.4 | 10 | 0.3 | 1 | 10 | +6.60% | +2.90% |
| CSCO | 2.9 | 2 | 0.1 | 2 | 8 | +18.34% | +4.94% |
| PFE | 2.7 | 8 | 0.1 | 4 | 12 | +6.00% | +2.83% |
| CAT | 2.3 | 21 | 0.3 | 7 | 25 | +2.70% | +3.35% |
| QQQ | 4.7 | 10 | 0.4 | 2 | 4 | +6.19% | +4.27% |
| IWM | 2.9 | 7 | 0.3 | 6 | 8 | +1.06% | +2.42% |
| MSFT | 4.2 | 5 | 0.1 | 4 | 5 | +2.98% | +5.99% |
| NVDA | 3.7 | 7 | 0.3 | 4 | 9 | +4.13% | +12.55% |
| AMZN | 3.7 | 5 | 0.2 | 3 | 5 | +6.30% | +8.47% |
| GOOGL | 4.0 | 8 | 0.4 | 4 | 5 | +3.27% | +5.90% |
| BAC | 2.8 | 8 | 0.1 | 4 | 15 | +6.95% | +3.74% |
| C | 2.7 | 5 | 0.1 | 1 | 13 | -10.57% | +3.28% |
| CVX | 2.2 | 24 | 0.4 | 4 | 28 | +2.46% | +2.29% |
| JNJ | 3.2 | 6 | 0.1 | 6 | 11 | +6.66% | +3.48% |
| MRK | 2.9 | 13 | 0.2 | 5 | 14 | +11.36% | +2.96% |
| PEP | 2.8 | 15 | 0.3 | 4 | 14 | +2.53% | +3.06% |
| PG | 2.8 | 19 | 0.3 | 3 | 18 | +3.76% | +2.73% |
| WMT | 3.3 | 7 | 0.1 | 1 | 8 | +6.77% | +5.62% |
| HD | 3.2 | 11 | 0.2 | 5 | 10 | +9.05% | +5.87% |
| MCD | 3.6 | 12 | 0.2 | 6 | 10 | +8.81% | +4.17% |
| DIS | 2.9 | 6 | 0.1 | 10 | 12 | -1.50% | +4.48% |
| MMM | 2.7 | 10 | 0.2 | 6 | 16 | +5.65% | +2.30% |
| IBM | 2.7 | 12 | 0.2 | 3 | 18 | +1.37% | +2.31% |
| ORCL | 2.8 | 9 | 0.2 | 5 | 11 | +12.34% | +6.49% |
| T | 2.5 | 4 | 0.1 | 6 | 8 | -2.50% | +1.35% |
| VZ | 2.0 | 8 | 0.2 | 4 | 16 | +4.56% | +1.21% |
| AMD | 2.3 | 8 | 0.2 | 3 | 13 | +22.69% | +8.07% |
| ADBE | 2.4 | 7 | 0.2 | 8 | 19 | +13.53% | +6.15% |
| UNH | 3.9 | 2 | 0.0 | 3 | 7 | +28.88% | +7.36% |
| NFLX | 3.9 | 1 | 0.0 | 2 | 6 | +20.77% | +10.82% |
| TSLA | 2.3 | 4 | 0.2 | 1 | 4 | +17.00% | +11.95% |
| META | 4.0 | 1 | 0.1 | 1 | 3 | +20.83% | +6.55% |
| UCG.MI | 3.8 | 2 | 0.1 | 2 | 4 | +10.78% | +1.97% |
| ENEL.MI | 1.8 | 7 | 0.3 | 1 | 11 | -4.93% | +1.52% |
| STLAM.MI | 2.5 | 6 | 0.2 | 1 | 8 | +0.09% | +3.61% |
| LDO.MI | 2.8 | 4 | 0.2 | 2 | 7 | +4.22% | +4.66% |
| SIE.DE | 1.9 | 5 | 0.2 | 5 | 15 | +8.11% | +2.32% |
| MC.PA | 2.9 | 5 | 0.2 | 1 | 3 | +1.53% | +3.11% |
| ASML.AS | 3.1 | 6 | 0.2 | 2 | 4 | -7.01% | +6.24% |

</details>

