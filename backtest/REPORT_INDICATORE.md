# Liquidity Buy Zones: quanto valgono i segnali

Generato da `backtest/make_indicator_report.py`. Dati Yahoo Finance fino al 2026-11-30, prezzi rettificati per gli split ma non per i dividendi (come il grafico TradingView con ADJ disattivato).

L'indicatore non apre operazioni. Qui si misura cosa fa il prezzo dopo un segnale, comprando all'apertura della barra successiva, rispetto a una barra qualsiasi. `t` è la significatività della differenza (errori raggruppati per mese): sopra 2 è difficile che sia un caso.

- **Titoli di sviluppo** (16): SPY, AAPL, JPM, XOM, KO, GE, INTC, BA, NKE, F, ENI.MI, ISP.MI, SAP.DE, CSCO, PFE, CAT.
- **Titoli di verifica** (35): QQQ, IWM, MSFT, NVDA, AMZN, GOOGL, BAC, C, CVX, JNJ, MRK, PEP, PG, WMT, HD, MCD, DIS, MMM, IBM, ORCL, T, VZ, AMD, ADBE, UNH, NFLX, TSLA, META, UCG.MI, ENEL.MI, STLAM.MI, LDO.MI, SIE.DE, MC.PA, ASML.AS.

Le regole di base (swing a 5 barre, EMA 200) sono state scelte sui titoli di sviluppo. L'ampiezza della banda (2 ATR) è stata scelta guardando entrambi i gruppi, quindi per quel parametro i titoli di verifica non sono un controllo indipendente: conta di più la tenuta nei diversi periodi.

Tutti i titoli esistono ancora oggi e molti sono stati scelti perché famosi (survivorship bias). Questo gonfia soprattutto i rendimenti a 6-12 mesi e il confronto con il buy & hold.


## Timeframe 1D

Parametri di default: swing 5 barre, EMA 200, banda da EMA a EMA + 2 ATR.

### 1. Dopo un BUY il prezzo sale più del solito?

Confronto con una barra qualsiasi in cui il prezzo chiude sopra la banda: così la differenza misura il ribasso sulla liquidità, non il semplice fatto di essere in un trend forte.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1620 | +0.78% | +0.31% | +0.47% | 2.7 | 57.1% | 53.0% |
| 20 barre | 1615 | +1.91% | +1.22% | +0.70% | 2.3 | 59.8% | 57.1% |
| 60 barre | 1604 | +4.55% | +3.88% | +0.67% | 1.2 | 62.5% | 61.1% |
| 120 barre | 1590 | +8.94% | +8.08% | +0.86% | 1.1 | 65.8% | 64.4% |
| 250 barre | 1567 | +17.39% | +17.01% | +0.37% | 0.3 | 67.8% | 67.9% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 3104 | +0.76% | +0.35% | +0.42% | 3.7 | 56.3% | 53.0% |
| 20 barre | 3101 | +2.09% | +1.37% | +0.72% | 3.0 | 60.4% | 56.3% |
| 60 barre | 3087 | +4.86% | +4.27% | +0.59% | 1.1 | 61.5% | 60.7% |
| 120 barre | 3062 | +9.41% | +8.88% | +0.53% | 0.7 | 65.0% | 64.4% |
| 250 barre | 3022 | +19.78% | +19.26% | +0.52% | 0.4 | 69.9% | 69.1% |

### 2. Perché i BUY nascono solo sopra la banda

La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda. Confronto con una barra qualsiasi nella stessa posizione. Tutti i titoli.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre, chiusura sopra la banda (BUY) | 4724 | +0.77% | +0.34% | +0.43% | 3.9 | 56.6% | 53.0% |
| 5 barre, chiusura dentro la banda | 3688 | +0.51% | +0.30% | +0.21% | 1.8 | 54.7% | 53.1% |
| 5 barre, chiusura sotto l'EMA | 14312 | +0.45% | +0.35% | +0.10% | 0.8 | 52.7% | 51.8% |
| 20 barre, chiusura sopra la banda (BUY) | 4716 | +2.03% | +1.32% | +0.71% | 3.2 | 60.2% | 56.6% |
| 20 barre, chiusura dentro la banda | 3679 | +1.27% | +1.07% | +0.20% | 0.8 | 56.2% | 56.1% |
| 20 barre, chiusura sotto l'EMA | 14272 | +1.59% | +1.28% | +0.31% | 0.9 | 56.5% | 55.3% |

### 3. Tenuta nel tempo dei BUY (tutti i titoli)

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre, 1962-1989 | 1082 | +0.69% | +0.37% | +0.32% | 1.0 | 55.8% | 51.1% |
| 5 barre, 1990-1999 | 876 | +1.46% | +0.55% | +0.91% | 4.4 | 60.6% | 53.5% |
| 5 barre, 2000-2009 | 749 | +0.62% | +0.22% | +0.40% | 1.5 | 56.7% | 52.3% |
| 5 barre, 2010-2019 | 1214 | +0.63% | +0.23% | +0.40% | 2.2 | 56.5% | 54.4% |
| 5 barre, 2020-2026 | 803 | +0.48% | +0.32% | +0.16% | 0.7 | 53.2% | 54.1% |
| 20 barre, 1962-1989 | 1082 | +1.87% | +1.38% | +0.48% | 1.0 | 58.1% | 56.0% |
| 20 barre, 1990-1999 | 876 | +3.20% | +2.22% | +0.98% | 1.7 | 64.2% | 58.7% |
| 20 barre, 2000-2009 | 749 | +1.34% | +0.79% | +0.55% | 0.9 | 57.7% | 54.7% |
| 20 barre, 2010-2019 | 1214 | +1.71% | +1.00% | +0.70% | 1.8 | 60.2% | 57.1% |
| 20 barre, 2020-2026 | 795 | +2.10% | +1.21% | +0.89% | 1.8 | 60.9% | 56.2% |

### 4. Quanto può scendere ancora dopo un BUY

Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.

| Barre |  | Calo tipico (mediana) | Un caso su dieci scende oltre | Casi oltre -5% | Casi oltre -10% |
|---|---:|---:|---:|---:|---:|
| 20 | dopo un BUY | -3.9% | -11.8% | 40.4% | 14.0% |
| 20 | dopo una barra qualsiasi sopra la banda | -3.8% | -11.6% | 39.6% | 13.9% |
| 60 | dopo un BUY | -6.3% | -19.1% | 58.1% | 31.0% |
| 60 | dopo una barra qualsiasi sopra la banda | -6.4% | -19.0% | 59.0% | 31.5% |

### 5. Il SELL (trend rotto)

Rendimento dopo un SELL rispetto a una barra qualsiasi. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1277 | +0.27% | +0.30% | -0.03% | -0.1 | 55.1% | 52.3% |
| 20 barre | 1272 | +0.83% | +1.12% | -0.30% | -0.9 | 56.9% | 55.8% |
| 60 barre | 1267 | +2.86% | +3.36% | -0.50% | -0.9 | 58.9% | 59.0% |
| 120 barre | 1264 | +6.27% | +6.88% | -0.62% | -0.7 | 60.7% | 61.3% |
| 250 barre | 1250 | +11.73% | +15.09% | -3.36% | -2.6 | 62.7% | 64.5% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 2373 | +0.47% | +0.36% | +0.11% | 0.8 | 53.2% | 52.8% |
| 20 barre | 2365 | +1.25% | +1.34% | -0.09% | -0.3 | 56.2% | 56.2% |
| 60 barre | 2352 | +3.44% | +4.03% | -0.59% | -1.2 | 60.2% | 60.2% |
| 120 barre | 2341 | +7.46% | +8.26% | -0.79% | -1.0 | 63.3% | 63.3% |
| 250 barre | 2311 | +14.79% | +18.03% | -3.24% | -2.5 | 66.1% | 67.5% |

Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), con commissioni dello 0.1% per lato. Valori mediani fra i titoli.

**Sviluppo**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 8.85% | -82% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 5.38% | -64% | 3.3 | 56% | 81% | 6% |

**Verifica**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 9.87% | -77% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 6.14% | -61% | 3.3 | 59% | 77% | 11% |

### 6. Idee provate e scartate

Tutti i titoli. Confronto con una barra qualsiasi sopra l'EMA.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 20 barre | 189859 | +1.35% | +1.26% | +0.09% | 0.6 | 56.8% | 56.5% |
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 250 barre | 185447 | +16.83% | +17.37% | -0.54% | -0.7 | 67.5% | 67.7% |
| Vendere quando viene preso uno swing high, 20 barre | 22568 | +1.15% | +1.26% | -0.11% | -0.7 | 56.4% | 56.5% |
| Vendere quando viene preso uno swing high, 250 barre | 22091 | +17.29% | +17.37% | -0.09% | -0.1 | 67.6% | 67.7% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 20 barre | 50382 | +1.49% | +1.26% | +0.23% | 1.1 | 56.6% | 56.5% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 250 barre | 49672 | +24.18% | +17.37% | +6.81% | 5.0 | 72.4% | 67.7% |

Per le due regole di vendita un segnale utile dovrebbe avere una differenza negativa: non ce l'ha.

### 7. Dettaglio per titolo

<details><summary>Apri la tabella</summary>

| Titolo | BUY | BUY all'anno | SELL | Rendimento medio 20 barre dopo un BUY | Rendimento medio 20 barre sopra la banda |
|---|---:|---:|---:|---:|---:|
| SPY | 107 | 3.2 | 47 | +1.21% | +0.79% |
| AAPL | 105 | 2.3 | 67 | +3.33% | +2.65% |
| JPM | 109 | 2.3 | 75 | +0.80% | +0.83% |
| XOM | 116 | 1.8 | 125 | +2.31% | +0.56% |
| KO | 141 | 2.2 | 115 | +1.57% | +0.99% |
| GE | 147 | 2.3 | 104 | +1.43% | +0.82% |
| INTC | 90 | 1.9 | 80 | +0.07% | +1.83% |
| BA | 130 | 2.0 | 105 | +1.64% | +1.52% |
| NKE | 107 | 2.3 | 67 | +2.23% | +1.45% |
| F | 82 | 1.5 | 81 | +2.72% | +1.59% |
| ENI.MI | 48 | 1.5 | 53 | +1.90% | +0.38% |
| ISP.MI | 68 | 2.1 | 45 | +0.96% | +1.20% |
| SAP.DE | 64 | 2.2 | 52 | +0.83% | -0.12% |
| CSCO | 93 | 2.5 | 47 | +6.14% | +2.86% |
| PFE | 87 | 1.6 | 91 | +2.16% | +1.01% |
| CAT | 126 | 1.9 | 123 | +1.47% | +0.85% |
| QQQ | 87 | 3.1 | 37 | +1.29% | +0.91% |
| IWM | 67 | 2.5 | 43 | +1.21% | +0.38% |
| MSFT | 103 | 2.5 | 65 | +2.25% | +2.10% |
| NVDA | 70 | 2.5 | 33 | +4.44% | +4.22% |
| AMZN | 71 | 2.4 | 48 | +3.37% | +3.36% |
| GOOGL | 74 | 3.3 | 34 | +1.49% | +1.43% |
| BAC | 118 | 2.2 | 86 | +2.49% | +0.81% |
| C | 99 | 2.0 | 74 | +1.63% | +1.16% |
| CVX | 116 | 1.8 | 121 | +0.77% | +0.18% |
| JNJ | 146 | 2.2 | 106 | +1.77% | +1.01% |
| MRK | 136 | 2.1 | 91 | +1.17% | +1.21% |
| PEP | 126 | 2.3 | 106 | +0.21% | +0.40% |
| PG | 138 | 2.1 | 129 | +0.90% | +0.48% |
| WMT | 120 | 2.2 | 87 | +2.62% | +1.72% |
| HD | 105 | 2.3 | 73 | +2.31% | +2.03% |
| MCD | 143 | 2.4 | 104 | +1.56% | +0.94% |
| DIS | 142 | 2.2 | 108 | +0.83% | +1.37% |
| MMM | 117 | 1.8 | 109 | +0.89% | +0.25% |
| IBM | 133 | 2.0 | 130 | +0.79% | +0.59% |
| ORCL | 95 | 2.3 | 69 | +4.86% | +2.11% |
| T | 74 | 1.7 | 75 | +1.82% | +0.52% |
| VZ | 64 | 1.5 | 85 | +1.01% | +0.21% |
| AMD | 87 | 1.9 | 80 | +6.38% | +3.06% |
| ADBE | 79 | 2.0 | 64 | +2.21% | +1.42% |
| UNH | 108 | 2.6 | 53 | +2.95% | +1.93% |
| NFLX | 65 | 2.7 | 28 | +5.09% | +3.92% |
| TSLA | 23 | 1.4 | 34 | -0.96% | +4.26% |
| META | 44 | 3.0 | 20 | +4.03% | +2.25% |
| UCG.MI | 40 | 1.5 | 42 | +1.62% | +0.94% |
| ENEL.MI | 45 | 1.7 | 45 | +0.88% | +0.14% |
| STLAM.MI | 41 | 1.5 | 30 | +3.02% | +2.36% |
| LDO.MI | 43 | 2.0 | 34 | +4.67% | +1.12% |
| SIE.DE | 63 | 2.1 | 59 | +1.11% | +0.61% |
| MC.PA | 47 | 1.7 | 38 | +2.76% | +0.64% |
| ASML.AS | 75 | 2.6 | 36 | +4.87% | +3.39% |

</details>


## Timeframe 1W

Parametri di default: swing 5 barre, EMA 200, banda da EMA a EMA + 2 ATR.

### 1. Dopo un BUY il prezzo sale più del solito?

Confronto con una barra qualsiasi in cui il prezzo chiude sopra la banda: così la differenza misura il ribasso sulla liquidità, non il semplice fatto di essere in un trend forte.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 316 | +2.29% | +1.22% | +1.07% | 2.1 | 61.7% | 56.5% |
| 13 barre | 314 | +5.09% | +3.74% | +1.35% | 1.6 | 66.2% | 59.8% |
| 26 barre | 313 | +7.93% | +7.51% | +0.42% | 0.3 | 66.1% | 63.0% |
| 52 barre | 308 | +12.53% | +15.01% | -2.47% | -1.2 | 65.6% | 66.6% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 608 | +1.84% | +1.41% | +0.43% | 0.7 | 59.9% | 57.0% |
| 13 barre | 601 | +5.58% | +4.15% | +1.43% | 1.6 | 66.7% | 61.4% |
| 26 barre | 598 | +9.41% | +8.49% | +0.92% | 0.7 | 66.1% | 65.0% |
| 52 barre | 588 | +15.11% | +17.56% | -2.45% | -1.3 | 68.7% | 69.1% |

### 2. Perché i BUY nascono solo sopra la banda

La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda. Confronto con una barra qualsiasi nella stessa posizione. Tutti i titoli.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre, chiusura sopra la banda (BUY) | 924 | +1.99% | +1.35% | +0.65% | 1.4 | 60.5% | 56.8% |
| 4 barre, chiusura dentro la banda | 782 | +1.85% | +1.18% | +0.68% | 1.1 | 57.8% | 55.5% |
| 4 barre, chiusura sotto l'EMA | 2024 | +2.42% | +1.75% | +0.67% | 0.8 | 57.6% | 56.1% |
| 13 barre, chiusura sopra la banda (BUY) | 915 | +5.41% | +4.01% | +1.40% | 2.0 | 66.6% | 60.8% |
| 13 barre, chiusura dentro la banda | 780 | +4.35% | +3.37% | +0.98% | 1.1 | 64.7% | 59.5% |
| 13 barre, chiusura sotto l'EMA | 2009 | +5.19% | +4.53% | +0.66% | 0.5 | 59.0% | 59.3% |

### 3. Tenuta nel tempo dei BUY (tutti i titoli)

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre, 1962-1989 | 185 | +2.29% | +1.50% | +0.80% | 1.2 | 57.8% | 56.3% |
| 4 barre, 1990-1999 | 189 | +1.86% | +2.15% | -0.29% | -0.3 | 59.3% | 59.5% |
| 4 barre, 2000-2009 | 116 | -1.18% | +0.24% | -1.42% | -1.5 | 46.6% | 53.0% |
| 4 barre, 2010-2019 | 266 | +2.71% | +1.22% | +1.49% | 1.7 | 70.3% | 58.0% |
| 4 barre, 2020-2026 | 168 | +2.88% | +1.29% | +1.59% | 1.1 | 58.9% | 55.5% |
| 13 barre, 1962-1989 | 185 | +5.03% | +4.17% | +0.85% | 0.7 | 65.9% | 61.1% |
| 13 barre, 1990-1999 | 189 | +6.49% | +6.14% | +0.35% | 0.3 | 67.2% | 65.4% |
| 13 barre, 2000-2009 | 116 | +0.58% | +0.95% | -0.37% | -0.2 | 55.2% | 53.3% |
| 13 barre, 2010-2019 | 266 | +5.74% | +3.45% | +2.29% | 2.1 | 71.1% | 61.3% |
| 13 barre, 2020-2026 | 159 | +7.56% | +4.66% | +2.90% | 1.1 | 67.3% | 60.5% |

### 4. Quanto può scendere ancora dopo un BUY

Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.

| Barre |  | Calo tipico (mediana) | Un caso su dieci scende oltre | Casi oltre -5% | Casi oltre -10% |
|---|---:|---:|---:|---:|---:|
| 4 | dopo un BUY | -4.2% | -12.6% | 42.1% | 16.5% |
| 4 | dopo una barra qualsiasi sopra la banda | -3.7% | -11.3% | 38.5% | 13.2% |
| 13 | dopo un BUY | -6.4% | -19.3% | 59.7% | 33.6% |
| 13 | dopo una barra qualsiasi sopra la banda | -6.5% | -19.5% | 59.5% | 32.3% |

### 5. Il SELL (trend rotto)

Rendimento dopo un SELL rispetto a una barra qualsiasi. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 231 | +2.44% | +1.25% | +1.19% | 1.2 | 64.5% | 55.8% |
| 13 barre | 229 | +3.28% | +3.53% | -0.24% | -0.2 | 62.9% | 59.0% |
| 26 barre | 229 | +6.25% | +7.04% | -0.78% | -0.4 | 59.8% | 61.3% |
| 52 barre | 226 | +9.74% | +14.54% | -4.80% | -1.6 | 60.2% | 64.5% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 416 | +2.53% | +1.52% | +1.01% | 1.0 | 60.3% | 56.8% |
| 13 barre | 415 | +5.19% | +4.33% | +0.86% | 0.7 | 64.1% | 60.9% |
| 26 barre | 409 | +9.55% | +8.63% | +0.92% | 0.6 | 66.0% | 64.2% |
| 52 barre | 403 | +17.83% | +18.02% | -0.19% | -0.1 | 67.0% | 68.3% |

Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), con commissioni dello 0.1% per lato. Valori mediani fra i titoli.

**Sviluppo**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 7.92% | -81% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 4.99% | -67% | 0.6 | 62% | 94% | 6% |

**Verifica**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 9.66% | -74% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 6.60% | -63% | 0.7 | 71% | 71% | 9% |

### 6. Idee provate e scartate

Tutti i titoli. Confronto con una barra qualsiasi sopra l'EMA.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 13 barre | 42106 | +3.87% | +3.87% | -0.00% | -0.0 | 60.9% | 60.5% |
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 52 barre | 41253 | +14.61% | +16.12% | -1.51% | -1.9 | 66.6% | 67.6% |
| Vendere quando viene preso uno swing high, 13 barre | 4585 | +3.85% | +3.87% | -0.03% | -0.1 | 60.7% | 60.5% |
| Vendere quando viene preso uno swing high, 52 barre | 4493 | +16.60% | +16.12% | +0.48% | 0.5 | 67.9% | 67.6% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 13 barre | 8701 | +4.25% | +3.87% | +0.38% | 0.7 | 62.5% | 60.5% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 52 barre | 8524 | +20.51% | +16.12% | +4.38% | 3.4 | 72.2% | 67.6% |

Per le due regole di vendita un segnale utile dovrebbe avere una differenza negativa: non ce l'ha.

### 7. Dettaglio per titolo

<details><summary>Apri la tabella</summary>

| Titolo | BUY | BUY all'anno | SELL | Rendimento medio 13 barre dopo un BUY | Rendimento medio 13 barre sopra la banda |
|---|---:|---:|---:|---:|---:|
| SPY | 23 | 0.7 | 7 | +3.78% | +2.50% |
| AAPL | 16 | 0.3 | 10 | +7.90% | +7.32% |
| JPM | 21 | 0.4 | 16 | +9.00% | +2.81% |
| XOM | 37 | 0.6 | 16 | +6.18% | +2.54% |
| KO | 27 | 0.4 | 12 | +4.99% | +3.86% |
| GE | 28 | 0.4 | 20 | +8.58% | +3.94% |
| INTC | 15 | 0.3 | 20 | +4.02% | +5.63% |
| BA | 27 | 0.4 | 20 | +5.92% | +3.93% |
| NKE | 21 | 0.5 | 12 | +4.81% | +4.97% |
| F | 13 | 0.2 | 16 | +1.89% | +3.88% |
| ENI.MI | 4 | 0.1 | 13 | +4.57% | +1.82% |
| ISP.MI | 15 | 0.5 | 7 | +2.36% | +1.85% |
| SAP.DE | 10 | 0.3 | 10 | +1.38% | +1.27% |
| CSCO | 12 | 0.3 | 10 | +5.09% | +6.70% |
| PFE | 18 | 0.3 | 17 | +1.86% | +3.74% |
| CAT | 32 | 0.5 | 26 | +3.39% | +1.57% |
| QQQ | 17 | 0.6 | 5 | +10.43% | +4.02% |
| IWM | 17 | 0.6 | 8 | +3.23% | +0.95% |
| MSFT | 24 | 0.6 | 9 | +14.51% | +7.38% |
| NVDA | 15 | 0.5 | 9 | +2.08% | +14.68% |
| AMZN | 17 | 0.6 | 5 | +15.58% | +6.45% |
| GOOGL | 14 | 0.6 | 5 | +5.13% | +4.79% |
| BAC | 24 | 0.4 | 16 | +5.73% | +2.33% |
| C | 10 | 0.2 | 15 | +2.02% | +3.22% |
| CVX | 29 | 0.4 | 27 | +3.19% | +1.75% |
| JNJ | 32 | 0.5 | 18 | +4.81% | +3.69% |
| MRK | 29 | 0.4 | 19 | +5.76% | +3.57% |
| PEP | 28 | 0.5 | 16 | +2.35% | +2.62% |
| PG | 31 | 0.5 | 23 | +3.14% | +2.50% |
| WMT | 20 | 0.4 | 14 | +9.43% | +6.70% |
| HD | 25 | 0.6 | 15 | +5.97% | +5.81% |
| MCD | 33 | 0.5 | 10 | +7.65% | +3.78% |
| DIS | 28 | 0.4 | 20 | +3.39% | +3.97% |
| MMM | 24 | 0.4 | 18 | +3.24% | +1.64% |
| IBM | 26 | 0.4 | 22 | +2.52% | +2.24% |
| ORCL | 20 | 0.5 | 13 | +3.13% | +5.81% |
| T | 16 | 0.4 | 10 | +4.66% | +1.80% |
| VZ | 14 | 0.3 | 18 | +6.72% | +1.07% |
| AMD | 11 | 0.2 | 15 | +15.07% | +7.95% |
| ADBE | 15 | 0.4 | 16 | +12.22% | +4.86% |
| UNH | 15 | 0.4 | 8 | +4.46% | +5.80% |
| NFLX | 11 | 0.4 | 7 | +10.45% | +8.54% |
| TSLA | 6 | 0.4 | 5 | +14.18% | +7.53% |
| META | 5 | 0.3 | 3 | +6.10% | +4.29% |
| UCG.MI | 4 | 0.1 | 4 | +10.67% | +8.18% |
| ENEL.MI | 6 | 0.2 | 9 | -4.28% | +0.53% |
| STLAM.MI | 9 | 0.3 | 8 | -1.63% | +3.04% |
| LDO.MI | 6 | 0.3 | 7 | +3.10% | +6.51% |
| SIE.DE | 9 | 0.3 | 13 | +2.74% | -0.51% |
| MC.PA | 9 | 0.3 | 3 | +1.46% | +3.35% |
| ASML.AS | 15 | 0.5 | 4 | -1.50% | +5.51% |

</details>

