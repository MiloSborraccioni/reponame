# Risultati (tabelle generate da `research/study.py`)

Legenda. *Dopo 20 barre*: rendimento medio comprando all'apertura della barra successiva al segnale e tenendo 20 barre. *Barra qualsiasi in trend*: lo stesso rendimento per una barra qualunque dello stesso titolo quando e' in trend, nello stesso campione. *t*: quanto la differenza e' distinguibile dal caso (sopra 2 e' un buon segno; segnali dello stesso mese contano come un gruppo solo). *Con stop*: stop a 3 ATR sotto l'ingresso, uscita comunque dopo 20 barre. *R*: guadagno o perdita in multipli del rischio iniziale.

## 1. La regola sui diversi campioni

### Grado A

| Campione | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Progetto (2000-2019) | 13.238 | 2,7 | +3,14% | +0,86% | +2,28% (6,2) | 70% (contro 57%) | 19% (contro 30%) | +2,57% (contro +0,61%) | +0,37 (contro +0,10) |
| Validazione (2000-2019) | 7.353 | 2,7 | +3,01% | +0,81% | +2,20% (5,2) | 69% (contro 56%) | 21% (contro 30%) | +2,43% (contro +0,56%) | +0,34 (contro +0,09) |
| Test, titoli mai visti (2000-2019) | 6.634 | 2,8 | +3,02% | +0,84% | +2,18% (4,9) | 69% (contro 57%) | 19% (contro 30%) | +2,44% (contro +0,61%) | +0,35 (contro +0,10) |
| Anni mai visti, tutti i titoli (2020-2026) | 12.068 | 2,1 | +1,99% | +0,81% | +1,18% (0,9) | 63% (contro 55%) | 26% (contro 32%) | +2,08% (contro +0,71%) | +0,25 (contro +0,10) |
| Anni e titoli mai visti (2020-2026) | 2.859 | 2,1 | +2,30% | +0,72% | +1,58% (1,1) | 65% (contro 54%) | 26% (contro 33%) | +2,45% (contro +0,58%) | +0,28 (contro +0,07) |

### Grado B

| Campione | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Progetto (2000-2019) | 12.790 | 2,6 | +2,39% | +0,85% | +1,54% (4,2) | 64% (contro 56%) | 26% (contro 29%) | +1,69% (contro +0,60%) | +0,23 (contro +0,10) |
| Validazione (2000-2019) | 7.572 | 2,8 | +2,18% | +0,84% | +1,34% (3,4) | 62% (contro 56%) | 26% (contro 30%) | +1,70% (contro +0,58%) | +0,22 (contro +0,09) |
| Test, titoli mai visti (2000-2019) | 6.463 | 2,7 | +1,90% | +0,84% | +1,06% (2,5) | 62% (contro 57%) | 26% (contro 30%) | +1,38% (contro +0,61%) | +0,20 (contro +0,10) |
| Anni mai visti, tutti i titoli (2020-2026) | 12.691 | 2,2 | +1,35% | +0,70% | +0,65% (0,5) | 60% (contro 54%) | 29% (contro 32%) | +1,36% (contro +0,59%) | +0,16 (contro +0,08) |
| Anni e titoli mai visti (2020-2026) | 3.173 | 2,3 | +1,56% | +0,72% | +0,84% (0,8) | 60% (contro 54%) | 30% (contro 33%) | +1,31% (contro +0,55%) | +0,14 (contro +0,07) |

## 2. Che cosa distingue un segnale dal resto

### 2000-2019, tutti i titoli

| Situazione | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Grado A | 27.225 | 2,7 | +3,07% | +0,84% | +2,23% (5,8) | 69% (contro 57%) | 20% (contro 30%) | +2,50% (contro +0,60%) | +0,36 (contro +0,10) |
| Grado B | 26.825 | 2,7 | +2,21% | +0,85% | +1,37% (3,7) | 63% (contro 56%) | 26% (contro 30%) | +1,62% (contro +0,60%) | +0,22 (contro +0,10) |
| Zona, indice in calo, meno di due conferme | 16.212 | 1,6 | +1,53% | +0,82% | +0,71% (1,4) | 60% (contro 56%) | 29% (contro 29%) | +0,99% (contro +0,57%) | +0,13 (contro +0,09) |
| Zona, ma l'indice non e' in calo | 72.813 | 7,3 | +0,92% | +0,83% | +0,10% (0,4) | 56% (contro 56%) | 27% (contro 29%) | +0,73% (contro +0,59%) | +0,11 (contro +0,10) |
| Trend, fuori dalla zona | 1.247.569 | 125,4 | +0,77% | +0,87% | -0,09% (-0,5) | 56% (contro 57%) | 29% (contro 29%) | +0,54% (contro +0,62%) | +0,09 (contro +0,10) |
| Prezzo tirato (oltre 2 ATR sopra la EMA 20) | 170.639 | 17,2 | +0,60% | +0,94% | -0,34% (-1,6) | 56% (contro 57%) | 30% (contro 29%) | +0,38% (contro +0,70%) | +0,07 (contro +0,12) |

### 2020-2026, tutti i titoli

| Situazione | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Grado A | 12.068 | 2,1 | +1,99% | +0,81% | +1,18% (0,9) | 63% (contro 55%) | 26% (contro 32%) | +2,08% (contro +0,71%) | +0,25 (contro +0,10) |
| Grado B | 12.691 | 2,2 | +1,35% | +0,70% | +0,65% (0,5) | 60% (contro 54%) | 29% (contro 32%) | +1,36% (contro +0,59%) | +0,16 (contro +0,08) |
| Zona, indice in calo, meno di due conferme | 7.563 | 1,3 | +0,51% | +0,66% | -0,15% (-0,1) | 54% (contro 54%) | 35% (contro 32%) | +0,26% (contro +0,54%) | +0,02 (contro +0,07) |
| Zona, ma l'indice non e' in calo | 51.422 | 9,1 | +0,49% | +0,54% | -0,05% (-0,1) | 52% (contro 53%) | 29% (contro 32%) | +0,33% (contro +0,46%) | +0,05 (contro +0,06) |
| Trend, fuori dalla zona | 669.069 | 118,1 | +0,67% | +0,70% | -0,03% (-0,1) | 54% (contro 54%) | 32% (contro 32%) | +0,56% (contro +0,59%) | +0,07 (contro +0,08) |
| Prezzo tirato (oltre 2 ATR sopra la EMA 20) | 101.244 | 17,9 | +0,60% | +0,88% | -0,29% (-0,7) | 54% (contro 55%) | 32% (contro 32%) | +0,51% (contro +0,75%) | +0,08 (contro +0,10) |

## 3. Anno per anno (tutti i titoli)

| Anno | Segnali A | Dopo 20 barre | In guadagno | Tocca lo stop | Con stop | Barra qualsiasi in trend: dopo 20 barre | Segnali B | B: dopo 20 barre | B: in guadagno |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2000 | 197 | +5,95% | 59% | 21% | +5,49% | +1,17% | 568 | +4,06% | 60% |
| 2001 | 0 | n/d | n/d | n/d | n/d | -0,20% | 988 | +1,08% | 58% |
| 2002 | 0 | n/d | n/d | n/d | n/d | -1,38% | 983 | -3,05% | 34% |
| 2003 | 277 | +6,61% | 84% | 6% | +6,36% | +2,79% | 183 | +5,04% | 78% |
| 2004 | 947 | +4,09% | 78% | 12% | +3,83% | +0,94% | 769 | +4,18% | 76% |
| 2005 | 497 | -0,39% | 46% | 28% | -0,35% | +1,20% | 851 | +1,62% | 58% |
| 2006 | 399 | -0,73% | 41% | 49% | -2,48% | +0,83% | 523 | +0,83% | 56% |
| 2007 | 2.407 | +2,81% | 71% | 22% | +1,77% | +0,22% | 2.119 | +1,99% | 61% |
| 2008 | 7 | -2,25% | 29% | 57% | -6,22% | -3,72% | 489 | -2,38% | 36% |
| 2009 | 1.555 | +4,56% | 72% | 5% | +4,46% | +2,16% | 464 | +6,02% | 75% |
| 2010 | 3.148 | +3,15% | 68% | 22% | +2,60% | +1,11% | 2.854 | +2,62% | 63% |
| 2011 | 2.447 | +2,51% | 69% | 21% | +1,94% | -0,59% | 1.897 | +0,50% | 59% |
| 2012 | 1.974 | +0,52% | 56% | 32% | +0,03% | +1,36% | 1.682 | +2,62% | 67% |
| 2013 | 3.889 | +5,43% | 84% | 14% | +4,83% | +1,97% | 1.931 | +5,54% | 82% |
| 2014 | 2.553 | +3,66% | 74% | 23% | +2,61% | +0,67% | 2.347 | +4,02% | 74% |
| 2015 | 2.305 | +1,80% | 61% | 16% | +1,48% | +0,10% | 1.986 | +1,41% | 57% |
| 2016 | 510 | +3,41% | 65% | 24% | +3,37% | +1,29% | 1.123 | +1,99% | 60% |
| 2017 | 950 | +1,64% | 58% | 17% | +1,53% | +1,63% | 512 | +0,69% | 52% |
| 2018 | 1.706 | +1,82% | 62% | 24% | +1,16% | -0,78% | 3.162 | +0,72% | 54% |
| 2019 | 1.457 | +3,68% | 77% | 14% | +3,18% | +1,59% | 1.394 | +4,69% | 79% |
| 2020 | 1.587 | -4,49% | 51% | 43% | +0,80% | -0,79% | 1.782 | -6,88% | 38% |
| 2021 | 2.330 | +5,82% | 78% | 17% | +5,20% | +1,47% | 1.437 | +5,28% | 77% |
| 2022 | 407 | -2,93% | 29% | 46% | -3,24% | -1,21% | 2.162 | +0,55% | 52% |
| 2023 | 2.443 | +0,07% | 50% | 29% | -0,26% | +0,40% | 2.209 | +1,90% | 60% |
| 2024 | 2.557 | +4,17% | 74% | 18% | +3,23% | +1,21% | 1.708 | +4,29% | 75% |
| 2025 | 1.283 | +2,04% | 58% | 31% | +1,41% | +1,45% | 1.590 | +2,29% | 57% |
| 2026 | 1.461 | +3,74% | 68% | 25% | +2,54% | +0,54% | 1.803 | +3,28% | 65% |

## 4. Rischio (2000-2026, tutti i titoli)

| Barre | Stop a 2 ATR entro 20 barre | 3 ATR entro 20 | 4 ATR entro 20 | 3 ATR entro 60 | 4 ATR entro 60 | Calo oltre il 10% entro 60 barre | Calo massimo tipico entro 20 barre (mediana, in ATR) | Un caso su dieci scende oltre (ATR) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Grado A | 38% | 22% | 12% | 42% | 31% | 28% | -1,5 | -4,4 |
| Grado B | 43% | 27% | 17% | 47% | 36% | 36% | -1,7 | -5,2 |
| Barra qualsiasi in trend | 47% | 30% | 18% | 52% | 40% | 33% | -1,9 | -5,2 |
| Barra qualsiasi | 46% | 29% | 18% | 51% | 39% | 38% | -1,8 | -5,1 |

## 5. Uscite (2000-2026, tutti i titoli)

| Uscita | A: rendimento medio | A: in guadagno | A: R medio | A: barre in posizione | Barra qualsiasi in trend: rendimento medio | In guadagno | R medio |
|---|---:|---:|---:|---:|---:|---:|---:|
| Stop 2 ATR, uscita dopo 20 barre | +1,93% | 54% | +0,39 | 15 | +0,46% | 45% | +0,11 |
| Stop 3 ATR, uscita dopo 20 barre | +2,37% | 63% | +0,32 | 18 | +0,60% | 52% | +0,09 |
| Stop 3 ATR, uscita dopo 60 barre | +3,59% | 53% | +0,48 | 45 | +1,39% | 43% | +0,21 |
| Stop 4 ATR, uscita dopo 60 barre | +4,01% | 59% | +0,41 | 50 | +1,70% | 50% | +0,20 |
| Stop che sale, 3 ATR sotto la chiusura piu' alta | +2,45% | 50% | +0,33 | 32 | +0,79% | 41% | +0,13 |
| Stop che sale, 4 ATR sotto la chiusura piu' alta | +3,43% | 51% | +0,35 | 51 | +1,44% | 42% | +0,17 |

## 6. Frequenza ed episodi

- Barre con segnale A o B per titolo e per anno: 5,0 (A: 2,5, B: 2,5).
- Episodi (un episodio comincia dopo almeno 10 barre senza segnali) per titolo e per anno: 1,35; barre con segnale per episodio: 3,7.

| Barre | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2000-2019: Prima barra dell'episodio, grado A | 6.923 | 0,7 | +2,54% | +0,86% | +1,68% (5,0) | 66% (contro 57%) | 24% (contro 29%) | +1,94% (contro +0,60%) | +0,29 (contro +0,10) |
| 2000-2019: Prima barra dell'episodio, grado B | 7.022 | 0,7 | +1,63% | +0,83% | +0,80% (2,1) | 59% (contro 56%) | 29% (contro 29%) | +1,08% (contro +0,58%) | +0,16 (contro +0,09) |
| 2000-2019: Barre successive dell'episodio (A o B) | 40.105 | 4,0 | +2,84% | +0,84% | +2,00% (5,3) | 67% (contro 56%) | 22% (contro 30%) | +2,25% (contro +0,60%) | +0,31 (contro +0,10) |
| 2020-2026: Prima barra dell'episodio, grado A | 3.437 | 0,6 | +1,01% | +0,78% | +0,23% (0,1) | 61% (contro 55%) | 30% (contro 32%) | +1,66% (contro +0,68%) | +0,19 (contro +0,09) |
| 2020-2026: Prima barra dell'episodio, grado B | 3.755 | 0,7 | +1,22% | +0,65% | +0,57% (0,4) | 59% (contro 54%) | 30% (contro 32%) | +1,61% (contro +0,54%) | +0,17 (contro +0,07) |
| 2020-2026: Barre successive dell'episodio (A o B) | 17.567 | 3,1 | +1,89% | +0,77% | +1,12% (1,0) | 62% (contro 55%) | 27% (contro 32%) | +1,75% (contro +0,67%) | +0,21 (contro +0,09) |

## 7. USA ed Europa

| Campione | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A, USA, 2000-2019 | 15.097 | 2,4 | +3,25% | +0,90% | +2,35% (5,4) | 72% (contro 58%) | 19% (contro 29%) | +2,69% (contro +0,68%) | +0,41 (contro +0,12) |
| B, USA, 2000-2019 | 14.861 | 2,4 | +2,17% | +0,87% | +1,30% (2,9) | 63% (contro 57%) | 26% (contro 29%) | +1,52% (contro +0,66%) | +0,21 (contro +0,11) |
| A, Europa, 2000-2019 | 12.128 | 3,3 | +2,85% | +0,77% | +2,08% (4,0) | 66% (contro 55%) | 21% (contro 31%) | +2,27% (contro +0,49%) | +0,29 (contro +0,07) |
| B, Europa, 2000-2019 | 11.964 | 3,2 | +2,26% | +0,81% | +1,45% (3,1) | 62% (contro 55%) | 26% (contro 30%) | +1,73% (contro +0,52%) | +0,23 (contro +0,08) |
| A, USA, 2020-2026 | 6.534 | 2,0 | +1,47% | +0,72% | +0,74% (0,5) | 61% (contro 54%) | 27% (contro 32%) | +1,88% (contro +0,64%) | +0,23 (contro +0,08) |
| B, USA, 2020-2026 | 6.366 | 2,0 | +1,29% | +0,63% | +0,66% (0,5) | 59% (contro 54%) | 29% (contro 32%) | +1,31% (contro +0,54%) | +0,15 (contro +0,07) |
| A, Europa, 2020-2026 | 5.534 | 2,2 | +2,61% | +0,91% | +1,70% (1,6) | 65% (contro 56%) | 25% (contro 31%) | +2,33% (contro +0,79%) | +0,28 (contro +0,11) |
| B, Europa, 2020-2026 | 6.325 | 2,6 | +1,41% | +0,76% | +0,65% (0,5) | 61% (contro 55%) | 30% (contro 32%) | +1,41% (contro +0,64%) | +0,17 (contro +0,09) |

## 8. Le famiglie di ingresso confrontate all'inizio

Qui il riferimento e' una barra qualsiasi del titolo (non solo in trend).

| Famiglia (campione di progetto) | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Titolo in trend (sopra la media 200 che sale): tutte le barre | 675.074 | 139,8 | +0,88% | +0,97% | -0,09% (-0,5) | 57% (contro 57%) | 29% (contro 28%) | +0,62% (contro +0,74%) | +0,10 (contro +0,11) |
| Ritracciamento in trend: chiusura oltre 1 ATR sotto la EMA 20 | 69.332 | 14,4 | +1,73% | +0,94% | +0,79% (3,2) | 61% (contro 57%) | 25% (contro 28%) | +1,31% (contro +0,72%) | +0,19 (contro +0,10) |
| Stesso ritracciamento, ma sotto una media 200 che scende | 99.354 | 20,6 | +1,02% | +0,59% | +0,43% (0,6) | 55% (contro 54%) | 29% (contro 30%) | +0,67% (contro +0,45%) | +0,06 (contro +0,06) |
| Nuovo massimo a 252 barre | 72.034 | 14,9 | +0,49% | +1,04% | -0,55% (-2,9) | 55% (contro 58%) | 31% (contro 28%) | +0,23% (contro +0,80%) | +0,05 (contro +0,12) |
| Nuovo massimo a 55 barre con volume oltre 1,5 volte la media | 20.123 | 4,2 | +0,58% | +0,93% | -0,35% (-1,4) | 55% (contro 56%) | 29% (contro 28%) | +0,38% (contro +0,72%) | +0,06 (contro +0,10) |
| Prezzo tirato in trend (oltre 2 ATR sopra la EMA 20) | 82.377 | 17,1 | +0,52% | +1,03% | -0,51% (-2,4) | 55% (contro 57%) | 30% (contro 28%) | +0,30% (contro +0,81%) | +0,05 (contro +0,12) |
| Ritracciamento + presa di liquidita' con recupero (minimo precedente violato e chiusura sopra) | 4.686 | 1,0 | +1,78% | +0,94% | +0,84% (3,0) | 61% (contro 57%) | 25% (contro 28%) | +1,40% (contro +0,72%) | +0,19 (contro +0,10) |
| Ritracciamento + chiusura sopra il massimo del giorno prima (conferma) | 3.715 | 0,8 | +1,47% | +0,96% | +0,51% (1,7) | 60% (contro 57%) | 24% (contro 28%) | +1,11% (contro +0,75%) | +0,15 (contro +0,11) |
| Ritracciamento + volume oltre 2 volte la media | 5.621 | 1,2 | +1,57% | +0,97% | +0,61% (2,0) | 60% (contro 57%) | 24% (contro 28%) | +1,06% (contro +0,74%) | +0,14 (contro +0,11) |
| Ritracciamento + indice in calo di almeno il 3% | 33.910 | 7,0 | +2,47% | +0,91% | +1,55% (4,6) | 65% (contro 57%) | 24% (contro 28%) | +1,86% (contro +0,70%) | +0,26 (contro +0,10) |
| Ritracciamento senza calo dell'indice | 35.422 | 7,3 | +1,02% | +0,96% | +0,06% (0,3) | 57% (contro 57%) | 26% (contro 28%) | +0,79% (contro +0,74%) | +0,12 (contro +0,11) |

## 9. Sensibilita' alle soglie (grado A, campione di progetto)

| Soglia | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Zona (ATR sotto la EMA 20): 0,5 | 21.235 | 4,4 | +3,03% | +0,87% | +2,16% (6,0) | 69% (contro 57%) | 20% (contro 29%) | +2,45% (contro +0,61%) | +0,35 (contro +0,10) |
| Zona (ATR sotto la EMA 20): 0,75 | 17.085 | 3,5 | +3,09% | +0,87% | +2,22% (6,1) | 69% (contro 57%) | 20% (contro 29%) | +2,51% (contro +0,61%) | +0,36 (contro +0,10) |
| Zona (ATR sotto la EMA 20): 1 (scelta) | 13.238 | 2,7 | +3,14% | +0,86% | +2,28% (6,2) | 70% (contro 57%) | 19% (contro 30%) | +2,57% (contro +0,61%) | +0,37 (contro +0,10) |
| Zona (ATR sotto la EMA 20): 1,25 | 9.715 | 2,0 | +3,15% | +0,85% | +2,30% (6,0) | 70% (contro 57%) | 19% (contro 30%) | +2,60% (contro +0,61%) | +0,37 (contro +0,10) |
| Zona (ATR sotto la EMA 20): 1,5 | 6.748 | 1,4 | +3,18% | +0,84% | +2,33% (5,7) | 70% (contro 56%) | 20% (contro 30%) | +2,59% (contro +0,60%) | +0,37 (contro +0,10) |
| Calo dell'indice: 0,02 | 18.054 | 3,7 | +2,68% | +0,87% | +1,82% (5,4) | 67% (contro 57%) | 21% (contro 29%) | +2,18% (contro +0,61%) | +0,32 (contro +0,10) |
| Calo dell'indice: 0,025 | 15.640 | 3,2 | +2,85% | +0,86% | +1,99% (5,5) | 68% (contro 57%) | 20% (contro 30%) | +2,34% (contro +0,61%) | +0,34 (contro +0,10) |
| Calo dell'indice: 0,03 (scelta) | 13.238 | 2,7 | +3,14% | +0,86% | +2,28% (6,2) | 70% (contro 57%) | 19% (contro 30%) | +2,57% (contro +0,61%) | +0,37 (contro +0,10) |
| Calo dell'indice: 0,035 | 10.930 | 2,3 | +3,29% | +0,85% | +2,44% (6,2) | 71% (contro 57%) | 19% (contro 30%) | +2,72% (contro +0,60%) | +0,38 (contro +0,10) |
| Calo dell'indice: 0,04 | 8.884 | 1,8 | +3,55% | +0,85% | +2,70% (6,2) | 72% (contro 56%) | 18% (contro 30%) | +2,96% (contro +0,60%) | +0,41 (contro +0,10) |
| Calo dell'indice: 0,05 | 5.610 | 1,2 | +3,83% | +0,84% | +2,99% (5,5) | 73% (contro 56%) | 16% (contro 30%) | +3,25% (contro +0,59%) | +0,43 (contro +0,09) |
| Ribasso ordinato: -1,25 | 14.668 | 3,0 | +3,11% | +0,87% | +2,24% (6,0) | 69% (contro 57%) | 20% (contro 30%) | +2,54% (contro +0,62%) | +0,36 (contro +0,10) |
| Ribasso ordinato: -1 | 14.287 | 3,0 | +3,14% | +0,87% | +2,27% (6,1) | 70% (contro 57%) | 20% (contro 30%) | +2,57% (contro +0,61%) | +0,36 (contro +0,10) |
| Ribasso ordinato: -0,75 (scelta) | 13.238 | 2,7 | +3,14% | +0,86% | +2,28% (6,2) | 70% (contro 57%) | 19% (contro 30%) | +2,57% (contro +0,61%) | +0,37 (contro +0,10) |
| Ribasso ordinato: -0,5 | 10.990 | 2,3 | +3,11% | +0,85% | +2,26% (6,0) | 71% (contro 57%) | 20% (contro 29%) | +2,54% (contro +0,60%) | +0,37 (contro +0,10) |
| Ribasso ordinato: -0,25 | 7.295 | 1,5 | +3,06% | +0,84% | +2,22% (5,9) | 72% (contro 57%) | 20% (contro 29%) | +2,53% (contro +0,59%) | +0,39 (contro +0,10) |
| Trend forte (ATR): 2,5 | 16.386 | 3,4 | +3,02% | +0,84% | +2,18% (5,8) | 69% (contro 56%) | 20% (contro 30%) | +2,46% (contro +0,59%) | +0,35 (contro +0,10) |
| Trend forte (ATR): 3 | 14.965 | 3,1 | +3,05% | +0,85% | +2,20% (6,0) | 69% (contro 57%) | 20% (contro 30%) | +2,49% (contro +0,60%) | +0,36 (contro +0,10) |
| Trend forte (ATR): 3,5 (scelta) | 13.238 | 2,7 | +3,14% | +0,86% | +2,28% (6,2) | 70% (contro 57%) | 19% (contro 30%) | +2,57% (contro +0,61%) | +0,37 (contro +0,10) |
| Trend forte (ATR): 4 | 11.153 | 2,3 | +3,15% | +0,87% | +2,29% (6,3) | 70% (contro 57%) | 19% (contro 30%) | +2,58% (contro +0,62%) | +0,37 (contro +0,10) |
| Trend forte (ATR): 4,5 | 8.924 | 1,8 | +3,21% | +0,87% | +2,34% (6,6) | 70% (contro 57%) | 19% (contro 30%) | +2,64% (contro +0,62%) | +0,39 (contro +0,10) |

## 10. Prezzi non rettificati per i dividendi

### Grado A

| Campione | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Progetto (2000-2019) | 12.195 | 2,5 | +2,95% | +0,71% | +2,24% (6,2) | 69% (contro 55%) | 20% (contro 30%) | +2,40% (contro +0,47%) | +0,34 (contro +0,07) |
| Validazione (2000-2019) | 6.915 | 2,6 | +2,90% | +0,66% | +2,24% (5,2) | 67% (contro 55%) | 21% (contro 31%) | +2,34% (contro +0,43%) | +0,32 (contro +0,07) |
| Test, titoli mai visti (2000-2019) | 6.254 | 2,6 | +2,88% | +0,72% | +2,16% (4,9) | 68% (contro 56%) | 19% (contro 30%) | +2,30% (contro +0,50%) | +0,33 (contro +0,08) |
| Anni mai visti, tutti i titoli (2020-2026) | 11.289 | 2,0 | +1,86% | +0,64% | +1,22% (1,0) | 62% (contro 54%) | 27% (contro 33%) | +1,93% (contro +0,56%) | +0,23 (contro +0,07) |
| Anni e titoli mai visti (2020-2026) | 2.711 | 2,0 | +2,17% | +0,58% | +1,59% (1,1) | 64% (contro 53%) | 26% (contro 33%) | +2,24% (contro +0,46%) | +0,25 (contro +0,06) |

### Grado B

| Campione | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Progetto (2000-2019) | 12.115 | 2,5 | +2,22% | +0,69% | +1,53% (4,1) | 63% (contro 55%) | 26% (contro 30%) | +1,56% (contro +0,46%) | +0,21 (contro +0,07) |
| Validazione (2000-2019) | 7.173 | 2,7 | +2,10% | +0,69% | +1,41% (3,7) | 62% (contro 55%) | 26% (contro 31%) | +1,60% (contro +0,45%) | +0,20 (contro +0,07) |
| Test, titoli mai visti (2000-2019) | 6.018 | 2,5 | +1,74% | +0,71% | +1,04% (2,4) | 61% (contro 55%) | 26% (contro 30%) | +1,23% (contro +0,49%) | +0,18 (contro +0,08) |
| Anni mai visti, tutti i titoli (2020-2026) | 11.951 | 2,1 | +1,27% | +0,52% | +0,74% (0,6) | 59% (contro 53%) | 29% (contro 33%) | +1,30% (contro +0,44%) | +0,15 (contro +0,05) |
| Anni e titoli mai visti (2020-2026) | 3.029 | 2,2 | +1,46% | +0,54% | +0,92% (0,9) | 59% (contro 53%) | 29% (contro 33%) | +1,26% (contro +0,41%) | +0,14 (contro +0,04) |

## 11. Lo storico dei segnali su un titolo non dice come andranno i successivi

Segnali con almeno 10 segnali precedenti gia' conclusi sullo stesso titolo, divisi in tre gruppi uguali secondo l'esito medio di quei segnali precedenti. In ogni cella: rendimento medio dopo 20 barre e quota in guadagno.

| Segnali | Periodo | Con almeno 10 segnali precedenti | Terzo con lo storico peggiore | Terzo di mezzo | Terzo con lo storico migliore | Migliore meno peggiore (t) |
|---|---|---:|---:|---:|---:|---:|
| Grado A | 2000-2019 | 19.069 | +2,85% (68% in guadagno) | +2,91% (70% in guadagno) | +2,71% (67% in guadagno) | -0,14% (-0,6) |
| Grado A | 2020-2026 | 10.173 | +2,29% (65% in guadagno) | +1,51% (62% in guadagno) | +1,96% (63% in guadagno) | -0,34% (-0,8) |
| Grado A o B | 2000-2019 | 45.417 | +2,60% (66% in guadagno) | +2,57% (68% in guadagno) | +2,49% (64% in guadagno) | -0,10% (-0,4) |
| Grado A o B | 2020-2026 | 22.577 | +2,17% (63% in guadagno) | +1,25% (61% in guadagno) | +1,35% (60% in guadagno) | -0,82% (-1,3) |

