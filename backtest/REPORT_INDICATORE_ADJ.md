# Liquidity Buy Zones: quanto valgono i segnali

Generato da `backtest/make_indicator_report.py --adjusted`. Dati Yahoo Finance fino al 2026-11-30, prezzi rettificati per gli split e per i dividendi (come il grafico TradingView con ADJ attiva). I rendimenti comprendono quindi i dividendi, sia dopo i segnali sia nel confronto.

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
| 5 barre | 881 | +1.03% | +0.35% | +0.69% | 3.6 | 60.5% | 53.7% |
| 20 barre | 877 | +2.35% | +1.33% | +1.02% | 2.8 | 62.3% | 57.6% |
| 60 barre | 875 | +5.86% | +3.99% | +1.88% | 2.8 | 64.8% | 61.5% |
| 120 barre | 866 | +11.08% | +8.18% | +2.90% | 2.6 | 69.2% | 64.6% |
| 250 barre | 850 | +22.28% | +17.89% | +4.39% | 2.8 | 74.2% | 68.9% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1607 | +0.97% | +0.39% | +0.57% | 4.0 | 59.8% | 53.9% |
| 20 barre | 1606 | +2.76% | +1.48% | +1.28% | 4.0 | 62.8% | 57.6% |
| 60 barre | 1598 | +6.92% | +4.47% | +2.46% | 3.5 | 66.7% | 62.3% |
| 120 barre | 1588 | +12.44% | +9.13% | +3.30% | 3.0 | 69.1% | 66.3% |
| 250 barre | 1564 | +24.80% | +19.98% | +4.82% | 2.3 | 75.1% | 71.5% |

Stesso calcolo, ma il confronto è con le barre dello stesso titolo chiuse sopra la banda: così la differenza misura il ribasso sulla liquidità, non il semplice fatto di essere in un trend forte. Sugli orizzonti lunghi le finestre di segnali vicini si sovrappongono per molti mesi, quindi lì `t` sopravvaluta la significatività.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 881 | +1.03% | +0.36% | +0.68% | 3.5 | 60.5% | 54.2% |
| 20 barre | 877 | +2.35% | +1.39% | +0.96% | 2.6 | 62.3% | 58.6% |
| 60 barre | 875 | +5.86% | +4.31% | +1.55% | 2.3 | 64.8% | 63.2% |
| 120 barre | 866 | +11.08% | +9.10% | +1.97% | 1.8 | 69.2% | 67.2% |
| 250 barre | 850 | +22.28% | +19.39% | +2.89% | 1.8 | 74.2% | 72.6% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1607 | +0.97% | +0.38% | +0.58% | 4.1 | 59.8% | 54.0% |
| 20 barre | 1606 | +2.76% | +1.47% | +1.29% | 4.1 | 62.8% | 57.5% |
| 60 barre | 1598 | +6.92% | +4.62% | +2.30% | 3.3 | 66.7% | 62.5% |
| 120 barre | 1588 | +12.44% | +9.54% | +2.90% | 2.6 | 69.1% | 66.8% |
| 250 barre | 1564 | +24.80% | +20.75% | +4.05% | 2.0 | 75.1% | 72.7% |

### 2. Tarare le soglie sul titolo serve?

Regole a confronto, ciascuna contro una barra qualsiasi dello stesso titolo. I segnali deboli sono i candidati che la versione tarata scarta.

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, generico (banda 2 ATR, nessun filtro) | 1832 | 2.4 | +0.36% | 2.5 | 57.6% |
| 5 barre, tarato su tutta la storia del titolo | 851 | 1.1 | +0.69% | 3.4 | 60.3% |
| 5 barre, **tarato sugli ultimi 5 anni: BUY** | 881 | 1.2 | +0.69% | 3.6 | 60.5% |
| 5 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 368 | 0.5 | -0.03% | -0.2 | 53.5% |
| 20 barre, generico (banda 2 ATR, nessun filtro) | 1826 | 2.4 | +0.62% | 2.2 | 61.1% |
| 20 barre, tarato su tutta la storia del titolo | 847 | 1.1 | +1.23% | 3.3 | 62.6% |
| 20 barre, **tarato sugli ultimi 5 anni: BUY** | 877 | 1.1 | +1.02% | 2.8 | 62.3% |
| 20 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 367 | 0.5 | +0.07% | 0.2 | 57.5% |
| 60 barre, generico (banda 2 ATR, nessun filtro) | 1815 | 2.4 | +1.09% | 2.1 | 65.2% |
| 60 barre, tarato su tutta la storia del titolo | 844 | 1.1 | +2.20% | 3.1 | 66.8% |
| 60 barre, **tarato sugli ultimi 5 anni: BUY** | 875 | 1.2 | +1.88% | 2.8 | 64.8% |
| 60 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 361 | 0.5 | +0.13% | 0.2 | 62.6% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, generico (banda 2 ATR, nessun filtro) | 3443 | 2.4 | +0.29% | 2.8 | 56.4% |
| 5 barre, tarato su tutta la storia del titolo | 1460 | 1.0 | +0.64% | 4.0 | 60.0% |
| 5 barre, **tarato sugli ultimi 5 anni: BUY** | 1607 | 1.1 | +0.57% | 4.0 | 59.8% |
| 5 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 717 | 0.5 | -0.21% | -1.4 | 49.8% |
| 20 barre, generico (banda 2 ATR, nessun filtro) | 3439 | 2.4 | +0.54% | 2.3 | 60.7% |
| 20 barre, tarato su tutta la storia del titolo | 1459 | 1.0 | +1.32% | 4.0 | 63.1% |
| 20 barre, **tarato sugli ultimi 5 anni: BUY** | 1606 | 1.1 | +1.28% | 4.0 | 62.8% |
| 20 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 717 | 0.5 | -0.16% | -0.6 | 58.9% |
| 60 barre, generico (banda 2 ATR, nessun filtro) | 3421 | 2.4 | +0.56% | 1.1 | 64.2% |
| 60 barre, tarato su tutta la storia del titolo | 1450 | 1.0 | +2.33% | 3.1 | 66.1% |
| 60 barre, **tarato sugli ultimi 5 anni: BUY** | 1598 | 1.1 | +2.46% | 3.5 | 66.7% |
| 60 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 715 | 0.5 | -1.13% | -1.7 | 61.5% |

### 3. Quanta storia usare per la taratura

I mercati cambiano: le soglie possono guardare tutta la storia del titolo o solo gli ultimi anni. BUY contro una barra qualsiasi dello stesso titolo nello stesso periodo. Tutti i titoli.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 20 barre, tutto il periodo, generico | 5265 | 2.4 | +0.57% | 2.7 | 60.8% |
| 20 barre, tutto il periodo, tutta la storia | 2306 | 1.1 | +1.29% | 4.5 | 62.9% |
| 20 barre, tutto il periodo, ultimi 10 anni | 2532 | 1.2 | +1.16% | 4.3 | 63.0% |
| 20 barre, tutto il periodo, **ultimi 5 anni** | 2483 | 1.1 | +1.19% | 4.3 | 62.6% |
| 20 barre, tutto il periodo, ultimi 3 anni | 2433 | 1.1 | +1.18% | 4.3 | 62.5% |
| 20 barre, 2006-2015, generico | 1205 | 2.4 | +0.03% | 0.1 | 58.0% |
| 20 barre, 2006-2015, tutta la storia | 458 | 0.9 | +0.36% | 0.6 | 58.3% |
| 20 barre, 2006-2015, ultimi 10 anni | 587 | 1.2 | +0.10% | 0.2 | 58.3% |
| 20 barre, 2006-2015, **ultimi 5 anni** | 578 | 1.2 | +0.21% | 0.4 | 57.1% |
| 20 barre, 2006-2015, ultimi 3 anni | 565 | 1.1 | +0.07% | 0.1 | 56.5% |
| 20 barre, 2016-2026, generico | 1392 | 2.5 | +0.37% | 1.0 | 61.1% |
| 20 barre, 2016-2026, tutta la storia | 633 | 1.1 | +0.69% | 1.5 | 63.0% |
| 20 barre, 2016-2026, ultimi 10 anni | 693 | 1.3 | +0.90% | 1.9 | 63.9% |
| 20 barre, 2016-2026, **ultimi 5 anni** | 641 | 1.2 | +0.95% | 1.9 | 63.8% |
| 20 barre, 2016-2026, ultimi 3 anni | 621 | 1.1 | +0.93% | 2.0 | 63.8% |
| 20 barre, 2021-2026, generico | 768 | 2.6 | +0.52% | 1.2 | 60.3% |
| 20 barre, 2021-2026, tutta la storia | 391 | 1.3 | +0.94% | 1.8 | 64.2% |
| 20 barre, 2021-2026, ultimi 10 anni | 414 | 1.4 | +1.17% | 2.3 | 64.5% |
| 20 barre, 2021-2026, **ultimi 5 anni** | 371 | 1.2 | +1.27% | 2.2 | 63.9% |
| 20 barre, 2021-2026, ultimi 3 anni | 351 | 1.2 | +1.18% | 2.2 | 62.7% |
| 60 barre, tutto il periodo, generico | 5236 | 2.4 | +0.74% | 1.7 | 64.5% |
| 60 barre, tutto il periodo, tutta la storia | 2294 | 1.1 | +2.28% | 3.7 | 66.4% |
| 60 barre, tutto il periodo, ultimi 10 anni | 2518 | 1.2 | +2.20% | 3.9 | 66.3% |
| 60 barre, tutto il periodo, **ultimi 5 anni** | 2473 | 1.1 | +2.25% | 4.0 | 66.0% |
| 60 barre, tutto il periodo, ultimi 3 anni | 2424 | 1.1 | +2.14% | 3.8 | 66.1% |
| 60 barre, 2006-2015, generico | 1205 | 2.4 | -0.43% | -0.5 | 59.6% |
| 60 barre, 2006-2015, tutta la storia | 458 | 0.9 | -0.02% | -0.0 | 59.0% |
| 60 barre, 2006-2015, ultimi 10 anni | 587 | 1.2 | +0.23% | 0.3 | 60.0% |
| 60 barre, 2006-2015, **ultimi 5 anni** | 578 | 1.2 | +0.27% | 0.3 | 60.0% |
| 60 barre, 2006-2015, ultimi 3 anni | 565 | 1.1 | +0.26% | 0.3 | 61.2% |
| 60 barre, 2016-2026, generico | 1363 | 2.5 | -0.31% | -0.4 | 65.4% |
| 60 barre, 2016-2026, tutta la storia | 621 | 1.1 | +0.53% | 0.6 | 65.4% |
| 60 barre, 2016-2026, ultimi 10 anni | 679 | 1.2 | +1.15% | 1.4 | 65.1% |
| 60 barre, 2016-2026, **ultimi 5 anni** | 631 | 1.2 | +1.41% | 1.7 | 65.6% |
| 60 barre, 2016-2026, ultimi 3 anni | 612 | 1.1 | +1.17% | 1.4 | 65.0% |
| 60 barre, 2021-2026, generico | 739 | 2.6 | +0.26% | 0.3 | 65.1% |
| 60 barre, 2021-2026, tutta la storia | 379 | 1.3 | +0.63% | 0.5 | 63.9% |
| 60 barre, 2021-2026, ultimi 10 anni | 400 | 1.4 | +1.31% | 1.2 | 63.5% |
| 60 barre, 2021-2026, **ultimi 5 anni** | 361 | 1.2 | +1.69% | 1.5 | 64.0% |
| 60 barre, 2021-2026, ultimi 3 anni | 342 | 1.2 | +1.27% | 1.2 | 62.6% |

Dal 2016 in poi, divisi per gruppo:

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, tutta la storia | 196 | 1.1 | +0.25% | 0.8 | 56.6% |
| 5 barre, **ultimi 5 anni** | 192 | 1.1 | +0.40% | 1.2 | 59.4% |
| 20 barre, tutta la storia | 192 | 1.1 | +0.51% | 0.8 | 65.1% |
| 20 barre, **ultimi 5 anni** | 188 | 1.1 | +0.51% | 0.8 | 66.5% |
| 60 barre, tutta la storia | 189 | 1.1 | +0.98% | 0.6 | 65.1% |
| 60 barre, **ultimi 5 anni** | 186 | 1.1 | +1.74% | 1.1 | 64.0% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, tutta la storia | 442 | 1.2 | +0.31% | 1.1 | 59.7% |
| 5 barre, **ultimi 5 anni** | 454 | 1.2 | +0.25% | 1.0 | 59.3% |
| 20 barre, tutta la storia | 441 | 1.2 | +0.77% | 1.4 | 62.1% |
| 20 barre, **ultimi 5 anni** | 453 | 1.2 | +1.13% | 2.0 | 62.7% |
| 60 barre, tutta la storia | 432 | 1.2 | +0.34% | 0.4 | 65.5% |
| 60 barre, **ultimi 5 anni** | 445 | 1.2 | +1.27% | 1.4 | 66.3% |

### 4. Perché i BUY nascono solo sopra la banda

La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda tarata. Confronto con una barra qualsiasi dello stesso titolo nella stessa posizione. Tutti i titoli.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre, chiusura sopra la banda (candidati BUY) | 3573 | +0.76% | +0.37% | +0.39% | 3.7 | 57.3% | 54.1% |
| 5 barre, chiusura dentro la banda | 5407 | +0.57% | +0.35% | +0.22% | 2.0 | 55.7% | 54.4% |
| 5 barre, chiusura sotto l'EMA | 13185 | +0.50% | +0.41% | +0.09% | 0.6 | 53.4% | 52.9% |
| 20 barre, chiusura sopra la banda (candidati BUY) | 3567 | +2.24% | +1.44% | +0.80% | 3.5 | 61.3% | 57.9% |
| 20 barre, chiusura dentro la banda | 5395 | +1.54% | +1.34% | +0.20% | 0.8 | 58.7% | 58.2% |
| 20 barre, chiusura sotto l'EMA | 13145 | +1.77% | +1.52% | +0.25% | 0.6 | 57.5% | 56.7% |

### 5. Tenuta nel tempo (tutti i titoli)

Contro una barra qualsiasi dello stesso titolo nello stesso periodo.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 5 barre, 1962-1989, generico | 1236 | 2.4 | +0.11% | 0.4 | 55.3% |
| 5 barre, 1962-1989, **tarato sugli ultimi 5 anni** | 561 | 1.1 | +0.99% | 3.1 | 61.5% |
| 5 barre, 1990-1999, generico | 961 | 2.8 | +0.63% | 3.2 | 61.0% |
| 5 barre, 1990-1999, **tarato sugli ultimi 5 anni** | 459 | 1.4 | +0.91% | 3.8 | 63.2% |
| 5 barre, 2000-2009, generico | 818 | 1.7 | +0.40% | 1.5 | 56.6% |
| 5 barre, 2000-2009, **tarato sugli ultimi 5 anni** | 434 | 0.9 | +0.43% | 1.2 | 60.1% |
| 5 barre, 2010-2019, generico | 1376 | 2.7 | +0.18% | 1.1 | 57.1% |
| 5 barre, 2010-2019, **tarato sugli ultimi 5 anni** | 614 | 1.2 | +0.29% | 1.5 | 58.6% |
| 5 barre, 2020-2026, generico | 884 | 2.5 | +0.14% | 0.7 | 54.2% |
| 5 barre, 2020-2026, **tarato sugli ultimi 5 anni** | 420 | 1.2 | +0.22% | 0.8 | 56.7% |
| 20 barre, 1962-1989, generico | 1236 | 2.4 | +0.31% | 0.7 | 59.6% |
| 20 barre, 1962-1989, **tarato sugli ultimi 5 anni** | 561 | 1.1 | +1.69% | 3.2 | 64.9% |
| 20 barre, 1990-1999, generico | 961 | 2.8 | +0.67% | 1.2 | 65.3% |
| 20 barre, 1990-1999, **tarato sugli ultimi 5 anni** | 459 | 1.4 | +1.14% | 1.7 | 65.6% |
| 20 barre, 2000-2009, generico | 818 | 1.7 | +0.57% | 1.0 | 58.9% |
| 20 barre, 2000-2009, **tarato sugli ultimi 5 anni** | 434 | 0.9 | +0.53% | 0.7 | 58.5% |
| 20 barre, 2010-2019, generico | 1376 | 2.7 | +0.23% | 0.6 | 60.8% |
| 20 barre, 2010-2019, **tarato sugli ultimi 5 anni** | 614 | 1.2 | +0.74% | 1.5 | 61.6% |
| 20 barre, 2020-2026, generico | 874 | 2.5 | +0.36% | 0.8 | 59.4% |
| 20 barre, 2020-2026, **tarato sugli ultimi 5 anni** | 415 | 1.2 | +1.00% | 1.6 | 62.2% |

### 6. Quanto può scendere ancora dopo un BUY

Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.

| Barre |  | Calo tipico (mediana) | Un caso su dieci scende oltre | Casi oltre -5% | Casi oltre -10% |
|---|---:|---:|---:|---:|---:|
| 20 | dopo un BUY | -3.6% | -11.1% | 37.5% | 12.0% |
| 20 | dopo una barra qualsiasi sopra la banda | -3.6% | -11.1% | 37.8% | 12.8% |
| 60 | dopo un BUY | -5.7% | -17.4% | 55.3% | 26.8% |
| 60 | dopo una barra qualsiasi sopra la banda | -6.0% | -18.2% | 57.0% | 29.5% |

### 7. Il SELL (trend rotto)

Rendimento dopo un SELL rispetto a una barra qualsiasi dello stesso titolo. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1048 | +0.30% | +0.34% | -0.04% | -0.2 | 55.4% | 53.4% |
| 20 barre | 1045 | +1.03% | +1.31% | -0.29% | -0.8 | 58.3% | 57.1% |
| 60 barre | 1040 | +3.58% | +3.95% | -0.37% | -0.6 | 62.2% | 61.0% |
| 120 barre | 1036 | +7.94% | +8.08% | -0.14% | -0.2 | 63.8% | 64.0% |
| 250 barre | 1026 | +15.31% | +17.66% | -2.35% | -1.7 | 67.4% | 68.1% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 barre | 1932 | +0.57% | +0.39% | +0.18% | 1.0 | 54.2% | 53.8% |
| 20 barre | 1925 | +1.54% | +1.47% | +0.07% | 0.2 | 58.2% | 57.5% |
| 60 barre | 1912 | +4.15% | +4.43% | -0.28% | -0.5 | 62.4% | 62.0% |
| 120 barre | 1901 | +9.16% | +9.08% | +0.09% | 0.1 | 67.4% | 65.9% |
| 250 barre | 1878 | +18.37% | +19.90% | -1.53% | -1.1 | 71.1% | 71.1% |

Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), con commissioni dello 0.1% per lato. Valori mediani fra i titoli.

**Sviluppo**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 12.23% | -80% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 7.59% | -60% | 2.6 | 56% | 81% | 0% |

**Verifica**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 11.70% | -74% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 7.19% | -58% | 2.7 | 59% | 83% | 9% |

### 8. Scegliere i parametri titolo per titolo (prova scartata)

L'alternativa più ovvia per adattarsi al titolo: provare 48 combinazioni di swing (3, 5, 8, 13), EMA (50, 100, 200) e banda fissa (0, 1, 2, 3 ATR) e usare, barra per barra, quella che sul titolo ha reso di più fino a quel momento. Contano solo i segnali con esito già noto; servono almeno 10 segnali; le prime 750 barre non entrano nel conto. Codice in `backtest/per_ticker_tuning.py`.

**Sviluppo, 5 barre**

|  | Casi | Differenza | t |
|---|---:|---:|---:|
| Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR) | 1745 | +0.31% | 2.1 |
| Parametri scelti titolo per titolo sul passato | 1000 | +0.39% | 1.8 |
| Parametri uguali per tutti, solo dove finora hanno reso sul titolo | 1078 | +0.48% | 3.0 |
| Parametri uguali per tutti, dove finora non hanno reso sul titolo | 667 | +0.04% | 0.2 |
| Parametri migliori col senno di poi (non realizzabile) | 845 | +1.21% | 7.9 |

**Verifica, 5 barre**

|  | Casi | Differenza | t |
|---|---:|---:|---:|
| Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR) | 3252 | +0.28% | 2.7 |
| Parametri scelti titolo per titolo sul passato | 2169 | +0.31% | 2.6 |
| Parametri uguali per tutti, solo dove finora hanno reso sul titolo | 1976 | +0.32% | 2.5 |
| Parametri uguali per tutti, dove finora non hanno reso sul titolo | 1276 | +0.22% | 1.6 |
| Parametri migliori col senno di poi (non realizzabile) | 772 | +1.63% | 8.0 |

**Sviluppo, 20 barre**

|  | Casi | Differenza | t |
|---|---:|---:|---:|
| Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR) | 1739 | +0.56% | 2.0 |
| Parametri scelti titolo per titolo sul passato | 1080 | +0.68% | 1.7 |
| Parametri uguali per tutti, solo dove finora hanno reso sul titolo | 1208 | +0.63% | 2.1 |
| Parametri uguali per tutti, dove finora non hanno reso sul titolo | 531 | +0.39% | 0.8 |
| Parametri migliori col senno di poi (non realizzabile) | 691 | +2.31% | 6.9 |

**Verifica, 20 barre**

|  | Casi | Differenza | t |
|---|---:|---:|---:|
| Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR) | 3248 | +0.43% | 1.9 |
| Parametri scelti titolo per titolo sul passato | 2026 | +0.46% | 1.7 |
| Parametri uguali per tutti, solo dove finora hanno reso sul titolo | 1761 | +0.48% | 1.8 |
| Parametri uguali per tutti, dove finora non hanno reso sul titolo | 1487 | +0.37% | 1.3 |
| Parametri migliori col senno di poi (non realizzabile) | 762 | +3.02% | 7.6 |

L'ultima riga sceglie la combinazione conoscendo già tutta la storia: è il numero che si vede ottimizzando gli input a mano sul grafico, e non è ottenibile in anticipo.

### 9. Stabilità al variare delle soglie di taratura

BUY contro una barra qualsiasi dello stesso titolo, 20 barre dopo. Una soglia spostata alla volta.

|  | Sviluppo: casi | Differenza | t | Verifica: casi | Differenza | t |
|---|---:|---:|---:|---:|---:|---:|
| **Default** | 877 | +1.02% | 2.8 | 1606 | +1.28% | 4.0 |
| Banda al 20° percentile | 1336 | +0.85% | 2.6 | 2448 | +0.96% | 3.6 |
| Banda al 50° percentile | 451 | +1.65% | 3.2 | 867 | +1.80% | 4.4 |
| Ribasso profondo dal 70° percentile | 1124 | +0.86% | 2.7 | 2107 | +1.03% | 3.8 |
| Ribasso profondo dal 90° percentile | 745 | +1.05% | 2.6 | 1354 | +1.39% | 4.0 |
| Volatilità alta dal 40° percentile | 925 | +0.89% | 2.5 | 1708 | +1.17% | 3.8 |
| Volatilità alta dal 60° percentile | 833 | +0.99% | 2.6 | 1525 | +1.31% | 4.1 |
| Ribasso dal massimo di 10 barre | 916 | +0.92% | 2.6 | 1682 | +1.15% | 3.9 |
| Ribasso dal massimo di 40 barre | 749 | +0.90% | 2.2 | 1385 | +1.28% | 3.7 |
| Taratura dopo 100 barre | 871 | +1.00% | 2.7 | 1598 | +1.16% | 3.7 |
| Taratura dopo 500 barre | 899 | +0.95% | 2.5 | 1661 | +1.25% | 4.0 |
| Finestra di 3 anni | 837 | +1.08% | 2.9 | 1596 | +1.24% | 3.9 |
| Finestra di 10 anni | 909 | +0.96% | 2.7 | 1623 | +1.27% | 4.1 |

### 10. Altre idee provate e scartate

Tutti i titoli. Confronto con una barra qualsiasi dello stesso titolo sopra l'EMA.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 20 barre | 197235 | +1.51% | +1.41% | +0.10% | 0.7 | 58.4% | 57.9% |
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 250 barre | 192698 | +18.87% | +19.28% | -0.41% | -0.6 | 71.3% | 71.5% |
| Vendere quando viene preso uno swing high, 20 barre | 23366 | +1.40% | +1.41% | -0.01% | -0.1 | 58.0% | 57.9% |
| Vendere quando viene preso uno swing high, 250 barre | 22897 | +19.48% | +19.34% | +0.14% | 0.2 | 71.3% | 71.3% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 20 barre | 59875 | +1.51% | +1.48% | +0.03% | 0.1 | 58.0% | 58.5% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 250 barre | 58936 | +24.33% | +20.23% | +4.11% | 3.5 | 75.3% | 72.1% |

Una regola di vendita utile dovrebbe avere una differenza chiaramente negativa.

### 11. Dettaglio per titolo

La colonna della banda mostra l'ampiezza che l'indicatore usa oggi su ogni titolo. I titoli fuori dallo studio non entrano in nessuna delle tabelle precedenti.

<details><summary>Apri la tabella</summary>

| Titolo | Banda oggi (ATR) | BUY | BUY all'anno | Deboli scartati | SELL | Rendimento medio 20 barre dopo un BUY | Rendimento medio 20 barre di una barra qualsiasi |
|---|---:|---:|---:|---:|---:|---:|---:|
| SPY | 5.0 | 50 | 1.5 | 18 | 30 | +1.11% | +0.92% |
| AAPL | 3.3 | 41 | 0.9 | 19 | 55 | +4.61% | +2.31% |
| JPM | 3.4 | 53 | 1.1 | 31 | 57 | +1.59% | +1.39% |
| XOM | 2.7 | 75 | 1.2 | 21 | 79 | +2.88% | +1.14% |
| KO | 2.7 | 84 | 1.3 | 29 | 73 | +2.02% | +1.21% |
| GE | 5.2 | 62 | 1.0 | 33 | 84 | +1.85% | +1.09% |
| INTC | 2.6 | 57 | 1.2 | 21 | 69 | -0.95% | +1.69% |
| BA | 2.2 | 78 | 1.2 | 25 | 78 | +1.34% | +1.39% |
| NKE | 1.5 | 53 | 1.2 | 15 | 44 | +2.43% | +1.52% |
| F | 1.7 | 69 | 1.3 | 11 | 91 | +3.69% | +1.10% |
| ENI.MI | 3.0 | 41 | 1.3 | 12 | 63 | +1.55% | +0.96% |
| ISP.MI | 5.0 | 32 | 1.0 | 27 | 41 | +4.48% | +1.52% |
| SAP.DE | 4.4 | 33 | 1.2 | 22 | 54 | +2.56% | +1.15% |
| CSCO | 3.3 | 39 | 1.1 | 20 | 34 | +5.25% | +2.06% |
| PFE | 1.4 | 50 | 0.9 | 32 | 100 | +3.37% | +1.05% |
| CAT | 3.5 | 64 | 1.0 | 32 | 96 | +2.29% | +1.28% |
| QQQ | 4.6 | 29 | 1.0 | 15 | 29 | +2.28% | +0.86% |
| IWM | 2.4 | 28 | 1.1 | 19 | 35 | +1.86% | +0.85% |
| MSFT | 3.2 | 48 | 1.2 | 23 | 48 | +2.31% | +2.09% |
| NVDA | 3.8 | 27 | 1.0 | 17 | 26 | +7.84% | +3.70% |
| AMZN | 2.5 | 25 | 0.8 | 14 | 39 | +6.58% | +3.01% |
| GOOGL | 2.8 | 34 | 1.5 | 12 | 25 | +1.11% | +1.71% |
| BAC | 3.2 | 53 | 1.0 | 39 | 68 | +5.54% | +1.08% |
| C | 3.8 | 57 | 1.1 | 24 | 71 | +1.97% | +1.00% |
| CVX | 2.2 | 77 | 1.2 | 29 | 116 | +1.72% | +1.05% |
| JNJ | 2.5 | 81 | 1.2 | 34 | 84 | +1.66% | +1.31% |
| MRK | 3.4 | 65 | 1.0 | 23 | 67 | +0.94% | +1.25% |
| PEP | 1.5 | 73 | 1.3 | 34 | 83 | -0.08% | +1.15% |
| PG | 2.0 | 74 | 1.1 | 36 | 97 | +1.20% | +1.06% |
| WMT | 4.0 | 64 | 1.2 | 29 | 80 | +2.05% | +1.85% |
| HD | 1.7 | 50 | 1.1 | 25 | 50 | +3.19% | +1.93% |
| MCD | 2.0 | 77 | 1.3 | 24 | 74 | +1.91% | +1.35% |
| DIS | 1.6 | 64 | 1.0 | 27 | 85 | +2.53% | +1.44% |
| MMM | 3.4 | 68 | 1.0 | 34 | 98 | +1.53% | +0.97% |
| IBM | 2.9 | 87 | 1.3 | 19 | 103 | +0.79% | +0.98% |
| ORCL | 3.1 | 55 | 1.4 | 26 | 63 | +6.06% | +2.30% |
| T | 3.0 | 61 | 1.4 | 13 | 67 | +0.84% | +1.04% |
| VZ | 2.3 | 50 | 1.2 | 16 | 66 | +1.90% | +0.90% |
| AMD | 2.5 | 50 | 1.1 | 11 | 66 | +7.81% | +2.29% |
| ADBE | 2.4 | 31 | 0.8 | 26 | 54 | +4.39% | +1.92% |
| UNH | 2.3 | 38 | 0.9 | 28 | 43 | +2.92% | +2.02% |
| NFLX | 4.4 | 25 | 1.0 | 15 | 22 | +8.99% | +3.31% |
| TSLA | 1.6 | 15 | 0.9 | 2 | 31 | -4.47% | +4.26% |
| META | 4.7 | 14 | 1.0 | 10 | 16 | +6.97% | +2.41% |
| UCG.MI | 5.8 | 15 | 0.6 | 16 | 29 | +2.00% | +0.79% |
| ENEL.MI | 3.8 | 32 | 1.2 | 13 | 31 | +2.53% | +0.78% |
| STLAM.MI | 2.6 | 23 | 0.9 | 8 | 26 | +8.06% | +0.78% |
| LDO.MI | 4.2 | 24 | 1.1 | 10 | 33 | +8.01% | +1.14% |
| SIE.DE | 3.4 | 31 | 1.0 | 20 | 45 | +1.26% | +1.18% |
| MC.PA | 2.4 | 29 | 1.1 | 12 | 34 | +3.63% | +0.91% |
| ASML.AS | 3.0 | 33 | 1.2 | 14 | 30 | +6.06% | +2.54% |
| ENR.DE (fuori dallo studio) | 4.6 | 6 | 1.0 | 2 | 2 | +7.92% | +3.59% |

</details>


## Timeframe 1W

### 1. Dopo un BUY il prezzo sale più del solito?

Confronto con una barra qualsiasi dello stesso titolo.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 123 | +3.09% | +1.44% | +1.65% | 2.2 | 66.7% | 57.3% |
| 13 barre | 121 | +4.89% | +4.11% | +0.79% | 0.7 | 62.8% | 61.4% |
| 26 barre | 121 | +10.44% | +8.23% | +2.22% | 1.3 | 71.1% | 64.3% |
| 52 barre | 119 | +18.50% | +16.99% | +1.51% | 0.5 | 71.4% | 68.7% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 252 | +1.83% | +1.65% | +0.19% | 0.3 | 58.7% | 58.1% |
| 13 barre | 248 | +6.07% | +4.71% | +1.36% | 1.3 | 65.7% | 63.0% |
| 26 barre | 248 | +9.76% | +9.42% | +0.34% | 0.2 | 68.1% | 67.0% |
| 52 barre | 244 | +17.44% | +19.88% | -2.44% | -1.0 | 76.6% | 72.5% |

Stesso calcolo, ma il confronto è con le barre dello stesso titolo chiuse sopra la banda: così la differenza misura il ribasso sulla liquidità, non il semplice fatto di essere in un trend forte. Sugli orizzonti lunghi le finestre di segnali vicini si sovrappongono per molti mesi, quindi lì `t` sopravvaluta la significatività.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 123 | +3.09% | +1.38% | +1.71% | 2.3 | 66.7% | 57.8% |
| 13 barre | 121 | +4.89% | +4.12% | +0.77% | 0.7 | 62.8% | 61.5% |
| 26 barre | 121 | +10.44% | +8.60% | +1.85% | 1.1 | 71.1% | 65.9% |
| 52 barre | 119 | +18.50% | +17.53% | +0.97% | 0.3 | 71.4% | 70.8% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 252 | +1.83% | +1.52% | +0.32% | 0.4 | 58.7% | 58.0% |
| 13 barre | 248 | +6.07% | +4.45% | +1.62% | 1.5 | 65.7% | 63.2% |
| 26 barre | 248 | +9.76% | +9.18% | +0.58% | 0.4 | 68.1% | 67.5% |
| 52 barre | 244 | +17.44% | +18.56% | -1.12% | -0.5 | 76.6% | 72.6% |

### 2. Tarare le soglie sul titolo serve?

Regole a confronto, ciascuna contro una barra qualsiasi dello stesso titolo. I segnali deboli sono i candidati che la versione tarata scarta.

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, generico (banda 2 ATR, nessun filtro) | 359 | 0.5 | +0.65% | 1.3 | 60.4% |
| 4 barre, tarato su tutta la storia del titolo | 153 | 0.2 | +1.07% | 1.3 | 64.7% |
| 4 barre, **tarato sugli ultimi 5 anni: BUY** | 123 | 0.2 | +1.65% | 2.2 | 66.7% |
| 4 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 68 | 0.1 | +0.28% | 0.3 | 63.2% |
| 13 barre, generico (banda 2 ATR, nessun filtro) | 357 | 0.5 | +0.18% | 0.2 | 64.4% |
| 13 barre, tarato su tutta la storia del titolo | 151 | 0.2 | +0.99% | 0.8 | 63.6% |
| 13 barre, **tarato sugli ultimi 5 anni: BUY** | 121 | 0.2 | +0.79% | 0.7 | 62.8% |
| 13 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 68 | 0.1 | -0.19% | -0.2 | 66.2% |
| 26 barre, generico (banda 2 ATR, nessun filtro) | 356 | 0.5 | -0.54% | -0.4 | 66.3% |
| 26 barre, tarato su tutta la storia del titolo | 151 | 0.2 | +0.97% | 0.5 | 70.2% |
| 26 barre, **tarato sugli ultimi 5 anni: BUY** | 121 | 0.2 | +2.22% | 1.3 | 71.1% |
| 26 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 68 | 0.1 | +0.11% | 0.1 | 70.6% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, generico (banda 2 ATR, nessun filtro) | 692 | 0.5 | +0.25% | 0.5 | 61.7% |
| 4 barre, tarato su tutta la storia del titolo | 280 | 0.2 | +0.64% | 1.0 | 61.1% |
| 4 barre, **tarato sugli ultimi 5 anni: BUY** | 252 | 0.2 | +0.19% | 0.3 | 58.7% |
| 4 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 103 | 0.1 | +0.47% | 0.6 | 63.1% |
| 13 barre, generico (banda 2 ATR, nessun filtro) | 685 | 0.5 | +1.24% | 1.6 | 67.4% |
| 13 barre, tarato su tutta la storia del titolo | 276 | 0.2 | +1.85% | 1.8 | 67.4% |
| 13 barre, **tarato sugli ultimi 5 anni: BUY** | 248 | 0.2 | +1.36% | 1.3 | 65.7% |
| 13 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 102 | 0.1 | +2.79% | 1.9 | 76.5% |
| 26 barre, generico (banda 2 ATR, nessun filtro) | 683 | 0.5 | +0.55% | 0.5 | 68.8% |
| 26 barre, tarato su tutta la storia del titolo | 275 | 0.2 | +2.25% | 1.5 | 71.6% |
| 26 barre, **tarato sugli ultimi 5 anni: BUY** | 248 | 0.2 | +0.34% | 0.2 | 68.1% |
| 26 barre, tarato sugli ultimi 5 anni: segnali deboli scartati | 102 | 0.1 | +4.10% | 1.6 | 75.5% |

### 3. Quanta storia usare per la taratura

I mercati cambiano: le soglie possono guardare tutta la storia del titolo o solo gli ultimi anni. BUY contro una barra qualsiasi dello stesso titolo nello stesso periodo. Tutti i titoli.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 13 barre, tutto il periodo, generico | 1042 | 0.5 | +0.88% | 1.4 | 66.4% |
| 13 barre, tutto il periodo, tutta la storia | 427 | 0.2 | +1.55% | 1.7 | 66.0% |
| 13 barre, tutto il periodo, ultimi 10 anni | 426 | 0.2 | +2.25% | 2.8 | 66.9% |
| 13 barre, tutto il periodo, **ultimi 5 anni** | 369 | 0.2 | +1.17% | 1.3 | 64.8% |
| 13 barre, tutto il periodo, ultimi 3 anni | 568 | 0.3 | +0.86% | 1.0 | 65.3% |
| 13 barre, 2006-2015, generico | 246 | 0.5 | +1.94% | 2.0 | 69.1% |
| 13 barre, 2006-2015, tutta la storia | 99 | 0.2 | +2.62% | 2.0 | 70.7% |
| 13 barre, 2006-2015, ultimi 10 anni | 122 | 0.3 | +2.76% | 2.2 | 69.7% |
| 13 barre, 2006-2015, **ultimi 5 anni** | 117 | 0.2 | +1.16% | 0.8 | 67.5% |
| 13 barre, 2006-2015, ultimi 3 anni | 113 | 0.2 | +1.62% | 1.4 | 68.1% |
| 13 barre, 2016-2026, generico | 308 | 0.6 | +0.80% | 0.5 | 69.2% |
| 13 barre, 2016-2026, tutta la storia | 125 | 0.2 | +0.65% | 0.3 | 68.0% |
| 13 barre, 2016-2026, ultimi 10 anni | 117 | 0.2 | +1.93% | 1.0 | 70.1% |
| 13 barre, 2016-2026, **ultimi 5 anni** | 86 | 0.2 | +1.10% | 0.5 | 66.3% |
| 13 barre, 2016-2026, ultimi 3 anni | 186 | 0.3 | -0.09% | -0.0 | 67.7% |
| 13 barre, 2021-2026, generico | 168 | 0.6 | +1.52% | 0.7 | 66.1% |
| 13 barre, 2021-2026, tutta la storia | 71 | 0.2 | +1.36% | 0.4 | 64.8% |
| 13 barre, 2021-2026, ultimi 10 anni | 64 | 0.2 | +3.04% | 1.3 | 70.3% |
| 13 barre, 2021-2026, **ultimi 5 anni** | 51 | 0.2 | +3.48% | 1.1 | 64.7% |
| 13 barre, 2021-2026, ultimi 3 anni | 94 | 0.3 | -0.01% | -0.0 | 61.7% |
| 26 barre, tutto il periodo, generico | 1039 | 0.5 | +0.18% | 0.2 | 67.9% |
| 26 barre, tutto il periodo, tutta la storia | 426 | 0.2 | +1.79% | 1.4 | 71.1% |
| 26 barre, tutto il periodo, ultimi 10 anni | 424 | 0.2 | +1.75% | 1.5 | 72.4% |
| 26 barre, tutto il periodo, **ultimi 5 anni** | 369 | 0.2 | +0.96% | 0.7 | 69.1% |
| 26 barre, tutto il periodo, ultimi 3 anni | 565 | 0.3 | -0.21% | -0.2 | 65.5% |
| 26 barre, 2006-2015, generico | 246 | 0.5 | +0.94% | 0.6 | 69.1% |
| 26 barre, 2006-2015, tutta la storia | 99 | 0.2 | +1.43% | 0.6 | 73.7% |
| 26 barre, 2006-2015, ultimi 10 anni | 122 | 0.3 | +1.75% | 0.9 | 76.2% |
| 26 barre, 2006-2015, **ultimi 5 anni** | 117 | 0.2 | +1.90% | 0.8 | 72.6% |
| 26 barre, 2006-2015, ultimi 3 anni | 113 | 0.2 | +1.14% | 0.5 | 67.3% |
| 26 barre, 2016-2026, generico | 305 | 0.6 | -0.01% | -0.0 | 68.9% |
| 26 barre, 2016-2026, tutta la storia | 124 | 0.2 | +1.36% | 0.4 | 67.7% |
| 26 barre, 2016-2026, ultimi 10 anni | 115 | 0.2 | +0.86% | 0.3 | 68.7% |
| 26 barre, 2016-2026, **ultimi 5 anni** | 86 | 0.2 | -0.44% | -0.1 | 62.8% |
| 26 barre, 2016-2026, ultimi 3 anni | 183 | 0.3 | -2.49% | -0.9 | 64.5% |
| 26 barre, 2021-2026, generico | 165 | 0.6 | +1.56% | 0.5 | 64.2% |
| 26 barre, 2021-2026, tutta la storia | 70 | 0.3 | +4.29% | 0.9 | 62.9% |
| 26 barre, 2021-2026, ultimi 10 anni | 62 | 0.2 | +2.86% | 0.8 | 64.5% |
| 26 barre, 2021-2026, **ultimi 5 anni** | 51 | 0.2 | +3.36% | 0.8 | 60.8% |
| 26 barre, 2021-2026, ultimi 3 anni | 91 | 0.3 | -2.97% | -0.7 | 54.9% |

Dal 2016 in poi, divisi per gruppo:

**Sviluppo**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, tutta la storia | 40 | 0.2 | +2.06% | 1.4 | 75.0% |
| 4 barre, **ultimi 5 anni** | 27 | 0.2 | +3.77% | 2.6 | 85.2% |
| 13 barre, tutta la storia | 38 | 0.2 | +1.81% | 0.6 | 73.7% |
| 13 barre, **ultimi 5 anni** | 25 | 0.1 | +1.14% | 0.5 | 76.0% |
| 26 barre, tutta la storia | 38 | 0.2 | -2.83% | -0.8 | 63.2% |
| 26 barre, **ultimi 5 anni** | 25 | 0.1 | -1.96% | -0.6 | 64.0% |

**Verifica**

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, tutta la storia | 91 | 0.2 | -0.99% | -0.7 | 62.6% |
| 4 barre, **ultimi 5 anni** | 65 | 0.2 | -0.37% | -0.3 | 60.0% |
| 13 barre, tutta la storia | 87 | 0.2 | +0.14% | 0.1 | 65.5% |
| 13 barre, **ultimi 5 anni** | 61 | 0.2 | +1.09% | 0.4 | 62.3% |
| 26 barre, tutta la storia | 86 | 0.2 | +3.21% | 0.9 | 69.8% |
| 26 barre, **ultimi 5 anni** | 61 | 0.2 | +0.18% | 0.1 | 62.3% |

### 4. Perché i BUY nascono solo sopra la banda

La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda tarata. Confronto con una barra qualsiasi dello stesso titolo nella stessa posizione. Tutti i titoli.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre, chiusura sopra la banda (candidati BUY) | 546 | +2.16% | +1.48% | +0.68% | 1.4 | 61.9% | 58.1% |
| 4 barre, chiusura dentro la banda | 1260 | +1.96% | +1.36% | +0.60% | 1.1 | 60.2% | 57.5% |
| 4 barre, chiusura sotto l'EMA | 1632 | +2.69% | +2.19% | +0.51% | 0.5 | 57.7% | 57.5% |
| 13 barre, chiusura sopra la banda (candidati BUY) | 539 | +5.81% | +4.34% | +1.47% | 2.1 | 67.2% | 62.9% |
| 13 barre, chiusura dentro la banda | 1256 | +4.99% | +3.93% | +1.06% | 1.3 | 66.1% | 61.8% |
| 13 barre, chiusura sotto l'EMA | 1623 | +6.47% | +5.88% | +0.59% | 0.4 | 59.7% | 61.8% |

### 5. Tenuta nel tempo (tutti i titoli)

Contro una barra qualsiasi dello stesso titolo nello stesso periodo.

|  | Casi | Per titolo all'anno | Differenza | t | Positivi dopo |
|---|---:|---:|---:|---:|---:|
| 4 barre, 1962-1989, generico | 213 | 0.5 | +0.40% | 0.7 | 56.8% |
| 4 barre, 1962-1989, **tarato sugli ultimi 5 anni** | 105 | 0.2 | +1.44% | 1.6 | 59.0% |
| 4 barre, 1990-1999, generico | 203 | 0.6 | -0.04% | -0.0 | 62.6% |
| 4 barre, 1990-1999, **tarato sugli ultimi 5 anni** | 41 | 0.1 | -1.73% | -0.8 | 46.3% |
| 4 barre, 2000-2009, generico | 133 | 0.3 | -1.55% | -1.5 | 53.4% |
| 4 barre, 2000-2009, **tarato sugli ultimi 5 anni** | 46 | 0.1 | -2.38% | -1.4 | 56.5% |
| 4 barre, 2010-2019, generico | 309 | 0.6 | +0.86% | 0.9 | 67.6% |
| 4 barre, 2010-2019, **tarato sugli ultimi 5 anni** | 124 | 0.2 | +1.50% | 1.5 | 69.4% |
| 4 barre, 2020-2026, generico | 193 | 0.6 | +0.75% | 0.6 | 60.1% |
| 4 barre, 2020-2026, **tarato sugli ultimi 5 anni** | 59 | 0.2 | +0.78% | 0.6 | 62.7% |
| 13 barre, 1962-1989, generico | 213 | 0.5 | +0.20% | 0.2 | 62.4% |
| 13 barre, 1962-1989, **tarato sugli ultimi 5 anni** | 105 | 0.2 | +0.54% | 0.4 | 60.0% |
| 13 barre, 1990-1999, generico | 203 | 0.6 | -0.18% | -0.2 | 67.0% |
| 13 barre, 1990-1999, **tarato sugli ultimi 5 anni** | 41 | 0.1 | +0.39% | 0.1 | 68.3% |
| 13 barre, 2000-2009, generico | 133 | 0.3 | -0.66% | -0.5 | 57.1% |
| 13 barre, 2000-2009, **tarato sugli ultimi 5 anni** | 46 | 0.1 | -1.14% | -0.5 | 58.7% |
| 13 barre, 2010-2019, generico | 309 | 0.6 | +1.13% | 1.1 | 71.8% |
| 13 barre, 2010-2019, **tarato sugli ultimi 5 anni** | 124 | 0.2 | +0.95% | 0.8 | 69.4% |
| 13 barre, 2020-2026, generico | 184 | 0.5 | +1.71% | 0.7 | 67.9% |
| 13 barre, 2020-2026, **tarato sugli ultimi 5 anni** | 53 | 0.2 | +3.14% | 1.0 | 66.0% |

### 6. Quanto può scendere ancora dopo un BUY

Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.

| Barre |  | Calo tipico (mediana) | Un caso su dieci scende oltre | Casi oltre -5% | Casi oltre -10% |
|---|---:|---:|---:|---:|---:|
| 4 | dopo un BUY | -3.9% | -11.7% | 38.9% | 15.2% |
| 4 | dopo una barra qualsiasi sopra la banda | -3.5% | -10.8% | 36.3% | 12.0% |
| 13 | dopo un BUY | -6.0% | -19.3% | 56.1% | 31.2% |
| 13 | dopo una barra qualsiasi sopra la banda | -6.1% | -18.5% | 56.9% | 29.9% |

### 7. Il SELL (trend rotto)

Rendimento dopo un SELL rispetto a una barra qualsiasi dello stesso titolo. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.

**Sviluppo**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 191 | +2.50% | +1.50% | +1.01% | 0.9 | 63.9% | 57.3% |
| 13 barre | 190 | +5.14% | +4.27% | +0.87% | 0.6 | 61.1% | 61.1% |
| 26 barre | 190 | +6.62% | +8.54% | -1.92% | -0.8 | 57.4% | 64.2% |
| 52 barre | 188 | +12.72% | +17.61% | -4.89% | -1.3 | 61.2% | 68.6% |

**Verifica**

| Dopo | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| 4 barre | 328 | +2.92% | +1.73% | +1.19% | 1.1 | 61.9% | 57.9% |
| 13 barre | 327 | +5.89% | +5.00% | +0.89% | 0.6 | 62.4% | 62.7% |
| 26 barre | 324 | +11.17% | +9.95% | +1.22% | 0.6 | 66.0% | 66.5% |
| 52 barre | 318 | +20.81% | +20.85% | -0.04% | -0.0 | 67.6% | 71.3% |

Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), con commissioni dello 0.1% per lato. Valori mediani fra i titoli.

**Sviluppo**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 11.08% | -77% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 7.62% | -61% | 0.5 | 69% | 88% | 0% |

**Verifica**

|  | CAGR | Max drawdown | Cambi all'anno | Tempo investito | Titoli con drawdown minore | Titoli con CAGR maggiore |
|---|---:|---:|---:|---:|---:|---:|
| Buy & hold | 12.63% | -70% | 0.0 | 100% |  |  |
| Investito solo in regime rialzista | 8.21% | -59% | 0.5 | 74% | 74% | 6% |

### 8. Scegliere i parametri titolo per titolo

Prova fatta solo su 1D: su 1W i segnali per titolo sono troppo pochi per scegliere fra combinazioni.

### 9. Stabilità al variare delle soglie di taratura

BUY contro una barra qualsiasi dello stesso titolo, 13 barre dopo. Una soglia spostata alla volta.

|  | Sviluppo: casi | Differenza | t | Verifica: casi | Differenza | t |
|---|---:|---:|---:|---:|---:|---:|
| **Default** | 121 | +0.79% | 0.7 | 248 | +1.36% | 1.3 |
| Banda al 20° percentile | 182 | +1.31% | 1.4 | 359 | +1.19% | 1.3 |
| Banda al 50° percentile | 87 | -0.20% | -0.2 | 170 | +1.28% | 1.1 |
| Ribasso profondo dal 70° percentile | 135 | +0.80% | 0.8 | 277 | +1.48% | 1.4 |
| Ribasso profondo dal 90° percentile | 118 | +0.69% | 0.6 | 229 | +1.91% | 1.7 |
| Volatilità alta dal 40° percentile | 132 | +1.12% | 1.1 | 264 | +1.26% | 1.2 |
| Volatilità alta dal 60° percentile | 116 | +0.67% | 0.6 | 230 | +1.17% | 1.1 |
| Ribasso dal massimo di 10 barre | 102 | +1.53% | 1.3 | 222 | +1.59% | 1.4 |
| Ribasso dal massimo di 40 barre | 123 | +0.82% | 0.8 | 232 | +1.98% | 1.7 |
| Taratura dopo 100 barre | 117 | +0.43% | 0.4 | 235 | +0.95% | 0.8 |
| Taratura dopo 500 barre | 194 | +0.51% | 0.4 | 374 | +1.04% | 1.0 |
| Finestra di 3 anni | 194 | +0.51% | 0.4 | 374 | +1.04% | 1.0 |
| Finestra di 10 anni | 162 | +2.30% | 2.2 | 264 | +2.22% | 2.2 |

### 10. Altre idee provate e scartate

Tutti i titoli. Confronto con una barra qualsiasi dello stesso titolo sopra l'EMA.

|  | Casi | Rendimento medio dopo | Rendimento medio di confronto | Differenza | t | Positivi dopo | Positivi di confronto |
|---|---:|---:|---:|---:|---:|---:|---:|
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 13 barre | 44292 | +4.41% | +4.32% | +0.09% | 0.3 | 63.2% | 62.7% |
| Comprare il ritorno sulla banda EMA 12/21 in uptrend, 52 barre | 43393 | +16.85% | +17.88% | -1.03% | -1.3 | 70.4% | 71.2% |
| Vendere quando viene preso uno swing high, 13 barre | 4773 | +4.26% | +4.36% | -0.10% | -0.3 | 62.4% | 62.8% |
| Vendere quando viene preso uno swing high, 52 barre | 4686 | +18.92% | +18.14% | +0.79% | 0.9 | 71.8% | 71.2% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 13 barre | 11970 | +4.46% | +4.69% | -0.23% | -0.5 | 64.5% | 64.5% |
| Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più), 52 barre | 11722 | +20.67% | +19.73% | +0.94% | 0.8 | 75.6% | 73.4% |

Una regola di vendita utile dovrebbe avere una differenza chiaramente negativa.

### 11. Dettaglio per titolo

La colonna della banda mostra l'ampiezza che l'indicatore usa oggi su ogni titolo. I titoli fuori dallo studio non entrano in nessuna delle tabelle precedenti.

<details><summary>Apri la tabella</summary>

| Titolo | Banda oggi (ATR) | BUY | BUY all'anno | Deboli scartati | SELL | Rendimento medio 13 barre dopo un BUY | Rendimento medio 13 barre di una barra qualsiasi |
|---|---:|---:|---:|---:|---:|---:|---:|
| SPY | 5.6 | 6 | 0.2 | 8 | 6 | +3.65% | +2.85% |
| AAPL | 4.6 | 4 | 0.1 | 1 | 9 | +18.24% | +8.04% |
| JPM | 4.6 | 9 | 0.2 | 5 | 15 | +7.49% | +4.60% |
| XOM | 4.1 | 13 | 0.2 | 9 | 14 | +7.22% | +3.59% |
| KO | 4.0 | 9 | 0.1 | 7 | 10 | +6.64% | +3.74% |
| GE | 6.4 | 11 | 0.2 | 9 | 16 | +1.64% | +3.57% |
| INTC | 2.0 (fissa) | 7 | 0.1 | 2 | 16 | -3.60% | +5.65% |
| BA | 2.0 (fissa) | 11 | 0.2 | 0 | 15 | +6.99% | +4.22% |
| NKE | 2.0 (fissa) | 1 | 0.0 | 1 | 12 | -3.91% | +5.31% |
| F | 1.0 | 8 | 0.1 | 5 | 13 | +2.18% | +3.98% |
| ENI.MI | 3.7 | 2 | 0.1 | 1 | 11 | +6.98% | +2.99% |
| ISP.MI | 5.6 | 4 | 0.1 | 12 | 6 | +6.11% | +3.49% |
| SAP.DE | 2.0 (fissa) | 3 | 0.1 | 1 | 11 | +1.03% | +3.44% |
| CSCO | 2.4 | 6 | 0.2 | 1 | 8 | +15.38% | +5.31% |
| PFE | 2.0 (fissa) | 9 | 0.2 | 2 | 9 | +5.51% | +3.74% |
| CAT | 4.1 | 20 | 0.3 | 5 | 21 | +1.36% | +3.87% |
| QQQ | 5.3 | 4 | 0.1 | 3 | 4 | +1.26% | +4.47% |
| IWM | 2.1 | 6 | 0.2 | 7 | 9 | +8.22% | +2.78% |
| MSFT | 3.7 | 5 | 0.1 | 4 | 9 | +11.89% | +6.36% |
| NVDA | 5.1 | 3 | 0.1 | 3 | 8 | -1.94% | +12.66% |
| AMZN | 2.9 | 3 | 0.1 | 2 | 5 | -2.54% | +8.47% |
| GOOGL | 3.6 | 6 | 0.3 | 4 | 5 | +0.68% | +5.91% |
| BAC | 2.8 | 13 | 0.2 | 4 | 12 | +8.39% | +4.35% |
| C | 2.0 (fissa) | 7 | 0.1 | 2 | 9 | -0.13% | +3.80% |
| CVX | 3.1 | 17 | 0.3 | 4 | 15 | +0.05% | +3.29% |
| JNJ | 2.2 | 15 | 0.2 | 6 | 12 | +6.86% | +4.06% |
| MRK | 3.8 | 12 | 0.2 | 6 | 16 | +10.07% | +3.74% |
| PEP | 2.0 (fissa) | 16 | 0.3 | 2 | 12 | +2.59% | +3.80% |
| PG | 2.5 | 9 | 0.1 | 1 | 14 | +2.66% | +3.47% |
| WMT | 4.6 | 7 | 0.1 | 2 | 12 | +15.63% | +5.95% |
| HD | 1.9 | 4 | 0.1 | 2 | 10 | +12.65% | +6.30% |
| MCD | 3.7 | 10 | 0.2 | 4 | 8 | +13.44% | +4.60% |
| DIS | 2.0 (fissa) | 10 | 0.2 | 5 | 20 | +0.06% | +4.69% |
| MMM | 2.0 (fissa) | 11 | 0.2 | 3 | 14 | +5.08% | +3.08% |
| IBM | 2.5 | 12 | 0.2 | 4 | 23 | +3.22% | +3.02% |
| ORCL | 3.3 | 9 | 0.2 | 5 | 9 | +6.61% | +6.65% |
| T | 2.0 (fissa) | 8 | 0.2 | 5 | 10 | +6.81% | +3.03% |
| VZ | 2.0 (fissa) | 7 | 0.2 | 2 | 8 | +9.93% | +2.48% |
| AMD | 2.3 | 5 | 0.1 | 3 | 14 | +28.61% | +8.07% |
| ADBE | 2.0 (fissa) | 7 | 0.2 | 3 | 16 | +12.66% | +6.20% |
| UNH | 2.0 (fissa) | 4 | 0.1 | 2 | 7 | +2.69% | +7.57% |
| NFLX | 2.0 (fissa) | 5 | 0.2 | 1 | 7 | +22.15% | +10.82% |
| TSLA | 1.8 | 4 | 0.2 | 1 | 4 | +17.00% | +11.95% |
| META | 3.6 | 1 | 0.1 | 1 | 3 | +20.83% | +6.58% |
| UCG.MI | 6.7 | 1 | 0.0 | 1 | 1 | +40.07% | +2.74% |
| ENEL.MI | 3.8 | 9 | 0.3 | 1 | 3 | +1.14% | +3.06% |
| STLAM.MI | 2.0 (fissa) | 7 | 0.3 | 1 | 6 | -7.13% | +4.58% |
| LDO.MI | 4.6 | 3 | 0.1 | 1 | 6 | +4.92% | +4.93% |
| SIE.DE | 4.0 | 4 | 0.1 | 5 | 11 | +2.90% | +3.20% |
| MC.PA | 2.0 (fissa) | 5 | 0.2 | 2 | 3 | +4.81% | +3.64% |
| ASML.AS | 2.5 | 6 | 0.2 | 1 | 4 | -6.40% | +6.55% |
| ENR.DE (fuori dallo studio) | 2.0 (fissa) | 1 | 0.2 | 2 | 0 | n/d | n/d |

</details>

