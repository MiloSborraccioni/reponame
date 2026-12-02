"""Logica dell'indicatore `pine/liquidity_zones_indicator.pine`, barra per barra.

Una banda fra l'EMA di trend e l'EMA + k ATR divide il grafico in tre zone:

* sopra la banda: trend rialzista. Se la barra scende a prendere uno swing low
  ancora attivo e chiude comunque sopra la banda, e' un candidato BUY;
* dentro la banda: zona neutra, vale l'ultimo regime e non nascono segnali;
* sotto la banda (sotto l'EMA): trend ribassista. La prima chiusura sotto la
  banda dopo un regime rialzista e' il segnale SELL.

Con `adaptive=True` le soglie non sono fisse: vengono tarate sulla storia del
singolo titolo, usando solo le barre precedenti a quella corrente. Con
`window_years` maggiore di zero contano solo le barre degli ultimi anni, cosi'
le soglie seguono il modo in cui il titolo si muove adesso.

* Ampiezza della banda (k): un quantile della distanza dall'EMA, in ATR, che il
  titolo ha tenuto nelle barre chiuse sopra l'EMA.
* Volatilita' alta: l'ATR in percentuale del prezzo sta sopra la mediana storica
  del titolo.
* Ribasso profondo: la discesa dal massimo recente, in ATR, e' fra le piu'
  profonde che il titolo ha fatto in uptrend.

Un candidato diventa BUY se e' in volatilita' alta o su un ribasso profondo
(qualita' 1 o 2). Con qualita' 0 e' un segnale debole, che nei test non ha
mostrato alcun vantaggio.
"""

from __future__ import annotations

from bisect import bisect_left
from collections import deque
from dataclasses import dataclass

import numpy as np
import pandas as pd

import engine

YEAR_MS = 365.25 * 86_400_000


@dataclass(frozen=True)
class ZoneParams:
    swing_len: int = 5           # barre a sinistra e a destra per confermare uno swing
    max_pools: int = 40          # livelli di liquidita' attivi per lato
    trend_len: int = 200         # EMA di trend (bordo inferiore della banda)
    atr_len: int = 14
    adaptive: bool = True        # tara banda e filtri sulla storia del titolo
    window_years: float = 5.0    # anni di storia usati per la taratura; 0 = tutta la storia
    band_atr: float = 2.0        # ampiezza della banda (in ATR) quando non e' tarata
    band_quantile: float = 0.33  # ampiezza tarata: questo quantile della distanza storica dall'EMA
    dip_len: int = 20            # il ribasso si misura dal massimo delle ultime dip_len barre
    dip_rank: float = 0.85       # ribasso profondo: oltre questo percentile dei ribassi storici del titolo
    dip_atr: float = 3.0         # ribasso profondo quando la storia non basta: almeno dip_atr ATR
    vol_rank: float = 0.5        # volatilita' alta: oltre questo percentile della storia del titolo
    min_samples: int = 200       # osservazioni richieste prima di usare la taratura


class History:
    """Valori gia' osservati, tenuti ordinati per leggere percentili e quantili.

    Con `max_age` maggiore di zero le osservazioni piu' vecchie di `max_age`
    (nella stessa unita' di `when`) vengono dimenticate.
    """

    def __init__(self, max_age: float = 0.0) -> None:
        self.values: list[float] = []
        self.max_age = max_age
        self.arrivals: deque[tuple[float, float]] = deque()   # (quando, valore), dalla piu' vecchia

    def __len__(self) -> int:
        return len(self.values)

    def add(self, x: float, when: float = 0.0) -> None:
        self.values.insert(bisect_left(self.values, x), x)
        if self.max_age > 0:
            self.arrivals.append((when, x))

    def forget_old(self, now: float) -> None:
        while self.arrivals and self.arrivals[0][0] <= now - self.max_age:
            _, x = self.arrivals.popleft()
            del self.values[bisect_left(self.values, x)]

    def rank(self, x: float) -> float:
        """Quota dei valori osservati che sono piu' piccoli di x."""
        return bisect_left(self.values, x) / len(self.values)

    def quantile(self, q: float) -> float:
        """Quantile con interpolazione lineare fra i due valori piu' vicini."""
        pos = q * (len(self.values) - 1)
        lo = int(pos)
        hi = min(lo + 1, len(self.values) - 1)
        return self.values[lo] + (pos - lo) * (self.values[hi] - self.values[lo])


def compute_zones(df: pd.DataFrame, p: ZoneParams = ZoneParams()) -> pd.DataFrame:
    sig = engine.compute_signals(
        df, engine.Params(swing_len=p.swing_len, max_pools=p.max_pools, trend_len=p.trend_len, atr_len=p.atr_len, use_trend=False)
    )
    h = df["high"].to_numpy(float)
    c = df["close"].to_numpy(float)
    size = len(df)
    band_lo = sig["trend"].to_numpy()
    atr = sig["atr"].to_numpy()
    ready = ~np.isnan(band_lo) & ~np.isnan(atr)
    uptrend = ready & (c > band_lo)

    with np.errstate(invalid="ignore", divide="ignore"):
        ext = (c - band_lo) / atr                                               # distanza dall'EMA, in ATR
        vol = atr / c                                                           # ATR in percentuale del prezzo
        dip = (pd.Series(h).rolling(p.dip_len).max().to_numpy() - c) / atr      # discesa dal massimo recente, in ATR

    band_k = np.full(size, np.nan)
    calibrated = np.zeros(size, bool)
    vol_rank = np.full(size, np.nan)
    dip_rank = np.full(size, np.nan)
    when = df.index.astype("datetime64[ms]").astype("int64").to_numpy()   # millisecondi, come `time` in Pine
    max_age = p.window_years * YEAR_MS
    ext_hist, vol_hist, dip_hist = History(max_age), History(max_age), History(max_age)
    for i in range(size):
        if not ready[i]:
            continue
        for history in (ext_hist, vol_hist, dip_hist):
            history.forget_old(when[i])
        # prima si leggono le soglie dalla storia, poi si aggiunge la barra corrente
        calibrated[i] = p.adaptive and len(ext_hist) >= p.min_samples
        band_k[i] = ext_hist.quantile(p.band_quantile) if calibrated[i] else p.band_atr
        if p.adaptive and len(vol_hist) >= p.min_samples:
            vol_rank[i] = vol_hist.rank(vol[i])
        vol_hist.add(vol[i], when[i])
        if uptrend[i]:
            ext_hist.add(ext[i], when[i])
            if not np.isnan(dip[i]):
                if p.adaptive and len(dip_hist) >= p.min_samples:
                    dip_rank[i] = dip_hist.rank(dip[i])
                dip_hist.add(dip[i], when[i])

    band_hi = band_lo + band_k * atr

    # posizione della chiusura rispetto alla banda: 1 sopra, 0 dentro, -1 sotto
    zone = np.where(ready & (c > band_hi), 1, np.where(ready & (c < band_lo), -1, 0))
    # il regime cambia solo quando la chiusura esce dalla banda
    regime = np.zeros(size, int)
    for i in range(size):
        regime[i] = zone[i] if zone[i] != 0 else (regime[i - 1] if i else 0)
    prev = np.r_[0, regime[:-1]]

    with np.errstate(invalid="ignore"):
        high_vol = vol_rank >= p.vol_rank                                       # falso finche' la storia non basta
        deep_dip = np.where(np.isnan(dip_rank), dip >= p.dip_atr, dip_rank >= p.dip_rank)
    quality = high_vol.astype(int) + deep_dip.astype(int)

    candidate = sig["take_low"].to_numpy() & (zone == 1)
    buy = candidate & (quality >= 1) if p.adaptive else candidate
    ssl_top = sig["ssl_top"].to_numpy()
    return pd.DataFrame(
        {
            "band_lo": band_lo,
            "band_hi": band_hi,
            "band_k": band_k,
            "calibrated": calibrated,
            "atr": atr,
            "zone": zone,
            "regime": regime,
            "take_low": sig["take_low"].to_numpy(),
            "take_high": sig["take_high"].to_numpy(),
            "vol_rank": vol_rank,
            "dip": dip,
            "dip_rank": dip_rank,
            "quality": np.where(ready, quality, 0),
            "candidate": candidate,
            "buy": buy,
            "weak_buy": candidate & ~buy,
            "sell": (regime == -1) & (prev == 1),
            "trend_up": (regime == 1) & (prev != 1),
            "n_ssl": sig["n_ssl"].to_numpy(),
            "n_bsl": sig["n_bsl"].to_numpy(),
            # swing low attivo piu' vicino, solo se sta sopra la banda: e' li' che puo' nascere il prossimo BUY
            "buy_level": np.where(ready & (ssl_top > band_hi), ssl_top, np.nan),
            "bsl_level": sig["bsl_bottom"].to_numpy(),
        },
        index=df.index,
    )


def track_record(df: pd.DataFrame, z: pd.DataFrame, hold: int = 20) -> pd.DataFrame:
    """Storico dei BUY del titolo, come lo mostra il pannello dell'indicatore.

    Ogni segnale vale il rendimento ottenuto comprando all'apertura della barra
    successiva e tenendo `hold` barre. A ogni barra entrano nel conto solo i
    segnali il cui esito e' gia' noto. `all_avg` e' lo stesso rendimento
    calcolato su tutte le barre con banda definita.
    """
    o = df["open"].to_numpy(float)
    c = df["close"].to_numpy(float)
    size = len(df)
    known = ~np.isnan(z["band_lo"].to_numpy()) & ~np.isnan(z["atr"].to_numpy())
    buy = z["buy"].to_numpy()

    counted = np.zeros(size, bool)       # barre in cui si chiude l'esito di una barra con banda definita
    is_buy = np.zeros(size, bool)
    outcome = np.zeros(size)
    for i in range(hold + 1, size):
        signal = i - hold - 1
        if known[signal]:
            counted[i] = True
            is_buy[i] = buy[signal]
            outcome[i] = c[i] / o[signal + 1] - 1

    buy_count = np.cumsum(is_buy)
    all_count = np.cumsum(counted)
    with np.errstate(invalid="ignore", divide="ignore"):
        buy_avg = np.where(buy_count > 0, np.cumsum(np.where(is_buy, outcome, 0.0)) / buy_count, np.nan)
        all_avg = np.where(all_count > 0, np.cumsum(outcome) / all_count, np.nan)
    return pd.DataFrame(
        {
            "buy_count": buy_count,
            "buy_wins": np.cumsum(is_buy & (outcome > 0)),
            "buy_avg": buy_avg,
            "all_avg": all_avg,
        },
        index=df.index,
    )
