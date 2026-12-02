# Liquidity Buy Zones: quanto valgono i segnali

Generato da `backtest/make_indicator_report.py`. Dati Yahoo Finance fino al 2026-11-30, prezzi rettificati per gli split ma non per i dividendi (come il grafico TradingView con ADJ disattivato).

L'indicatore non apre operazioni. Qui si misura cosa fa il prezzo dopo un segnale, comprando all'apertura della barra successiva, rispetto a una barra qualsiasi **dello stesso titolo**. La colonna Differenza è la media di questi scarti, quindi un titolo che sale molto non gonfia il risultato. `t` è la significatività della differenza (errori raggruppati per mese): sopra 2 è difficile che sia un caso.

- **Titoli di sviluppo** (16): SPY, AAPL, JPM, XOM, KO, GE, INTC, BA, NKE, F, ENI.MI, ISP.MI, SAP.DE, CSCO, PFE, CAT.
- **Titoli di verifica** (35): QQQ, IWM, MSFT, NVDA, AMZN, GOOGL, BAC, C, CVX, JNJ, MRK, PEP, PG, WMT, HD, MCD, DIS, MMM, IBM, ORCL, T, VZ, AMD, ADBE, UNH, NFLX, TSLA, META, UCG.MI, ENEL.MI, STLAM.MI, LDO.MI, SIE.DE, MC.PA, ASML.AS.

## Come l'indicatore si adatta al titolo

Le soglie sono calcolate barra per barra sugli ultimi 5 anni del titolo, usando solo le barre precedenti:

- **Ampiezza della banda**: il 33° percentile della distanza dall'EMA 200 (in ATR) nelle barre passate chiuse sopra l'EMA.
- **Volatilità alta**: ATR in percentuale del prezzo sopra il 50° percentile della storia del titolo.
- **Ribasso profondo**: discesa dal massimo delle ultime 20 barre (in ATR) oltre l'85° percentile delle discese che il titolo ha fatto sopra l'EMA.
- Un candidato (presa di uno swing low con chiusura sopra la banda) diventa **BUY** se la volatilità è alta o il ribasso è profondo. Altrimenti è un segnale debole e viene scartato.
- Finché nella finestra non ci sono 200 barre utili valgono soglie fisse: banda 2 ATR, ribasso profondo da 3 ATR. Su 1W cinque anni sono circa 260 barre, di cui solo una parte sopra l'EMA: lì banda e ribasso restano spesso sulle soglie fisse.

La versione generica usata come confronto ha la banda fissa a 2 ATR per tutti i titoli e nessun filtro: ogni candidato è un BUY.

## Avvertenze

- Swing a 5 barre ed EMA 200 sono stati scelti sui titoli di sviluppo. Le regole di taratura sono state scelte guardando entrambi i gruppi, quindi i titoli di verifica non sono un controllo indipendente: contano di più la tenuta nei diversi periodi (sezione 5) e la stabilità al variare delle soglie (sezione 9).
- La finestra di 5 anni è stata scelta fra quattro (tutta la storia, 10, 5, 3 anni) guardando i risultati dal 2016 in poi (sezione 3). Scegliere il migliore fra quattro gonfia un po' il risultato di quel periodo.
- Tutti i titoli esistono ancora oggi e molti sono stati scelti perché famosi (survivorship bias). Questo gonfia soprattutto i rendimenti a 6-12 mesi e il confronto con il buy & hold.


## Timeframe 1D

### 1. Dopo un BUY il prezzo sale più del solito?

Confronto con una barra qualsiasi dello stesso titolo.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 852 | +1.06% | +0.30% | +0.76% | 3.7 | 59.0% | 52.4% |
| 20 barre | 849 | +2.16% | +1.12% | +1.05% | 2.7 | 60.0% | 56.0% |
| 60 barre | 844 | +5.13% | +3.33% | +1.80% | 2.7 | 62.6% | 59.1% |
| 120 barre | 836 | +10.03% | +6.80% | +3.22% | 2.8 | 67.1% | 61.5% |
| 250 barre | 823 | +19.99% | +14.86% | +5.13% | 3.3 | 71.2% | 64.7% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1543 | +0.99% | +0.35% | +0.63% | 4.4 | 59.4% | 52.8% |
| 20 barre | 1543 | +2.62% | +1.33% | +1.28% | 4.0 | 61.6% | 56.2% |
| 60 barre | 1535 | +6.40% | +4.00% | +2.41% | 3.4 | 64.0% | 60.3% |
| 120 barre | 1526 | +11.31% | +8.16% | +3.16% | 2.8 | 66.6% | 63.5% |
| 250 barre | 1502 | +22.63% | +17.85% | +4.78% | 2.2 | 71.6% | 67.8% |

Stesso calcolo, ma il confronto è con le barre dello stesso titolo chiuse sopra la banda: così la differenza misura il ribasso sulla liquidità, non il semplice fatto di essere in un trend forte. Sugli orizzonti lunghi le finestre di segnali vicini si sovrappongono per molti mesi, quindi lì `t` sopravvaluta la significatività.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 852 | +1.06% | +0.31% | +0.74% | 3.6 | 59.0% | 52.9% |
| 20 barre | 849 | +2.16% | +1.20% | +0.96% | 2.5 | 60.0% | 56.9% |
| 60 barre | 844 | +5.13% | +3.77% | +1.36% | 2.1 | 62.6% | 60.8% |
| 120 barre | 836 | +10.03% | +7.91% | +2.12% | 1.9 | 67.1% | 64.1% |
| 250 barre | 823 | +19.99% | +16.81% | +3.18% | 2.0 | 71.2% | 68.3% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1543 | +0.99% | +0.35% | +0.64% | 4.4 | 59.4% | 52.9% |
| 20 barre | 1543 | +2.62% | +1.33% | +1.28% | 4.0 | 61.6% | 56.0% |
| 60 barre | 1535 | +6.40% | +4.19% | +2.22% | 3.1 | 64.0% | 60.4% |
| 120 barre | 1526 | +11.31% | +8.64% | +2.68% | 2.4 | 66.6% | 64.1% |
| 250 barre | 1502 | +22.63% | +18.84% | +3.79% | 1.8 | 71.6% | 68.9% |

### 2. Tarare le soglie sul titolo serve?

Regole a confronto, ciascuna contro una barra qualsiasi dello stesso titolo. I segnali deboli sono i candidati che la versione tarata scarta.

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, generico (banda 2 ATR, nessun filtro) | 1620 | 2.1 | +0.48% | 2.8 | 57.1% |
| 5 barre, tarato su tutta la storia del titolo | 834 | 1.1 | +0.77% | 3.6 | 58.3% |
| 5 barre, **tarato sugli ultimi 5 anni: BUY** | 852 | 1.1 | +0.76% | 3.7 | 59.0% |
| 5 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 320 | 0.4 | +0.03% | 0.1 | 51.2% |
| 20 barre, generico (banda 2 ATR, nessun filtro) | 1615 | 2.1 | +0.76% | 2.5 | 59.8% |
| 20 barre, tarato su tutta la storia del titolo | 831 | 1.1 | +1.42% | 3.6 | 61.7% |
| 20 barre, **tarato sugli ultimi 5 anni: BUY** | 849 | 1.1 | +1.05% | 2.7 | 60.0% |
| 20 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 319 | 0.4 | +0.27% | 0.7 | 55.8% |
| 60 barre, generico (banda 2 ATR, nessun filtro) | 1604 | 2.1 | +1.11% | 2.0 | 62.5% |
| 60 barre, tarato su tutta la storia del titolo | 827 | 1.1 | +2.40% | 3.4 | 64.8% |
| 60 barre, **tarato sugli ultimi 5 anni: BUY** | 844 | 1.1 | +1.80% | 2.7 | 62.6% |
| 60 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 315 | 0.4 | +0.44% | 0.5 | 62.9% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, generico (banda 2 ATR, nessun filtro) | 3104 | 2.2 | +0.39% | 3.5 | 56.3% |
| 5 barre, tarato su tutta la storia del titolo | 1373 | 1.0 | +0.66% | 4.1 | 59.4% |
| 5 barre, **tarato sugli ultimi 5 anni: BUY** | 1543 | 1.1 | +0.63% | 4.4 | 59.4% |
| 5 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 665 | 0.5 | -0.25% | -1.5 | 49.2% |
| 20 barre, generico (banda 2 ATR, nessun filtro) | 3101 | 2.2 | +0.69% | 2.9 | 60.4% |
| 20 barre, tarato su tutta la storia del titolo | 1372 | 1.0 | +1.24% | 3.8 | 61.1% |
| 20 barre, **tarato sugli ultimi 5 anni: BUY** | 1543 | 1.1 | +1.28% | 4.0 | 61.6% |
| 20 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 665 | 0.5 | +0.07% | 0.2 | 59.5% |
| 60 barre, generico (banda 2 ATR, nessun filtro) | 3087 | 2.2 | +0.64% | 1.2 | 61.5% |
| 60 barre, tarato su tutta la storia del titolo | 1364 | 1.0 | +2.18% | 2.8 | 63.2% |
| 60 barre, **tarato sugli ultimi 5 anni: BUY** | 1535 | 1.1 | +2.41% | 3.4 | 64.0% |
| 60 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 663 | 0.5 | -1.02% | -1.5 | 57.9% |

### 3. Quanta storia usare per la taratura

I mercati cambiano: le soglie possono guardare tutta la storia del titolo o solo gli ultimi anni. BUY contro una barra qualsiasi dello stesso titolo nello stesso periodo. Tutti i titoli.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 20 barre, tutto il periodo, generico | 4716 | 2.2 | +0.71% | 3.2 | 60.2% |
| 20 barre, tutto il periodo, tutta la storia | 2203 | 1.0 | +1.31% | 4.5 | 61.3% |
| 20 barre, tutto il periodo, ultimi 10 anni | 2432 | 1.1 | +1.20% | 4.4 | 61.4% |
| 20 barre, tutto il periodo, **ultimi 5 anni** | 2392 | 1.1 | +1.20% | 4.3 | 61.0% |
| 20 barre, tutto il periodo, ultimi 3 anni | 2305 | 1.1 | +1.30% | 4.6 | 61.0% |
| 20 barre, 2006-2015, generico | 1063 | 2.1 | +0.10% | 0.2 | 57.4% |
| 20 barre, 2006-2015, tutta la storia | 430 | 0.9 | +0.47% | 0.7 | 57.2% |
| 20 barre, 2006-2015, ultimi 10 anni | 545 | 1.1 | +0.41% | 0.7 | 58.3% |
| 20 barre, 2006-2015, **ultimi 5 anni** | 569 | 1.1 | +0.24% | 0.4 | 56.1% |
| 20 barre, 2006-2015, ultimi 3 anni | 547 | 1.1 | +0.31% | 0.6 | 56.9% |
| 20 barre, 2016-2026, generico | 1262 | 2.3 | +0.56% | 1.6 | 61.8% |
| 20 barre, 2016-2026, tutta la storia | 610 | 1.1 | +0.70% | 1.4 | 62.5% |
| 20 barre, 2016-2026, ultimi 10 anni | 686 | 1.2 | +0.94% | 2.0 | 62.7% |
| 20 barre, 2016-2026, **ultimi 5 anni** | 605 | 1.1 | +1.21% | 2.5 | 63.6% |
| 20 barre, 2016-2026, ultimi 3 anni | 581 | 1.1 | +1.07% | 2.2 | 62.3% |
| 20 barre, 2021-2026, generico | 702 | 2.4 | +0.70% | 1.6 | 61.4% |
| 20 barre, 2021-2026, tutta la storia | 376 | 1.3 | +1.12% | 2.0 | 64.9% |
| 20 barre, 2021-2026, ultimi 10 anni | 405 | 1.4 | +1.20% | 2.2 | 64.4% |
| 20 barre, 2021-2026, **ultimi 5 anni** | 348 | 1.2 | +1.54% | 2.7 | 64.4% |
| 20 barre, 2021-2026, ultimi 3 anni | 322 | 1.1 | +1.46% | 2.5 | 62.1% |
| 60 barre, tutto il periodo, generico | 4691 | 2.2 | +0.80% | 1.7 | 61.9% |
| 60 barre, tutto il periodo, tutta la storia | 2191 | 1.0 | +2.27% | 3.6 | 63.8% |
| 60 barre, tutto il periodo, ultimi 10 anni | 2418 | 1.1 | +2.07% | 3.6 | 63.6% |
| 60 barre, tutto il periodo, **ultimi 5 anni** | 2379 | 1.1 | +2.19% | 3.8 | 63.5% |
| 60 barre, tutto il periodo, ultimi 3 anni | 2295 | 1.1 | +2.16% | 3.6 | 63.5% |
| 60 barre, 2006-2015, generico | 1063 | 2.1 | -0.53% | -0.6 | 56.8% |
| 60 barre, 2006-2015, tutta la storia | 430 | 0.9 | +0.05% | 0.0 | 57.2% |
| 60 barre, 2006-2015, ultimi 10 anni | 545 | 1.1 | +0.43% | 0.5 | 58.3% |
| 60 barre, 2006-2015, **ultimi 5 anni** | 569 | 1.1 | +0.40% | 0.4 | 58.2% |
| 60 barre, 2006-2015, ultimi 3 anni | 547 | 1.1 | +0.39% | 0.4 | 58.5% |
| 60 barre, 2016-2026, generico | 1237 | 2.3 | -0.17% | -0.2 | 63.5% |
| 60 barre, 2016-2026, tutta la storia | 598 | 1.1 | +0.61% | 0.7 | 62.9% |
| 60 barre, 2016-2026, ultimi 10 anni | 672 | 1.2 | +0.98% | 1.2 | 62.4% |
| 60 barre, 2016-2026, **ultimi 5 anni** | 592 | 1.1 | +1.74% | 2.2 | 64.7% |
| 60 barre, 2016-2026, ultimi 3 anni | 571 | 1.0 | +1.41% | 1.5 | 63.6% |
| 60 barre, 2021-2026, generico | 677 | 2.3 | +0.33% | 0.4 | 62.5% |
| 60 barre, 2021-2026, tutta la storia | 364 | 1.3 | +0.52% | 0.5 | 59.3% |
| 60 barre, 2021-2026, ultimi 10 anni | 391 | 1.4 | +1.04% | 1.0 | 60.4% |
| 60 barre, 2021-2026, **ultimi 5 anni** | 335 | 1.2 | +1.77% | 1.6 | 61.8% |
| 60 barre, 2021-2026, ultimi 3 anni | 312 | 1.1 | +1.51% | 1.3 | 60.3% |

Dal 2016 in poi, divisi per gruppo:

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, tutta la storia | 193 | 1.1 | +0.37% | 1.1 | 54.4% |
| 5 barre, **ultimi 5 anni** | 185 | 1.1 | +0.71% | 2.2 | 60.0% |
| 20 barre, tutta la storia | 190 | 1.1 | +0.70% | 1.1 | 64.7% |
| 20 barre, **ultimi 5 anni** | 182 | 1.1 | +0.70% | 1.1 | 63.2% |
| 60 barre, tutta la storia | 186 | 1.1 | +1.44% | 0.9 | 62.9% |
| 60 barre, **ultimi 5 anni** | 177 | 1.0 | +1.61% | 1.0 | 62.1% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, tutta la storia | 421 | 1.1 | +0.26% | 0.9 | 58.4% |
| 5 barre, **ultimi 5 anni** | 423 | 1.1 | +0.31% | 1.1 | 59.6% |
| 20 barre, tutta la storia | 420 | 1.1 | +0.70% | 1.2 | 61.4% |
| 20 barre, **ultimi 5 anni** | 423 | 1.1 | +1.43% | 2.5 | 63.8% |
| 60 barre, tutta la storia | 412 | 1.1 | +0.23% | 0.3 | 62.9% |
| 60 barre, **ultimi 5 anni** | 415 | 1.1 | +1.80% | 2.0 | 65.8% |

### 4. Perché i BUY nascono solo sopra la banda

La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda tarata. Confronto con una barra qualsiasi dello stesso titolo nella stessa posizione. Tutti i titoli.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre, chiusura sopra la banda (candidati BUY) | 3380 | +0.77% | +0.34% | +0.44% | 4.0 | 56.5% | 52.9% |
| 5 barre, chiusura dentro la banda | 5032 | +0.58% | +0.31% | +0.27% | 2.3 | 55.2% | 53.4% |
| 5 barre, chiusura sotto l'EMA | 14312 | +0.45% | +0.35% | +0.10% | 0.8 | 52.7% | 51.8% |
| 20 barre, chiusura sopra la banda (candidati BUY) | 3376 | +2.16% | +1.29% | +0.87% | 3.7 | 60.2% | 56.4% |
| 20 barre, chiusura dentro la banda | 5019 | +1.39% | +1.17% | +0.22% | 0.9 | 57.3% | 56.7% |
| 20 barre, chiusura sotto l'EMA | 14272 | +1.59% | +1.28% | +0.31% | 0.9 | 56.5% | 55.4% |

### 5. Tenuta nel tempo (tutti i titoli)

Contro una barra qualsiasi dello stesso titolo nello stesso periodo.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, 1962-1989, generico | 1082 | 2.1 | +0.31% | 1.0 | 55.8% |
| 5 barre, 1962-1989, **tarato sugli ultimi 5 anni** | 535 | 1.0 | +1.10% | 3.1 | 60.2% |
| 5 barre, 1990-1999, generico | 876 | 2.6 | +0.80% | 3.8 | 60.6% |
| 5 barre, 1990-1999, **tarato sugli ultimi 5 anni** | 446 | 1.3 | +0.92% | 4.0 | 61.9% |
| 5 barre, 2000-2009, generico | 749 | 1.6 | +0.40% | 1.5 | 56.7% |
| 5 barre, 2000-2009, **tarato sugli ultimi 5 anni** | 416 | 0.9 | +0.34% | 1.0 | 57.7% |
| 5 barre, 2010-2019, generico | 1214 | 2.4 | +0.28% | 1.6 | 56.5% |
| 5 barre, 2010-2019, **tarato sugli ultimi 5 anni** | 607 | 1.2 | +0.44% | 2.1 | 58.5% |
| 5 barre, 2020-2026, generico | 803 | 2.3 | +0.10% | 0.5 | 53.2% |
| 5 barre, 2020-2026, **tarato sugli ultimi 5 anni** | 391 | 1.1 | +0.33% | 1.1 | 57.8% |
| 20 barre, 1962-1989, generico | 1082 | 2.1 | +0.51% | 1.0 | 58.1% |
| 20 barre, 1962-1989, **tarato sugli ultimi 5 anni** | 535 | 1.0 | +1.72% | 3.0 | 62.2% |
| 20 barre, 1990-1999, generico | 876 | 2.6 | +0.66% | 1.1 | 64.2% |
| 20 barre, 1990-1999, **tarato sugli ultimi 5 anni** | 446 | 1.3 | +0.89% | 1.3 | 63.9% |
| 20 barre, 2000-2009, generico | 749 | 1.6 | +0.60% | 1.0 | 57.7% |
| 20 barre, 2000-2009, **tarato sugli ultimi 5 anni** | 416 | 0.9 | +0.51% | 0.7 | 57.0% |
| 20 barre, 2010-2019, generico | 1214 | 2.4 | +0.37% | 1.0 | 60.2% |
| 20 barre, 2010-2019, **tarato sugli ultimi 5 anni** | 607 | 1.2 | +0.77% | 1.5 | 59.3% |
| 20 barre, 2020-2026, generico | 795 | 2.3 | +0.58% | 1.2 | 60.9% |
| 20 barre, 2020-2026, **tarato sugli ultimi 5 anni** | 388 | 1.1 | +1.29% | 2.1 | 62.9% |

### 6. Quanto può scendere ancora dopo un BUY

Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.

| Barre |  | Calo tipico (mediana) | Un caso su dieci scende oltre | Casi oltre -5% | Casi oltre -10% |
|---|---:|---:|---:|---:|---:|
| 20 | dopo un BUY | -3.7% | -11.4% | 38.2% | 12.8% |
| 20 | dopo una barra qualsiasi sopra la banda | -3.7% | -11.3% | 38.9% | 13.3% |
| 60 | dopo un BUY | -5.9% | -18.2% | 56.4% | 28.5% |
| 60 | dopo una barra qualsiasi sopra la banda | -6.3% | -18.6% | 58.7% | 31.0% |

### 7. Il SELL (trend rotto)

Rendimento dopo un SELL rispetto a una barra qualsiasi dello stesso titolo. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1132 | +0.13% | +0.29% | -0.16% | -0.8 | 54.0% | 52.1% |
| 20 barre | 1129 | +0.75% | +1.08% | -0.33% | -0.9 | 56.8% | 55.6% |
| 60 barre | 1124 | +2.86% | +3.23% | -0.37% | -0.7 | 59.4% | 58.6% |
| 120 barre | 1121 | +6.19% | +6.59% | -0.41% | -0.5 | 60.9% | 60.9% |
| 250 barre | 1110 | +11.53% | +14.39% | -2.86% | -2.2 | 62.6% | 63.9% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 2076 | +0.48% | +0.34% | +0.14% | 0.9 | 53.5% | 52.7% |
| 20 barre | 2069 | +1.26% | +1.27% | -0.01% | -0.0 | 56.4% | 55.9% |
| 60 barre | 2056 | +3.60% | +3.80% | -0.20% | -0.4 | 60.5% | 59.8% |
| 120 barre | 2045 | +7.75% | +7.77% | -0.02% | -0.0 | 64.4% | 62.9% |
| 250 barre | 2020 | +15.31% | +17.01% | -1.70% | -1.2 | 66.4% | 67.1% |

Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), con commissioni dello 0.1% per lato. Valori mediani fra i titoli.

**Sviluppo**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 8.85% | -82% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 5.36% | -62% | 3.0 | 53% | 94% | 6% |

**Verifica**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 9.87% | -77% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 6.33% | -58% | 2.8 | 56% | 77% | 11% |

### 8. Scegliere i parametri titolo per titolo (prova scartata)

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

### 9. Stabilità al variare delle soglie di taratura

BUY contro una barra qualsiasi dello stesso titolo, 20 barre dopo. Una soglia spostata alla volta.

|  | Sviluppo: casi | Differenza | t | Verifica: casi | Differenza | t |
|---|---:|---:|---:|---:|---:|---:|
| **Default** | 849 | +1.05% | 2.7 | 1543 | +1.28% | 4.0 |
| Banda al 20° percentile | 1296 | +0.93% | 2.6 | 2358 | +0.98% | 3.7 |
| Banda al 50° percentile | 443 | +1.47% | 2.7 | 833 | +1.65% | 4.0 |
| Ribasso profondo dal 70° percentile | 1068 | +0.90% | 2.7 | 2011 | +1.09% | 4.1 |
| Ribasso profondo dal 90° percentile | 716 | +1.11% | 2.7 | 1312 | +1.40% | 4.0 |
| Volatilità alta dal 40° percentile | 894 | +0.99% | 2.7 | 1633 | +1.19% | 3.8 |
| Volatilità alta dal 60° percentile | 811 | +0.94% | 2.5 | 1473 | +1.33% | 4.1 |
| Ribasso dal massimo di 10 barre | 888 | +1.00% | 2.7 | 1629 | +1.16% | 3.9 |
| Ribasso dal massimo di 40 barre | 731 | +1.14% | 2.7 | 1349 | +1.29% | 3.7 |
| Taratura dopo 100 barre | 842 | +0.99% | 2.6 | 1525 | +1.18% | 3.8 |
| Taratura dopo 500 barre | 867 | +1.05% | 2.7 | 1578 | +1.27% | 4.0 |
| Finestra di 3 anni | 800 | +1.36% | 3.6 | 1505 | +1.27% | 3.8 |
| Finestra di 10 anni | 876 | +1.18% | 3.2 | 1556 | +1.21% | 3.9 |

### 10. Altre idee provate e scartate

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

### 11. Dettaglio per titolo

La colonna della banda mostra l'ampiezza che l'indicatore usa oggi su ogni titolo. I titoli fuori dallo studio non entrano in nessuna delle tabelle precedenti.

<details><summary>Apri la tabella</summary>

| Titolo | Banda oggi (ATR) | BUY | BUY all'anno | Deboli scartati | SELL | Rendimento medio 20 barre dopo un BUY | Rendimento medio 20 barre di una barra qualsiasi |
|---|---:|---:|---:|---:|---:|---:|---:|
| SPY | 4.9 | 50 | 1.5 | 18 | 35 | +1.33% | +0.78% |
| AAPL | 3.2 | 44 | 1.0 | 17 | 55 | +4.94% | +2.26% |
| JPM | 3.0 | 52 | 1.1 | 29 | 60 | +0.39% | +1.10% |
| XOM | 2.3 | 79 | 1.2 | 19 | 108 | +2.77% | +0.77% |
| KO | 2.4 | 74 | 1.1 | 23 | 91 | +1.78% | +0.98% |
| GE | 5.1 | 59 | 0.9 | 28 | 95 | +1.61% | +0.87% |
| INTC | 2.5 | 55 | 1.2 | 19 | 77 | -1.86% | +1.56% |
| BA | 2.2 | 74 | 1.1 | 25 | 86 | +1.15% | +1.20% |
| NKE | 1.4 | 53 | 1.2 | 16 | 47 | +2.18% | +1.47% |
| F | 1.6 | 57 | 1.0 | 8 | 80 | +4.71% | +0.75% |
| ENI.MI | 2.8 | 38 | 1.2 | 9 | 60 | +2.32% | +0.56% |
| ISP.MI | 4.2 | 30 | 0.9 | 25 | 47 | +2.48% | +1.06% |
| SAP.DE | 4.1 | 28 | 1.0 | 23 | 52 | +2.92% | +1.00% |
| CSCO | 3.1 | 40 | 1.1 | 15 | 36 | +4.76% | +1.96% |
| PFE | 1.3 | 52 | 1.0 | 22 | 99 | +2.75% | +0.78% |
| CAT | 3.5 | 67 | 1.0 | 24 | 104 | +2.29% | +1.13% |
| QQQ | 4.5 | 30 | 1.1 | 14 | 30 | +1.91% | +0.81% |
| IWM | 2.2 | 28 | 1.1 | 17 | 37 | +2.19% | +0.75% |
| MSFT | 3.2 | 46 | 1.1 | 20 | 51 | +2.12% | +2.01% |
| NVDA | 3.8 | 28 | 1.0 | 15 | 27 | +7.72% | +3.67% |
| AMZN | 2.5 | 25 | 0.8 | 14 | 39 | +6.58% | +3.01% |
| GOOGL | 2.8 | 34 | 1.5 | 12 | 25 | +1.11% | +1.71% |
| BAC | 3.0 | 54 | 1.0 | 38 | 75 | +4.04% | +0.87% |
| C | 3.7 | 49 | 1.0 | 24 | 66 | +1.30% | +0.86% |
| CVX | 2.0 | 72 | 1.1 | 27 | 118 | +1.08% | +0.75% |
| JNJ | 2.4 | 79 | 1.2 | 26 | 90 | +1.62% | +1.14% |
| MRK | 3.3 | 66 | 1.0 | 23 | 72 | +0.84% | +1.02% |
| PEP | 1.3 | 77 | 1.4 | 30 | 101 | -0.01% | +0.93% |
| PG | 1.8 | 72 | 1.1 | 30 | 110 | +1.38% | +0.84% |
| WMT | 3.8 | 60 | 1.1 | 33 | 82 | +1.35% | +1.77% |
| HD | 1.6 | 46 | 1.0 | 25 | 53 | +3.32% | +1.89% |
| MCD | 1.7 | 73 | 1.2 | 23 | 82 | +2.23% | +1.23% |
| DIS | 1.6 | 63 | 1.0 | 28 | 81 | +2.05% | +1.39% |
| MMM | 3.0 | 59 | 0.9 | 26 | 106 | +1.49% | +0.74% |
| IBM | 2.6 | 82 | 1.3 | 17 | 118 | -0.00% | +0.77% |
| ORCL | 3.0 | 53 | 1.3 | 24 | 62 | +5.99% | +2.27% |
| T | 2.3 | 53 | 1.2 | 10 | 72 | +2.07% | +0.54% |
| VZ | 1.5 | 48 | 1.1 | 9 | 83 | +1.60% | +0.52% |
| AMD | 2.5 | 50 | 1.1 | 11 | 66 | +7.81% | +2.29% |
| ADBE | 2.4 | 31 | 0.8 | 24 | 54 | +4.38% | +1.91% |
| UNH | 2.2 | 38 | 0.9 | 26 | 43 | +2.42% | +1.95% |
| NFLX | 4.4 | 25 | 1.0 | 15 | 22 | +8.99% | +3.31% |
| TSLA | 1.6 | 15 | 0.9 | 2 | 31 | -4.47% | +4.26% |
| META | 4.6 | 13 | 0.9 | 10 | 16 | +7.25% | +2.41% |
| UCG.MI | 5.3 | 21 | 0.8 | 18 | 43 | +1.45% | +0.44% |
| ENEL.MI | 2.9 | 24 | 0.9 | 15 | 46 | +2.64% | +0.32% |
| STLAM.MI | 2.5 | 21 | 0.8 | 8 | 23 | +6.52% | +0.46% |
| LDO.MI | 4.1 | 22 | 1.0 | 10 | 33 | +8.39% | +1.03% |
| SIE.DE | 3.1 | 26 | 0.9 | 16 | 57 | +1.40% | +0.95% |
| MC.PA | 2.3 | 29 | 1.1 | 10 | 33 | +4.03% | +0.76% |
| ASML.AS | 3.0 | 31 | 1.1 | 15 | 31 | +6.62% | +2.46% |
| ENR.DE (fuori dallo studio) | 4.6 | 6 | 1.0 | 2 | 2 | +7.92% | +3.58% |

</details>


## Timeframe 1W

### 1. Dopo un BUY il prezzo sale più del solito?

Confronto con una barra qualsiasi dello stesso titolo.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 116 | +3.45% | +1.20% | +2.25% | 3.1 | 68.1% | 55.3% |
| 13 barre | 115 | +6.54% | +3.38% | +3.16% | 2.6 | 68.7% | 58.6% |
| 26 barre | 115 | +11.67% | +6.75% | +4.92% | 2.3 | 72.2% | 60.8% |
| 52 barre | 111 | +18.24% | +13.98% | +4.26% | 1.4 | 71.2% | 64.1% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 245 | +1.44% | +1.49% | -0.05% | -0.1 | 56.3% | 56.7% |
| 13 barre | 241 | +4.82% | +4.24% | +0.58% | 0.5 | 63.5% | 60.8% |
| 26 barre | 241 | +8.17% | +8.48% | -0.31% | -0.2 | 63.1% | 64.2% |
| 52 barre | 237 | +14.54% | +17.93% | -3.39% | -1.3 | 70.0% | 68.5% |

Stesso calcolo, ma il confronto è con le barre dello stesso titolo chiuse sopra la banda: così la differenza misura il ribasso sulla liquidità, non il semplice fatto di essere in un trend forte. Sugli orizzonti lunghi le finestre di segnali vicini si sovrappongono per molti mesi, quindi lì `t` sopravvaluta la significatività.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 116 | +3.45% | +1.16% | +2.29% | 3.1 | 68.1% | 55.7% |
| 13 barre | 115 | +6.54% | +3.56% | +2.98% | 2.4 | 68.7% | 58.9% |
| 26 barre | 115 | +11.67% | +7.37% | +4.29% | 2.1 | 72.2% | 62.3% |
| 52 barre | 111 | +18.24% | +14.75% | +3.49% | 1.2 | 71.2% | 66.3% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 245 | +1.44% | +1.39% | +0.05% | 0.1 | 56.3% | 56.6% |
| 13 barre | 241 | +4.82% | +4.09% | +0.73% | 0.6 | 63.5% | 60.9% |
| 26 barre | 241 | +8.17% | +8.43% | -0.26% | -0.2 | 63.1% | 64.5% |
| 52 barre | 237 | +14.54% | +17.17% | -2.63% | -1.0 | 70.0% | 68.3% |

### 2. Tarare le soglie sul titolo serve?

Regole a confronto, ciascuna contro una barra qualsiasi dello stesso titolo. I segnali deboli sono i candidati che la versione tarata scarta.

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, generico (banda 2 ATR, nessun filtro) | 316 | 0.4 | +1.06% | 2.0 | 61.7% |
| 4 barre, tarato su tutta la storia del titolo | 150 | 0.2 | +1.44% | 1.8 | 64.0% |
| 4 barre, **tarato sugli ultimi 5 anni: BUY** | 116 | 0.2 | +2.25% | 3.1 | 68.1% |
| 4 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 68 | 0.1 | +0.28% | 0.4 | 60.3% |
| 13 barre, generico (banda 2 ATR, nessun filtro) | 314 | 0.4 | +1.63% | 1.9 | 66.2% |
| 13 barre, tarato su tutta la storia del titolo | 148 | 0.2 | +2.56% | 2.0 | 67.6% |
| 13 barre, **tarato sugli ultimi 5 anni: BUY** | 115 | 0.2 | +3.16% | 2.6 | 68.7% |
| 13 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 68 | 0.1 | -0.11% | -0.1 | 58.8% |
| 26 barre, generico (banda 2 ATR, nessun filtro) | 313 | 0.4 | +1.04% | 0.7 | 66.1% |
| 26 barre, tarato su tutta la storia del titolo | 148 | 0.2 | +3.72% | 1.8 | 74.3% |
| 26 barre, **tarato sugli ultimi 5 anni: BUY** | 115 | 0.2 | +4.92% | 2.3 | 72.2% |
| 26 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 68 | 0.1 | -0.65% | -0.3 | 60.3% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, generico (banda 2 ATR, nessun filtro) | 608 | 0.5 | +0.26% | 0.4 | 59.9% |
| 4 barre, tarato su tutta la storia del titolo | 267 | 0.2 | +0.03% | 0.0 | 56.2% |
| 4 barre, **tarato sugli ultimi 5 anni: BUY** | 245 | 0.2 | -0.05% | -0.1 | 56.3% |
| 4 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 103 | 0.1 | +0.92% | 1.1 | 59.2% |
| 13 barre, generico (banda 2 ATR, nessun filtro) | 601 | 0.5 | +1.09% | 1.2 | 66.7% |
| 13 barre, tarato su tutta la storia del titolo | 263 | 0.2 | +1.22% | 1.1 | 64.3% |
| 13 barre, **tarato sugli ultimi 5 anni: BUY** | 241 | 0.2 | +0.58% | 0.5 | 63.5% |
| 13 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 102 | 0.1 | +2.26% | 1.6 | 73.5% |
| 26 barre, generico (banda 2 ATR, nessun filtro) | 598 | 0.5 | +0.44% | 0.3 | 66.1% |
| 26 barre, tarato su tutta la storia del titolo | 261 | 0.2 | +1.07% | 0.6 | 67.0% |
| 26 barre, **tarato sugli ultimi 5 anni: BUY** | 241 | 0.2 | -0.31% | -0.2 | 63.1% |
| 26 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 101 | 0.1 | +2.78% | 1.3 | 72.3% |

### 3. Quanta storia usare per la taratura

I mercati cambiano: le soglie possono guardare tutta la storia del titolo o solo gli ultimi anni. BUY contro una barra qualsiasi dello stesso titolo nello stesso periodo. Tutti i titoli.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 13 barre, tutto il periodo, generico | 915 | 0.5 | +1.27% | 1.8 | 66.6% |
| 13 barre, tutto il periodo, tutta la storia | 411 | 0.2 | +1.70% | 1.8 | 65.5% |
| 13 barre, tutto il periodo, ultimi 10 anni | 422 | 0.2 | +2.11% | 2.5 | 67.3% |
| 13 barre, tutto il periodo, **ultimi 5 anni** | 356 | 0.2 | +1.41% | 1.5 | 65.2% |
| 13 barre, tutto il periodo, ultimi 3 anni | 489 | 0.2 | +1.67% | 1.8 | 68.1% |
| 13 barre, 2006-2015, generico | 222 | 0.5 | +1.98% | 1.8 | 67.6% |
| 13 barre, 2006-2015, tutta la storia | 96 | 0.2 | +2.01% | 1.6 | 70.8% |
| 13 barre, 2006-2015, ultimi 10 anni | 117 | 0.2 | +2.67% | 1.8 | 71.8% |
| 13 barre, 2006-2015, **ultimi 5 anni** | 110 | 0.2 | +1.14% | 0.7 | 67.3% |
| 13 barre, 2006-2015, ultimi 3 anni | 106 | 0.2 | +2.47% | 2.1 | 73.6% |
| 13 barre, 2016-2026, generico | 259 | 0.5 | +1.32% | 0.7 | 68.3% |
| 13 barre, 2016-2026, tutta la storia | 117 | 0.2 | +1.18% | 0.5 | 65.0% |
| 13 barre, 2016-2026, ultimi 10 anni | 118 | 0.2 | +1.18% | 0.6 | 66.9% |
| 13 barre, 2016-2026, **ultimi 5 anni** | 87 | 0.2 | +1.32% | 0.5 | 65.5% |
| 13 barre, 2016-2026, ultimi 3 anni | 143 | 0.3 | +0.61% | 0.2 | 66.4% |
| 13 barre, 2021-2026, generico | 144 | 0.5 | +1.27% | 0.5 | 65.3% |
| 13 barre, 2021-2026, tutta la storia | 71 | 0.2 | +1.72% | 0.5 | 60.6% |
| 13 barre, 2021-2026, ultimi 10 anni | 63 | 0.2 | +2.01% | 0.7 | 65.1% |
| 13 barre, 2021-2026, **ultimi 5 anni** | 52 | 0.2 | +4.17% | 1.3 | 65.4% |
| 13 barre, 2021-2026, ultimi 3 anni | 76 | 0.3 | -0.43% | -0.1 | 61.8% |
| 26 barre, tutto il periodo, generico | 911 | 0.5 | +0.64% | 0.6 | 66.1% |
| 26 barre, tutto il periodo, tutta la storia | 409 | 0.2 | +2.03% | 1.4 | 69.7% |
| 26 barre, tutto il periodo, ultimi 10 anni | 419 | 0.2 | +1.75% | 1.3 | 68.7% |
| 26 barre, tutto il periodo, **ultimi 5 anni** | 356 | 0.2 | +1.38% | 0.9 | 66.0% |
| 26 barre, tutto il periodo, ultimi 3 anni | 486 | 0.2 | +0.54% | 0.4 | 65.0% |
| 26 barre, 2006-2015, generico | 222 | 0.5 | +0.51% | 0.3 | 65.3% |
| 26 barre, 2006-2015, tutta la storia | 96 | 0.2 | +0.02% | 0.0 | 68.8% |
| 26 barre, 2006-2015, ultimi 10 anni | 117 | 0.2 | +0.85% | 0.4 | 68.4% |
| 26 barre, 2006-2015, **ultimi 5 anni** | 110 | 0.2 | +1.08% | 0.4 | 66.4% |
| 26 barre, 2006-2015, ultimi 3 anni | 106 | 0.2 | +0.82% | 0.4 | 64.2% |
| 26 barre, 2016-2026, generico | 255 | 0.5 | +0.69% | 0.3 | 65.5% |
| 26 barre, 2016-2026, tutta la storia | 115 | 0.2 | +2.21% | 0.6 | 65.2% |
| 26 barre, 2016-2026, ultimi 10 anni | 115 | 0.2 | +0.49% | 0.2 | 63.5% |
| 26 barre, 2016-2026, **ultimi 5 anni** | 87 | 0.2 | +0.51% | 0.2 | 59.8% |
| 26 barre, 2016-2026, ultimi 3 anni | 140 | 0.3 | -1.18% | -0.4 | 65.0% |
| 26 barre, 2021-2026, generico | 140 | 0.5 | +1.65% | 0.4 | 61.4% |
| 26 barre, 2021-2026, tutta la storia | 69 | 0.2 | +4.44% | 0.9 | 63.8% |
| 26 barre, 2021-2026, ultimi 10 anni | 60 | 0.2 | +1.74% | 0.5 | 60.0% |
| 26 barre, 2021-2026, **ultimi 5 anni** | 52 | 0.2 | +3.58% | 0.9 | 61.5% |
| 26 barre, 2021-2026, ultimi 3 anni | 73 | 0.3 | -2.86% | -0.6 | 54.8% |

Dal 2016 in poi, divisi per gruppo:

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, tutta la storia | 36 | 0.2 | +2.02% | 1.2 | 72.2% |
| 4 barre, **ultimi 5 anni** | 26 | 0.1 | +3.36% | 2.4 | 73.1% |
| 13 barre, tutta la storia | 34 | 0.2 | +3.80% | 1.3 | 73.5% |
| 13 barre, **ultimi 5 anni** | 25 | 0.1 | +4.10% | 1.3 | 76.0% |
| 26 barre, tutta la storia | 34 | 0.2 | +0.51% | 0.1 | 67.6% |
| 26 barre, **ultimi 5 anni** | 25 | 0.1 | -0.33% | -0.1 | 60.0% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, tutta la storia | 87 | 0.2 | -1.16% | -0.8 | 56.3% |
| 4 barre, **ultimi 5 anni** | 66 | 0.2 | -0.28% | -0.2 | 59.1% |
| 13 barre, tutta la storia | 83 | 0.2 | +0.11% | 0.0 | 61.4% |
| 13 barre, **ultimi 5 anni** | 62 | 0.2 | +0.20% | 0.1 | 61.3% |
| 26 barre, tutta la storia | 81 | 0.2 | +2.93% | 0.7 | 64.2% |
| 26 barre, **ultimi 5 anni** | 62 | 0.2 | +0.84% | 0.2 | 59.7% |

### 4. Perché i BUY nascono solo sopra la banda

La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda tarata. Confronto con una barra qualsiasi dello stesso titolo nella stessa posizione. Tutti i titoli.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre, chiusura sopra la banda (candidati BUY) | 532 | +2.05% | +1.28% | +0.77% | 1.6 | 60.0% | 56.5% |
| 4 barre, chiusura dentro la banda | 1174 | +1.87% | +1.16% | +0.72% | 1.3 | 58.9% | 55.9% |
| 4 barre, chiusura sotto l'EMA | 2024 | +2.42% | +1.77% | +0.65% | 0.8 | 57.6% | 56.4% |
| 13 barre, chiusura sopra la banda (candidati BUY) | 526 | +5.26% | +3.82% | +1.44% | 2.0 | 66.0% | 60.5% |
| 13 barre, chiusura dentro la banda | 1169 | +4.77% | +3.45% | +1.32% | 1.6 | 65.6% | 59.9% |
| 13 barre, chiusura sotto l'EMA | 2009 | +5.19% | +4.55% | +0.64% | 0.5 | 59.0% | 59.7% |

### 5. Tenuta nel tempo (tutti i titoli)

Contro una barra qualsiasi dello stesso titolo nello stesso periodo.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, 1962-1989, generico | 185 | 0.4 | +0.90% | 1.4 | 57.8% |
| 4 barre, 1962-1989, **tarato sugli ultimi 5 anni** | 93 | 0.2 | +1.25% | 1.4 | 59.1% |
| 4 barre, 1990-1999, generico | 189 | 0.6 | -0.44% | -0.4 | 59.3% |
| 4 barre, 1990-1999, **tarato sugli ultimi 5 anni** | 52 | 0.2 | -0.67% | -0.3 | 53.8% |
| 4 barre, 2000-2009, generico | 116 | 0.3 | -1.96% | -2.0 | 46.6% |
| 4 barre, 2000-2009, **tarato sugli ultimi 5 anni** | 43 | 0.1 | -3.33% | -1.7 | 37.2% |
| 4 barre, 2010-2019, generico | 266 | 0.5 | +1.14% | 1.2 | 70.3% |
| 4 barre, 2010-2019, **tarato sugli ultimi 5 anni** | 112 | 0.2 | +1.12% | 1.0 | 70.5% |
| 4 barre, 2020-2026, generico | 168 | 0.5 | +1.05% | 0.7 | 58.9% |
| 4 barre, 2020-2026, **tarato sugli ultimi 5 anni** | 61 | 0.2 | +1.86% | 1.4 | 63.9% |
| 13 barre, 1962-1989, generico | 185 | 0.4 | +1.11% | 0.9 | 65.9% |
| 13 barre, 1962-1989, **tarato sugli ultimi 5 anni** | 93 | 0.2 | +0.57% | 0.4 | 63.4% |
| 13 barre, 1990-1999, generico | 189 | 0.6 | +0.01% | 0.0 | 67.2% |
| 13 barre, 1990-1999, **tarato sugli ultimi 5 anni** | 52 | 0.2 | +1.54% | 0.6 | 65.4% |
| 13 barre, 2000-2009, generico | 116 | 0.3 | -1.66% | -1.1 | 55.2% |
| 13 barre, 2000-2009, **tarato sugli ultimi 5 anni** | 43 | 0.1 | -3.48% | -1.3 | 51.2% |
| 13 barre, 2010-2019, generico | 266 | 0.5 | +1.59% | 1.3 | 71.1% |
| 13 barre, 2010-2019, **tarato sugli ultimi 5 anni** | 112 | 0.2 | +0.82% | 0.6 | 71.4% |
| 13 barre, 2020-2026, generico | 159 | 0.5 | +1.92% | 0.7 | 67.3% |
| 13 barre, 2020-2026, **tarato sugli ultimi 5 anni** | 56 | 0.2 | +3.91% | 1.3 | 66.1% |

### 6. Quanto può scendere ancora dopo un BUY

Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.

| Barre |  | Calo tipico (mediana) | Un caso su dieci scende oltre | Casi oltre -5% | Casi oltre -10% |
|---|---:|---:|---:|---:|---:|
| 4 | dopo un BUY | -4.3% | -12.6% | 43.5% | 15.2% |
| 4 | dopo una barra qualsiasi sopra la banda | -3.7% | -11.1% | 37.8% | 12.7% |
| 13 | dopo un BUY | -6.3% | -18.5% | 61.0% | 32.0% |
| 13 | dopo una barra qualsiasi sopra la banda | -6.4% | -19.2% | 59.1% | 31.6% |

### 7. Il SELL (trend rotto)

Rendimento dopo un SELL rispetto a una barra qualsiasi dello stesso titolo. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 224 | +2.49% | +1.24% | +1.24% | 1.2 | 65.2% | 55.5% |
| 13 barre | 222 | +3.54% | +3.52% | +0.02% | 0.0 | 63.1% | 58.5% |
| 26 barre | 222 | +6.60% | +7.04% | -0.45% | -0.2 | 60.4% | 60.9% |
| 52 barre | 219 | +9.93% | +14.52% | -4.59% | -1.6 | 61.2% | 64.0% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 389 | +2.77% | +1.47% | +1.30% | 1.3 | 60.9% | 56.4% |
| 13 barre | 388 | +5.71% | +4.19% | +1.52% | 1.3 | 65.2% | 60.3% |
| 26 barre | 384 | +9.78% | +8.35% | +1.42% | 0.9 | 66.1% | 63.6% |
| 52 barre | 378 | +17.97% | +17.42% | +0.55% | 0.2 | 66.9% | 67.4% |

Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), con commissioni dello 0.1% per lato. Valori mediani fra i titoli.

**Sviluppo**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 7.92% | -81% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 4.80% | -66% | 0.6 | 60% | 88% | 6% |

**Verifica**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 9.66% | -74% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 6.34% | -61% | 0.6 | 69% | 69% | 9% |

### 8. Scegliere i parametri titolo per titolo

Prova fatta solo su 1D: su 1W i segnali per titolo sono troppo pochi per scegliere fra combinazioni.

### 9. Stabilità al variare delle soglie di taratura

BUY contro una barra qualsiasi dello stesso titolo, 13 barre dopo. Una soglia spostata alla volta.

|  | Sviluppo: casi | Differenza | t | Verifica: casi | Differenza | t |
|---|---:|---:|---:|---:|---:|---:|
| **Default** | 115 | +3.16% | 2.6 | 241 | +0.58% | 0.5 |
| Banda al 20° percentile | 177 | +3.31% | 3.4 | 342 | +0.98% | 1.0 |
| Banda al 50° percentile | 81 | +3.38% | 2.3 | 169 | +0.66% | 0.5 |
| Ribasso profondo dal 70° percentile | 125 | +3.07% | 2.7 | 268 | +0.75% | 0.7 |
| Ribasso profondo dal 90° percentile | 112 | +2.95% | 2.4 | 230 | +0.82% | 0.7 |
| Volatilità alta dal 40° percentile | 124 | +3.24% | 2.8 | 258 | +0.51% | 0.5 |
| Volatilità alta dal 60° percentile | 108 | +3.23% | 2.5 | 228 | +0.06% | 0.1 |
| Ribasso dal massimo di 10 barre | 103 | +3.66% | 2.8 | 221 | +0.81% | 0.7 |
| Ribasso dal massimo di 40 barre | 120 | +2.77% | 2.3 | 232 | +1.10% | 0.9 |
| Taratura dopo 100 barre | 122 | +1.62% | 1.4 | 225 | -0.30% | -0.3 |
| Taratura dopo 500 barre | 163 | +2.80% | 2.3 | 326 | +1.10% | 0.9 |
| Finestra di 3 anni | 163 | +2.80% | 2.3 | 326 | +1.10% | 0.9 |
| Finestra di 10 anni | 158 | +3.58% | 3.3 | 264 | +1.23% | 1.2 |

### 10. Altre idee provate e scartate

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

### 11. Dettaglio per titolo

La colonna della banda mostra l'ampiezza che l'indicatore usa oggi su ogni titolo. I titoli fuori dallo studio non entrano in nessuna delle tabelle precedenti.

<details><summary>Apri la tabella</summary>

| Titolo | Banda oggi (ATR) | BUY | BUY all'anno | Deboli scartati | SELL | Rendimento medio 13 barre dopo un BUY | Rendimento medio 13 barre di una barra qualsiasi |
|---|---:|---:|---:|---:|---:|---:|---:|
| SPY | 5.0 | 4 | 0.1 | 10 | 7 | +1.31% | +2.38% |
| AAPL | 4.5 | 4 | 0.1 | 1 | 10 | +18.11% | +7.86% |
| JPM | 4.1 | 10 | 0.2 | 6 | 14 | +14.40% | +3.59% |
| XOM | 3.0 | 14 | 0.2 | 10 | 15 | +7.65% | +2.36% |
| KO | 2.6 | 8 | 0.1 | 8 | 11 | +6.16% | +2.99% |
| GE | 6.3 | 10 | 0.2 | 6 | 20 | +12.22% | +2.82% |
| INTC | 2.0 (fissa) | 7 | 0.1 | 2 | 20 | -1.47% | +5.29% |
| BA | 2.0 (fissa) | 15 | 0.2 | 0 | 19 | +6.77% | +3.63% |
| NKE | 2.0 (fissa) | 1 | 0.0 | 1 | 12 | -4.10% | +5.05% |
| F | 2.0 (fissa) | 8 | 0.1 | 1 | 16 | +2.65% | +2.88% |
| ENI.MI | 1.9 | 1 | 0.0 | 3 | 12 | +5.61% | +1.57% |
| ISP.MI | 4.3 | 3 | 0.1 | 11 | 7 | +9.70% | +1.72% |
| SAP.DE | 2.0 (fissa) | 3 | 0.1 | 1 | 10 | -2.36% | +2.90% |
| CSCO | 2.2 | 4 | 0.1 | 1 | 10 | +4.79% | +4.94% |
| PFE | 2.0 (fissa) | 8 | 0.1 | 3 | 16 | +5.58% | +2.83% |
| CAT | 3.7 | 16 | 0.2 | 5 | 26 | +3.52% | +3.35% |
| QQQ | 5.1 | 4 | 0.1 | 3 | 4 | +1.10% | +4.27% |
| IWM | 1.8 | 5 | 0.2 | 8 | 9 | +2.74% | +2.42% |
| MSFT | 3.5 | 8 | 0.2 | 4 | 7 | +10.75% | +5.99% |
| NVDA | 5.1 | 4 | 0.1 | 3 | 8 | -9.16% | +12.55% |
| AMZN | 2.9 | 3 | 0.1 | 2 | 5 | -2.54% | +8.47% |
| GOOGL | 3.6 | 6 | 0.3 | 4 | 5 | +0.68% | +5.90% |
| BAC | 2.0 (fissa) | 11 | 0.2 | 4 | 16 | +6.64% | +3.74% |
| C | 2.0 (fissa) | 5 | 0.1 | 1 | 14 | -5.45% | +3.28% |
| CVX | 2.0 | 15 | 0.2 | 3 | 25 | -0.53% | +2.29% |
| JNJ | 2.0 (fissa) | 14 | 0.2 | 5 | 16 | +3.59% | +3.48% |
| MRK | 3.0 | 13 | 0.2 | 5 | 18 | +8.18% | +2.96% |
| PEP | 2.0 (fissa) | 13 | 0.2 | 3 | 15 | +0.56% | +3.06% |
| PG | 2.1 | 15 | 0.2 | 2 | 19 | +2.40% | +2.73% |
| WMT | 4.3 | 8 | 0.1 | 2 | 13 | +12.00% | +5.62% |
| HD | 1.5 | 5 | 0.1 | 3 | 12 | +11.43% | +5.87% |
| MCD | 3.0 | 10 | 0.2 | 4 | 10 | +12.41% | +4.17% |
| DIS | 2.0 (fissa) | 8 | 0.1 | 5 | 20 | -5.08% | +4.48% |
| MMM | 2.0 (fissa) | 8 | 0.1 | 4 | 15 | +5.07% | +2.30% |
| IBM | 1.8 | 15 | 0.2 | 2 | 20 | +3.34% | +2.31% |
| ORCL | 3.0 | 9 | 0.2 | 5 | 10 | +6.93% | +6.49% |
| T | 2.0 (fissa) | 6 | 0.1 | 5 | 11 | -3.02% | +1.35% |
| VZ | 2.0 (fissa) | 8 | 0.2 | 5 | 18 | +8.83% | +1.21% |
| AMD | 2.3 | 5 | 0.1 | 3 | 14 | +28.61% | +8.07% |
| ADBE | 2.0 (fissa) | 7 | 0.2 | 3 | 16 | +12.61% | +6.15% |
| UNH | 2.0 (fissa) | 4 | 0.1 | 1 | 8 | +2.37% | +7.36% |
| NFLX | 2.0 (fissa) | 5 | 0.2 | 1 | 7 | +22.15% | +10.82% |
| TSLA | 1.8 | 4 | 0.2 | 1 | 4 | +17.00% | +11.95% |
| META | 3.6 | 1 | 0.1 | 1 | 3 | +20.83% | +6.55% |
| UCG.MI | 6.3 | 2 | 0.1 | 2 | 4 | +10.78% | +1.97% |
| ENEL.MI | 2.0 (fissa) | 5 | 0.2 | 1 | 9 | -6.25% | +1.52% |
| STLAM.MI | 2.0 (fissa) | 7 | 0.3 | 0 | 7 | -2.06% | +3.61% |
| LDO.MI | 4.5 | 4 | 0.2 | 1 | 7 | +3.93% | +4.66% |
| SIE.DE | 3.5 | 2 | 0.1 | 5 | 14 | -3.45% | +2.32% |
| MC.PA | 2.0 (fissa) | 4 | 0.1 | 1 | 3 | +4.17% | +3.11% |
| ASML.AS | 2.5 | 5 | 0.2 | 1 | 4 | -2.68% | +6.24% |
| ENR.DE (fuori dallo studio) | 2.0 (fissa) | 1 | 0.2 | 2 | 0 | n/d | n/d |

</details>

