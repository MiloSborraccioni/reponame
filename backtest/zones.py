"""Logica dell'indicatore `pine/liquidity_zones_indicator.pine`, barra per barra.

Una banda fra l'EMA di trend e l'EMA + `band_atr` ATR divide il grafico in tre zone:

* sopra la banda: trend rialzista. Se la barra scende a prendere uno swing low
  ancora attivo e chiude comunque sopra la banda, e' un segnale BUY;
* dentro la banda: zona neutra, vale l'ultimo regime e non nascono segnali;
* sotto la banda (sotto l'EMA): trend ribassista. La prima chiusura sotto la
  banda dopo un regime rialzista e' il segnale SELL.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

import engine


@dataclass(frozen=True)
class ZoneParams:
    swing_len: int = 5      # barre a sinistra e a destra per confermare uno swing
    max_pools: int = 40     # livelli di liquidita' attivi per lato
    trend_len: int = 200    # EMA di trend (bordo inferiore della banda)
    band_atr: float = 2.0   # bordo superiore della banda = EMA + band_atr * ATR
    atr_len: int = 14


def compute_zones(df: pd.DataFrame, p: ZoneParams = ZoneParams()) -> pd.DataFrame:
    sig = engine.compute_signals(
        df, engine.Params(swing_len=p.swing_len, max_pools=p.max_pools, trend_len=p.trend_len, atr_len=p.atr_len, use_trend=False)
    )
    c = df["close"].to_numpy(float)
    band_lo = sig["trend"].to_numpy()
    band_hi = band_lo + p.band_atr * sig["atr"].to_numpy()
    ready = ~np.isnan(band_hi)

    # posizione della chiusura rispetto alla banda: 1 sopra, 0 dentro, -1 sotto
    zone = np.where(ready & (c > band_hi), 1, np.where(ready & (c < band_lo), -1, 0))
    # il regime cambia solo quando la chiusura esce dalla banda
    regime = np.zeros(len(df), int)
    for i in range(len(df)):
        regime[i] = zone[i] if zone[i] != 0 else (regime[i - 1] if i else 0)
    prev = np.r_[0, regime[:-1]]

    ssl_top = sig["ssl_top"].to_numpy()
    return pd.DataFrame(
        {
            "band_lo": band_lo,
            "band_hi": band_hi,
            "atr": sig["atr"].to_numpy(),
            "zone": zone,
            "regime": regime,
            "take_low": sig["take_low"].to_numpy(),
            "take_high": sig["take_high"].to_numpy(),
            "buy": sig["take_low"].to_numpy() & (zone == 1),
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
