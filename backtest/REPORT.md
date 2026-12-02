# Liquidity Dip Buyer: risultati dei backtest

Generato da `backtest/make_report.py`. Dati Yahoo Finance fino al 2026-11-30, prezzi rettificati per gli split ma non per i dividendi (come il grafico TradingView con ADJ disattivato). Commissioni 0,1% per lato, nessuno slippage, 100% del capitale per operazione, nessuna leva.

- **Titoli di sviluppo** (16): SPY, AAPL, JPM, XOM, KO, GE, INTC, BA, NKE, F, ENI.MI, ISP.MI, SAP.DE, CSCO, PFE, CAT. Regole e parametri sono stati scelti guardando solo questi.
- **Titoli di verifica** (35): QQQ, IWM, MSFT, NVDA, AMZN, GOOGL, BAC, C, CVX, JNJ, MRK, PEP, PG, WMT, HD, MCD, DIS, MMM, IBM, ORCL, T, VZ, AMD, ADBE, UNH, NFLX, TSLA, META, UCG.MI, ENEL.MI, STLAM.MI, LDO.MI, SIE.DE, MC.PA, ASML.AS. Usati solo per controllare che i risultati reggano su titoli mai visti.

Tutti i titoli esistono ancora oggi e molti sono stati scelti perché famosi: è un campione favorevole (survivorship bias). I confronti con il buy & hold vanno letti sapendo che su titoli falliti o delistati il quadro sarebbe peggiore per entrambi.


## Timeframe 1D

Parametri di default: swing 5 barre, EMA 200, stop 6 ATR, uscita sulla liquidità opposta, solo long.

### 1. Il segnale d'acquisto ha un vantaggio statistico?

Rendimento ottenuto comprando all'apertura successiva al segnale e tenendo per N barre, confrontato con quello di una barra qualsiasi in cui il titolo è sopra l'EMA di trend. `t` è la significatività della differenza (errori raggruppati per mese; sopra 2 è difficile che sia un caso).

**Sviluppo**

| Barre dopo l'ingresso | Segnali | Rendimento medio dopo il segnale | Rendimento medio di una barra qualsiasi in uptrend | Differenza | t | Positivi dopo il segnale | Positivi in generale |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 | 2872 | +0.70% | +0.30% | +0.40% | 3.1 | 56.5% | 52.9% |
| 10 | 2867 | +0.99% | +0.58% | +0.41% | 2.3 | 57.1% | 54.4% |
| 20 | 2863 | +1.58% | +1.14% | +0.44% | 1.7 | 58.3% | 56.6% |

**Verifica**

| Barre dopo l'ingresso | Segnali | Rendimento medio dopo il segnale | Rendimento medio di una barra qualsiasi in uptrend | Differenza | t | Positivi dopo il segnale | Positivi in generale |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 | 5540 | +0.63% | +0.34% | +0.29% | 2.9 | 55.4% | 53.1% |
| 10 | 5535 | +0.97% | +0.67% | +0.29% | 1.9 | 55.3% | 54.6% |
| 20 | 5532 | +1.76% | +1.32% | +0.44% | 2.0 | 58.5% | 56.4% |

### 2. Strategia completa e varianti

Statistiche su tutte le operazioni di tutti i titoli. CAGR e drawdown sono la mediana fra i titoli, ognuno operato da solo con tutto il capitale. `Titoli in utile` è la quota di titoli su cui la strategia chiude in guadagno.

**Sviluppo** (buy & hold degli stessi titoli: CAGR mediano 8.62%, max drawdown mediano -82%)

| Variante | Operazioni | In utile | Profit factor | Media/op. | Barre/op. | CAGR mediano | Max DD mediano | Tempo a mercato | Titoli in utile |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Default** | 1797 | 70.1% | 1.42 | +1.08% | 22 | 1.15% | -54% | 20% | 94% |
| Senza stop | 1774 | 71.8% | 1.76 | +1.60% | 28 | 2.77% | -53% | 25% | 88% |
| Stop stretto (3 ATR) | 1953 | 59.3% | 1.26 | +0.70% | 15 | 0.67% | -55% | 15% | 69% |
| + sweep classico (chiusura oltre il livello) | 1094 | 69.8% | 1.40 | +1.01% | 21 | 0.99% | -39% | 12% | 62% |
| + filtro volume | 1436 | 69.9% | 1.41 | +1.08% | 23 | 0.91% | -48% | 17% | 81% |
| Senza filtro di trend | 3429 | 67.5% | 1.29 | +0.94% | 24 | 2.35% | -74% | 41% | 62% |
| Uscita su rottura del trend invece che sulla liquidità | 820 | 30.9% | 3.22 | +6.80% | 79 | 3.08% | -53% | 33% | 100% |
| Long e short | 2796 | 65.2% | 1.02 | +0.08% | 23 | -1.56% | -82% | 34% | 44% |
| Solo short | 999 | 56.5% | 0.66 | -1.73% | 26 | -3.31% | -85% | 13% | 31% |

**Verifica** (buy & hold degli stessi titoli: CAGR mediano 9.66%, max drawdown mediano -77%)

| Variante | Operazioni | In utile | Profit factor | Media/op. | Barre/op. | CAGR mediano | Max DD mediano | Tempo a mercato | Titoli in utile |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Default** | 3435 | 70.6% | 1.54 | +1.37% | 22 | 1.60% | -48% | 21% | 91% |
| Senza stop | 3382 | 72.1% | 1.82 | +1.79% | 27 | 3.06% | -56% | 25% | 91% |
| Stop stretto (3 ATR) | 3754 | 60.1% | 1.33 | +0.89% | 16 | 1.17% | -45% | 16% | 77% |
| + sweep classico (chiusura oltre il livello) | 2125 | 70.8% | 1.51 | +1.26% | 21 | 0.94% | -42% | 12% | 83% |
| + filtro volume | 2763 | 69.7% | 1.49 | +1.29% | 22 | 1.00% | -41% | 17% | 80% |
| Senza filtro di trend | 6301 | 69.0% | 1.40 | +1.27% | 23 | 3.47% | -72% | 40% | 86% |
| Uscita su rottura del trend invece che sulla liquidità | 1555 | 30.8% | 3.41 | +8.03% | 81 | 3.53% | -53% | 35% | 89% |
| Long e short | 5227 | 65.0% | 1.09 | +0.30% | 23 | -0.78% | -76% | 33% | 37% |
| Solo short | 1792 | 54.3% | 0.66 | -1.75% | 26 | -2.70% | -72% | 12% | 11% |

### 3. Stabilità nel tempo (default, tutti i titoli)

| Periodo | Titoli | Operazioni | In utile | Profit factor | Media/op. | CAGR mediano | Max DD mediano | B&H CAGR mediano | B&H max DD mediano |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1962-1989 | 31 | 1156 | 71.5% | 1.48 | +1.23% | 2.06% | -36% | 11.39% | -63% |
| 1990-1999 | 39 | 941 | 74.9% | 2.01 | +2.41% | 4.88% | -27% | 19.06% | -45% |
| 2000-2009 | 49 | 936 | 66.5% | 1.11 | +0.34% | -0.34% | -33% | -1.61% | -74% |
| 2010-2019 | 51 | 1367 | 69.5% | 1.44 | +0.96% | 1.46% | -27% | 9.71% | -37% |
| 2020-2026 | 51 | 843 | 69.8% | 1.58 | +1.57% | 2.12% | -29% | 8.54% | -55% |

### 4. Portafoglio: seguire i segnali su tutta la watchlist

Dal 1995-01-01 al 2026-11-30, capitale diviso in N posizioni di pari peso; ogni segnale occupa uno slot libero, altrimenti viene saltato. La liquidità non investita rende zero.

|  | CAGR | Max drawdown | Volatilità annua | Sharpe (tasso 0) |
|---|---:|---:|---:|---:|
| Strategia, 5 posizioni | 8.45% | -47% | 18% | 0.54 |
| Strategia, 10 posizioni | 6.85% | -43% | 15% | 0.53 |
| Strategia, 20 posizioni | 5.60% | -28% | 10% | 0.57 |
| Buy & hold equipesato della watchlist | 15.93% | -54% | 19% | 0.88 |
| Buy & hold SPY | 9.08% | -56% | 19% | 0.55 |

Il buy & hold equipesato è gonfiato dal senno di poi: la watchlist contiene i grandi vincitori degli ultimi trent'anni.

### 5. Dettaglio per titolo (default, tutta la storia disponibile)

<details><summary>Apri la tabella</summary>

| Titolo | Operazioni | In utile | Profit factor | Media/op. | CAGR | Max DD | Tempo a mercato | B&H CAGR | B&H max DD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| SPY | 99 | 73.7% | 1.32 | +0.48% | 1.14% | -35% | 21% | 8.67% | -56% |
| AAPL | 102 | 63.7% | 1.16 | +0.69% | -0.31% | -86% | 20% | 18.81% | -82% |
| JPM | 118 | 71.2% | 1.37 | +0.97% | 1.60% | -41% | 21% | 9.31% | -82% |
| XOM | 147 | 72.8% | 2.49 | +1.63% | 3.51% | -21% | 21% | 7.39% | -70% |
| KO | 160 | 75.6% | 1.74 | +1.30% | 2.77% | -53% | 21% | 9.51% | -69% |
| GE | 152 | 69.1% | 1.45 | +0.95% | 1.65% | -51% | 21% | 7.16% | -90% |
| INTC | 109 | 67.9% | 1.52 | +1.96% | 3.04% | -46% | 19% | 11.78% | -84% |
| BA | 143 | 69.2% | 1.32 | +0.90% | 1.17% | -62% | 21% | 8.57% | -89% |
| NKE | 116 | 69.8% | 1.17 | +0.63% | 0.31% | -55% | 18% | 12.23% | -81% |
| F | 92 | 67.4% | 1.17 | +0.60% | 0.15% | -76% | 16% | 3.25% | -97% |
| ENI.MI | 65 | 67.7% | 1.16 | +0.39% | 0.45% | -57% | 20% | 5.01% | -79% |
| ISP.MI | 68 | 69.1% | 1.20 | +0.70% | 0.32% | -64% | 21% | 5.62% | -85% |
| SAP.DE | 71 | 73.2% | 1.28 | +0.74% | 0.72% | -56% | 23% | 5.49% | -85% |
| CSCO | 100 | 77.0% | 2.33 | +2.97% | 6.81% | -41% | 21% | 21.44% | -89% |
| PFE | 110 | 63.6% | 1.28 | +0.71% | 0.84% | -62% | 21% | 6.75% | -77% |
| CAT | 145 | 68.3% | 1.42 | +1.03% | 1.69% | -45% | 20% | 9.48% | -75% |
| QQQ | 79 | 77.2% | 1.26 | +0.56% | 1.09% | -30% | 22% | 9.66% | -83% |
| IWM | 71 | 71.8% | 1.47 | +0.73% | 1.66% | -23% | 21% | 6.98% | -59% |
| MSFT | 105 | 74.3% | 2.08 | +2.27% | 5.03% | -65% | 20% | 23.27% | -75% |
| NVDA | 74 | 74.3% | 1.70 | +3.02% | 4.90% | -91% | 23% | 34.33% | -90% |
| AMZN | 70 | 70.0% | 1.78 | +2.76% | 4.58% | -50% | 20% | 30.57% | -94% |
| GOOGL | 71 | 73.2% | 1.65 | +1.52% | 3.95% | -43% | 25% | 23.86% | -65% |
| BAC | 118 | 71.2% | 1.17 | +0.55% | 0.36% | -51% | 17% | 4.47% | -94% |
| C | 106 | 67.9% | 1.40 | +1.16% | 1.66% | -36% | 21% | 4.04% | -98% |
| CVX | 157 | 74.5% | 2.06 | +1.60% | 3.53% | -30% | 21% | 6.63% | -60% |
| JNJ | 160 | 70.6% | 1.55 | +1.10% | 2.28% | -44% | 21% | 11.56% | -53% |
| MRK | 156 | 73.7% | 1.87 | +1.58% | 3.37% | -48% | 20% | 9.49% | -78% |
| PEP | 149 | 67.1% | 1.09 | +0.19% | 0.01% | -36% | 26% | 8.58% | -67% |
| PG | 161 | 70.2% | 1.45 | +0.81% | 1.49% | -59% | 21% | 7.67% | -54% |
| WMT | 130 | 70.8% | 1.25 | +0.67% | 0.80% | -63% | 22% | 17.41% | -77% |
| HD | 114 | 73.7% | 2.02 | +2.11% | 4.58% | -35% | 21% | 23.07% | -74% |
| MCD | 145 | 68.3% | 1.15 | +0.40% | 0.02% | -53% | 22% | 12.18% | -77% |
| DIS | 147 | 65.3% | 1.22 | +0.63% | 0.70% | -70% | 20% | 11.79% | -86% |
| MMM | 151 | 70.2% | 1.33 | +0.67% | 1.13% | -45% | 22% | 6.36% | -67% |
| IBM | 144 | 61.1% | 0.94 | -0.15% | -0.86% | -64% | 19% | 5.57% | -77% |
| ORCL | 106 | 76.4% | 2.88 | +3.89% | 8.97% | -40% | 23% | 20.12% | -84% |
| T | 89 | 75.3% | 1.76 | +1.27% | 2.31% | -43% | 17% | 4.23% | -70% |
| VZ | 85 | 57.6% | 0.95 | -0.13% | -0.63% | -53% | 19% | 4.25% | -62% |
| AMD | 98 | 67.3% | 1.46 | +2.34% | 1.88% | -92% | 20% | 11.09% | -97% |
| ADBE | 94 | 67.0% | 1.44 | +1.69% | 1.60% | -63% | 21% | 18.91% | -80% |
| UNH | 122 | 77.9% | 2.66 | +3.26% | 8.67% | -41% | 23% | 20.36% | -83% |
| NFLX | 62 | 80.6% | 2.54 | +4.80% | 10.10% | -57% | 19% | 28.99% | -82% |
| TSLA | 33 | 63.6% | 1.34 | +1.65% | 1.17% | -69% | 21% | 40.29% | -74% |
| META | 40 | 77.5% | 2.50 | +3.38% | 7.51% | -35% | 20% | 21.31% | -77% |
| UCG.MI | 50 | 66.0% | 0.98 | -0.06% | -1.20% | -73% | 18% | -1.88% | -97% |
| ENEL.MI | 51 | 64.7% | 1.13 | +0.32% | 0.19% | -43% | 17% | 1.54% | -72% |
| STLAM.MI | 44 | 65.9% | 1.18 | +0.69% | 0.23% | -40% | 14% | -2.94% | -90% |
| LDO.MI | 43 | 72.1% | 1.37 | +1.25% | 1.43% | -54% | 18% | 6.41% | -88% |
| SIE.DE | 74 | 70.3% | 1.37 | +0.96% | 1.59% | -34% | 20% | 8.46% | -75% |
| MC.PA | 62 | 74.2% | 1.35 | +0.97% | 1.51% | -34% | 20% | 5.71% | -71% |
| ASML.AS | 74 | 73.0% | 2.20 | +3.28% | 6.68% | -56% | 24% | 21.56% | -90% |

</details>


## Timeframe 1W

Parametri di default: swing 5 barre, EMA 200, stop 4 ATR, uscita sulla liquidità opposta, solo long.

### 1. Il segnale d'acquisto ha un vantaggio statistico?

Rendimento ottenuto comprando all'apertura successiva al segnale e tenendo per N barre, confrontato con quello di una barra qualsiasi in cui il titolo è sopra l'EMA di trend. `t` è la significatività della differenza (errori raggruppati per mese; sopra 2 è difficile che sia un caso).

**Sviluppo**

| Barre dopo l'ingresso | Segnali | Rendimento medio dopo il segnale | Rendimento medio di una barra qualsiasi in uptrend | Differenza | t | Positivi dopo il segnale | Positivi in generale |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 | 573 | +2.15% | +1.41% | +0.74% | 1.5 | 58.6% | 56.7% |
| 10 | 572 | +3.54% | +2.68% | +0.86% | 1.2 | 63.5% | 58.5% |
| 20 | 569 | +5.27% | +5.31% | -0.05% | -0.0 | 62.9% | 61.0% |

**Verifica**

| Barre dopo l'ingresso | Segnali | Rendimento medio dopo il segnale | Rendimento medio di una barra qualsiasi in uptrend | Differenza | t | Positivi dopo il segnale | Positivi in generale |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 | 1129 | +2.03% | +1.67% | +0.36% | 0.6 | 59.3% | 57.5% |
| 10 | 1127 | +3.91% | +3.14% | +0.77% | 1.1 | 64.8% | 60.1% |
| 20 | 1123 | +6.70% | +6.23% | +0.46% | 0.5 | 63.8% | 63.0% |

### 2. Strategia completa e varianti

Statistiche su tutte le operazioni di tutti i titoli. CAGR e drawdown sono la mediana fra i titoli, ognuno operato da solo con tutto il capitale. `Titoli in utile` è la quota di titoli su cui la strategia chiude in guadagno.

**Sviluppo** (buy & hold degli stessi titoli: CAGR mediano 8.65%, max drawdown mediano -81%)

| Variante | Operazioni | In utile | Profit factor | Media/op. | Barre/op. | CAGR mediano | Max DD mediano | Tempo a mercato | Titoli in utile |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Default** | 369 | 73.4% | 2.02 | +4.70% | 19 | 1.47% | -50% | 17% | 81% |
| Senza stop | 361 | 78.1% | 2.50 | +5.83% | 26 | 1.56% | -57% | 23% | 81% |
| Stop stretto (3 ATR) | 385 | 68.3% | 1.73 | +3.68% | 17 | 1.26% | -44% | 15% | 75% |
| + sweep classico (chiusura oltre il livello) | 240 | 73.8% | 1.68 | +3.19% | 18 | 0.46% | -48% | 11% | 62% |
| + filtro volume | 322 | 74.5% | 2.20 | +5.32% | 19 | 1.40% | -44% | 15% | 88% |
| Senza filtro di trend | 651 | 70.0% | 1.78 | +4.54% | 21 | 2.21% | -68% | 33% | 81% |
| Uscita su rottura del trend invece che sulla liquidità | 162 | 28.4% | 9.60 | +58.86% | 77 | 2.47% | -60% | 33% | 81% |
| Long e short | 523 | 64.6% | 1.11 | +0.84% | 20 | -0.20% | -73% | 26% | 38% |
| Solo short | 154 | 43.5% | 0.40 | -8.40% | 23 | -2.49% | -75% | 9% | 12% |

**Verifica** (buy & hold degli stessi titoli: CAGR mediano 9.81%, max drawdown mediano -76%)

| Variante | Operazioni | In utile | Profit factor | Media/op. | Barre/op. | CAGR mediano | Max DD mediano | Tempo a mercato | Titoli in utile |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Default** | 749 | 74.8% | 2.18 | +5.29% | 19 | 1.98% | -46% | 19% | 86% |
| Senza stop | 722 | 79.9% | 3.16 | +7.01% | 25 | 2.81% | -57% | 24% | 86% |
| Stop stretto (3 ATR) | 782 | 69.4% | 1.89 | +4.41% | 17 | 1.63% | -41% | 17% | 77% |
| + sweep classico (chiusura oltre il livello) | 505 | 75.2% | 1.97 | +4.52% | 18 | 1.10% | -39% | 12% | 71% |
| + filtro volume | 641 | 74.6% | 2.15 | +5.32% | 19 | 1.59% | -43% | 17% | 86% |
| Senza filtro di trend | 1190 | 73.4% | 2.17 | +6.10% | 21 | 3.32% | -63% | 32% | 86% |
| Uscita su rottura del trend invece che sulla liquidità | 314 | 33.4% | 14.61 | +100.39% | 92 | 2.59% | -58% | 39% | 77% |
| Long e short | 984 | 67.5% | 1.27 | +1.83% | 20 | 0.29% | -62% | 26% | 60% |
| Solo short | 235 | 44.3% | 0.35 | -9.19% | 21 | -2.08% | -55% | 7% | 3% |

### 3. Stabilità nel tempo (default, tutti i titoli)

| Periodo | Titoli | Operazioni | In utile | Profit factor | Media/op. | CAGR mediano | Max DD mediano | B&H CAGR mediano | B&H max DD mediano |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1962-1989 | 31 | 222 | 72.5% | 1.96 | +4.20% | 0.76% | -27% | 11.41% | -60% |
| 1990-1999 | 39 | 207 | 79.7% | 3.37 | +8.10% | 3.08% | -23% | 19.87% | -43% |
| 2000-2009 | 49 | 185 | 64.3% | 0.95 | -0.39% | -0.67% | -31% | -1.51% | -73% |
| 2010-2019 | 51 | 314 | 80.6% | 3.41 | +6.40% | 2.94% | -21% | 9.43% | -35% |
| 2020-2026 | 51 | 198 | 69.7% | 2.08 | +5.86% | 1.26% | -28% | 9.17% | -52% |

### 4. Portafoglio: seguire i segnali su tutta la watchlist

Dal 1995-01-01 al 2026-11-30, capitale diviso in N posizioni di pari peso; ogni segnale occupa uno slot libero, altrimenti viene saltato. La liquidità non investita rende zero.

|  | CAGR | Max drawdown | Volatilità annua | Sharpe (tasso 0) |
|---|---:|---:|---:|---:|
| Strategia, 5 posizioni | 8.18% | -50% | 17% | 0.55 |
| Strategia, 10 posizioni | 6.08% | -40% | 14% | 0.49 |
| Strategia, 20 posizioni | 4.68% | -25% | 10% | 0.51 |
| Buy & hold equipesato della watchlist | 15.56% | -54% | 19% | 0.87 |
| Buy & hold SPY | 9.09% | -56% | 17% | 0.59 |

Il buy & hold equipesato è gonfiato dal senno di poi: la watchlist contiene i grandi vincitori degli ultimi trent'anni.

### 5. Dettaglio per titolo (default, tutta la storia disponibile)

<details><summary>Apri la tabella</summary>

| Titolo | Operazioni | In utile | Profit factor | Media/op. | CAGR | Max DD | Tempo a mercato | B&H CAGR | B&H max DD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| SPY | 19 | 68.4% | 1.82 | +3.32% | 1.38% | -24% | 16% | 8.70% | -56% |
| AAPL | 15 | 80.0% | 4.14 | +11.53% | 3.13% | -56% | 17% | 18.78% | -81% |
| JPM | 30 | 76.7% | 3.27 | +7.77% | 4.21% | -35% | 20% | 9.24% | -80% |
| XOM | 43 | 81.4% | 2.66 | +5.10% | 2.89% | -44% | 23% | 7.40% | -69% |
| KO | 35 | 74.3% | 2.13 | +3.26% | 1.47% | -50% | 20% | 9.54% | -69% |
| GE | 30 | 70.0% | 2.14 | +4.11% | 1.48% | -51% | 14% | 7.26% | -90% |
| INTC | 17 | 70.6% | 1.42 | +3.26% | 0.08% | -72% | 17% | 11.97% | -83% |
| BA | 31 | 74.2% | 1.95 | +5.87% | 1.47% | -54% | 16% | 8.61% | -89% |
| NKE | 20 | 65.0% | 1.57 | +4.31% | 0.81% | -63% | 16% | 12.28% | -81% |
| F | 20 | 70.0% | 1.80 | +4.02% | 0.68% | -47% | 17% | 3.26% | -96% |
| ENI.MI | 8 | 37.5% | 0.41 | -4.24% | -1.27% | -42% | 11% | 5.22% | -79% |
| ISP.MI | 11 | 54.5% | 0.70 | -2.76% | -1.50% | -58% | 11% | 5.68% | -84% |
| SAP.DE | 12 | 83.3% | 3.84 | +5.99% | 2.22% | -27% | 13% | 5.41% | -84% |
| CSCO | 16 | 62.5% | 1.34 | +3.81% | -0.65% | -82% | 18% | 21.55% | -88% |
| PFE | 24 | 83.3% | 2.57 | +4.23% | 1.50% | -45% | 21% | 6.75% | -75% |
| CAT | 38 | 78.9% | 3.00 | +6.16% | 2.65% | -49% | 24% | 9.45% | -73% |
| QQQ | 18 | 72.2% | 2.95 | +6.79% | 3.50% | -31% | 15% | 9.81% | -83% |
| IWM | 18 | 55.6% | 0.68 | -1.97% | -1.97% | -58% | 18% | 7.01% | -59% |
| MSFT | 19 | 73.7% | 2.33 | +6.20% | 2.25% | -50% | 15% | 23.09% | -74% |
| NVDA | 13 | 69.2% | 1.66 | +4.85% | 0.41% | -66% | 15% | 34.45% | -88% |
| AMZN | 18 | 88.9% | 6.02 | +14.98% | 8.09% | -57% | 19% | 31.17% | -94% |
| GOOGL | 14 | 85.7% | 2.96 | +8.60% | 3.76% | -46% | 21% | 23.51% | -63% |
| BAC | 29 | 79.3% | 2.93 | +6.32% | 2.88% | -45% | 21% | 4.47% | -94% |
| C | 16 | 62.5% | 1.01 | +0.05% | -0.89% | -66% | 14% | 4.09% | -98% |
| CVX | 38 | 76.3% | 1.89 | +3.43% | 1.55% | -55% | 21% | 6.70% | -58% |
| JNJ | 42 | 76.2% | 2.11 | +4.11% | 2.09% | -47% | 18% | 11.60% | -52% |
| MRK | 30 | 73.3% | 1.60 | +2.83% | 0.89% | -47% | 19% | 9.62% | -76% |
| PEP | 36 | 77.8% | 2.00 | +3.25% | 1.72% | -37% | 24% | 8.57% | -66% |
| PG | 39 | 69.2% | 1.46 | +1.83% | 0.70% | -44% | 23% | 7.72% | -54% |
| WMT | 26 | 88.5% | 23.54 | +11.75% | 5.48% | -25% | 18% | 17.36% | -75% |
| HD | 28 | 75.0% | 2.55 | +5.79% | 2.84% | -37% | 18% | 23.07% | -74% |
| MCD | 45 | 84.4% | 2.93 | +5.13% | 3.34% | -47% | 21% | 12.08% | -75% |
| DIS | 34 | 64.7% | 1.24 | +1.47% | 0.01% | -60% | 20% | 11.79% | -85% |
| MMM | 35 | 77.1% | 2.35 | +4.28% | 1.93% | -36% | 21% | 6.40% | -67% |
| IBM | 26 | 73.1% | 2.37 | +4.66% | 1.53% | -27% | 13% | 5.61% | -76% |
| ORCL | 19 | 57.9% | 0.60 | -5.42% | -4.87% | -89% | 21% | 19.91% | -83% |
| T | 22 | 72.7% | 3.29 | +4.31% | 1.98% | -34% | 22% | 4.22% | -69% |
| VZ | 23 | 73.9% | 2.55 | +3.87% | 1.75% | -41% | 19% | 4.27% | -61% |
| AMD | 20 | 70.0% | 1.62 | +8.36% | -1.58% | -97% | 21% | 11.46% | -96% |
| ADBE | 21 | 71.4% | 3.21 | +11.72% | 4.43% | -59% | 20% | 18.75% | -79% |
| UNH | 20 | 80.0% | 3.09 | +8.11% | 3.08% | -43% | 16% | 20.32% | -82% |
| NFLX | 12 | 66.7% | 2.78 | +15.42% | 4.66% | -66% | 28% | 28.88% | -82% |
| TSLA | 7 | 71.4% | 13.38 | +13.62% | 5.79% | -63% | 34% | 42.39% | -72% |
| META | 6 | 83.3% | 5.69 | +21.68% | 7.08% | -28% | 14% | 21.48% | -76% |
| UCG.MI | 4 | 75.0% | 2.78 | +9.70% | 1.08% | -28% | 4% | -1.61% | -97% |
| ENEL.MI | 10 | 70.0% | 2.35 | +5.55% | 1.58% | -30% | 25% | 1.61% | -70% |
| STLAM.MI | 9 | 55.6% | 0.71 | -3.36% | -2.00% | -63% | 14% | -3.36% | -90% |
| LDO.MI | 4 | 100.0% | inf | +11.00% | 2.58% | -22% | 8% | 6.54% | -88% |
| SIE.DE | 21 | 76.2% | 1.60 | +3.11% | 1.02% | -55% | 24% | 8.54% | -74% |
| MC.PA | 14 | 92.9% | 167.38 | +14.13% | 6.94% | -21% | 21% | 6.31% | -70% |
| ASML.AS | 13 | 76.9% | 2.37 | +6.75% | 2.00% | -43% | 22% | 22.28% | -89% |

</details>

