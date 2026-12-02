"""Grandezze calcolate barra per barra su un titolo, e cosa fa il prezzo dopo.

Tutte le grandezze di una barra usano solo quella barra e le precedenti. Gli
esiti (`fwd*`, `mae*`, `mfe*`) guardano avanti: servono solo per misurare.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from numba import njit

HORIZONS = (1, 3, 5, 10, 20, 40, 60, 120)
EXCURSIONS = (5, 10, 20, 60)
RANK_WINDOW = 1260  # circa 5 anni di borsa
# Schemi di uscita usati per misurare un ingresso: (nome, stop in ATR, barre massime, stop che sale)
TRADES = (
    ("fix2_20", 2.0, 20, False),
    ("fix3_20", 3.0, 20, False),
    ("fix2_60", 2.0, 60, False),
    ("fix3_60", 3.0, 60, False),
    ("fix4_60", 4.0, 60, False),
    ("trail3", 3.0, 250, True),
    ("trail4", 4.0, 250, True),
)


def rma(series: pd.Series, length: int) -> pd.Series:
    return series.ewm(alpha=1.0 / length, adjust=False, min_periods=length).mean()


def rsi(close: pd.Series, length: int) -> pd.Series:
    change = close.diff()
    up = rma(change.clip(lower=0.0), length)
    down = rma((-change).clip(lower=0.0), length)
    return 100.0 - 100.0 / (1.0 + up / down.replace(0.0, np.nan)).fillna(np.inf)


def rolling_rank(series: pd.Series, window: int = RANK_WINDOW, min_periods: int = 250) -> pd.Series:
    """Quota dei valori della finestra non superiori a quello di oggi (0-1)."""
    return series.rolling(window, min_periods=min_periods).rank(pct=True)


@njit(cache=True)
def _swings(high, low, close, length, max_levels):
    size = len(high)
    took_low = np.zeros(size, np.bool_)
    reclaimed = np.zeros(size, np.bool_)
    took_high = np.zeros(size, np.bool_)
    lows = np.empty(max_levels)
    highs = np.empty(max_levels)
    n_lows = 0
    n_highs = 0
    for i in range(size):
        top = -np.inf
        kept = 0
        for k in range(n_lows):
            if low[i] < lows[k]:
                took_low[i] = True
                if lows[k] > top:
                    top = lows[k]
            else:
                lows[kept] = lows[k]
                kept += 1
        n_lows = kept
        if took_low[i] and close[i] > top:
            reclaimed[i] = True
        kept = 0
        for k in range(n_highs):
            if high[i] > highs[k]:
                took_high[i] = True
            else:
                highs[kept] = highs[k]
                kept += 1
        n_highs = kept
        j = i - length
        if j - length >= 0:
            is_low = True
            is_high = True
            for k in range(j - length, i + 1):
                if k == j:
                    continue
                if low[k] <= low[j]:
                    is_low = False
                if high[k] >= high[j]:
                    is_high = False
            if is_low:
                if n_lows == max_levels:
                    for k in range(1, max_levels):
                        lows[k - 1] = lows[k]
                    n_lows -= 1
                lows[n_lows] = low[j]
                n_lows += 1
            if is_high:
                if n_highs == max_levels:
                    for k in range(1, max_levels):
                        highs[k - 1] = highs[k]
                    n_highs -= 1
                highs[n_highs] = high[j]
                n_highs += 1
    return took_low, reclaimed, took_high


@njit(cache=True)
def _bars_since_max(values, window):
    size = len(values)
    out = np.full(size, np.nan)
    for i in range(window - 1, size):
        best = i - window + 1
        for k in range(i - window + 2, i + 1):
            if values[k] >= values[best]:
                best = k
        out[i] = i - best
    return out


@njit(cache=True)
def _trades(open_, high, low, close, atr, stop_atr, max_bars, trail):
    """Esito di un acquisto all'apertura successiva a ogni barra, con stop.

    Stop iniziale `stop_atr` ATR sotto l'ingresso. Con `trail` lo stop sale: resta
    `stop_atr` ATR sotto la chiusura piu' alta raggiunta. Se il prezzo apre sotto
    lo stop si esce all'apertura. Senza stop colpito si esce in chiusura dopo
    `max_bars` barre. Restituisce il rendimento, il risultato in multipli del
    rischio iniziale e le barre in posizione.
    """
    size = len(close)
    ret = np.full(size, np.nan)
    r_multiple = np.full(size, np.nan)
    held = np.full(size, np.nan)
    for i in range(size - 1):
        risk = stop_atr * atr[i]
        if not (risk > 0.0) or i + max_bars >= size:
            continue
        entry = open_[i + 1]
        stop = entry - risk
        if stop <= 0.0:
            continue
        exit_price = np.nan
        best = entry
        last = i + max_bars
        for j in range(i + 1, last + 1):
            if open_[j] <= stop and j > i + 1:
                exit_price = open_[j]
            elif low[j] <= stop:
                exit_price = stop
            if not np.isnan(exit_price):
                held[i] = j - i
                break
            if trail and close[j] > best:
                best = close[j]
                if best - risk > stop:
                    stop = best - risk
        if np.isnan(exit_price):
            exit_price = close[last]
            held[i] = max_bars
        ret[i] = exit_price / entry - 1.0
        r_multiple[i] = (exit_price - entry) / risk
    return ret, r_multiple, held


def _future_min(series: pd.Series, bars: int) -> pd.Series:
    """Minimo delle `bars` barre successive (esclusa quella corrente)."""
    return series[::-1].rolling(bars).min()[::-1].shift(-1)


def _future_max(series: pd.Series, bars: int) -> pd.Series:
    return series[::-1].rolling(bars).max()[::-1].shift(-1)


def benchmark_features(bench: pd.DataFrame) -> pd.DataFrame:
    """Stato del mercato, calcolato sul calendario dell'indice."""
    close = bench["close"]
    returns = np.log(close).diff()
    vol20 = returns.rolling(20).std()
    vol60 = returns.rolling(60).std()
    out = pd.DataFrame(index=bench.index)
    out["m_close"] = close
    out["m_p200"] = close / close.rolling(200).mean() - 1.0
    out["m_p50"] = close / close.rolling(50).mean() - 1.0
    out["m_ret5"] = close / close.shift(5) - 1.0
    out["m_ret20"] = close / close.shift(20) - 1.0
    out["m_ret63"] = close / close.shift(63) - 1.0
    out["m_ret126"] = close / close.shift(126) - 1.0
    out["m_ret252"] = close / close.shift(252) - 1.0
    out["m_dipp20"] = close / close.rolling(20).max() - 1.0
    out["m_z5"] = np.log(close / close.shift(5)) / (vol60.shift(5) * np.sqrt(5.0))
    out["m_z10"] = np.log(close / close.shift(10)) / (vol60.shift(10) * np.sqrt(10.0))
    out["m_rsi2"] = rsi(close, 2)
    out["m_vol20"] = vol20
    out["m_vol_rank"] = rolling_rank(vol20)
    out["m_logret"] = returns
    return out


def compute(df: pd.DataFrame, market: pd.DataFrame | None = None, outcomes: bool = True) -> pd.DataFrame:
    o, h, l, c, v = (df[k] for k in ("open", "high", "low", "close", "volume"))
    c1 = c.shift(1)
    f = pd.DataFrame(index=df.index)

    # ── volatilita' ──
    true_range = pd.concat([h - l, (h - c1).abs(), (l - c1).abs()], axis=1).max(axis=1)
    atr = rma(true_range, 14)
    atr1 = atr.shift(1)
    returns = np.log(c).diff()
    vol60 = returns.rolling(60).std()
    f["atrp"] = atr / c
    f["vol20"] = returns.rolling(20).std()
    f["vol60"] = vol60
    f["atrp_rank"] = rolling_rank(f["atrp"])
    f["atrp_rel"] = f["atrp"] / f["atrp"].rolling(250).median()

    # ── trend ──
    sma20 = c.rolling(20).mean()
    sma50 = c.rolling(50).mean()
    sma150 = c.rolling(150).mean()
    sma200 = c.rolling(200).mean()
    ema20 = c.ewm(span=20, adjust=False, min_periods=20).mean()
    ema50 = c.ewm(span=50, adjust=False, min_periods=50).mean()
    f["p200"] = c / sma200 - 1.0
    f["d200"] = (c - sma200) / atr
    f["p50"] = c / sma50 - 1.0
    f["d50"] = (c - sma50) / atr
    f["d20"] = (c - ema20) / atr
    f["de50"] = (c - ema50) / atr
    f["slope200"] = sma200 / sma200.shift(20) - 1.0
    f["slope50"] = sma50 / sma50.shift(10) - 1.0
    f["s50_200"] = sma50 / sma200 - 1.0
    f["s150_200"] = sma150 / sma200 - 1.0
    f["mom12_1"] = c.shift(21) / c.shift(252) - 1.0
    f["mom12"] = c / c.shift(252) - 1.0
    f["mom6"] = c / c.shift(126) - 1.0
    f["mom3"] = c / c.shift(63) - 1.0
    f["mom1"] = c / c.shift(21) - 1.0
    hh252 = h.rolling(252).max()
    ll252 = l.rolling(252).min()
    f["dist52h"] = c / hh252 - 1.0
    f["above52l"] = c / ll252 - 1.0
    f["pos52"] = (c - ll252) / (hh252 - ll252)
    time_index = pd.Series(np.arange(len(c), dtype=float), index=c.index)
    corr = np.log(c).rolling(126).corr(time_index)
    f["r2_126"] = np.sign(corr) * corr ** 2
    f["er126"] = (c - c.shift(126)) / c.diff().abs().rolling(126).sum()

    # ── ribasso di breve periodo ──
    for bars in (10, 20, 50):
        top = h.rolling(bars).max()
        f[f"dip{bars}"] = (top - c) / atr
        f[f"dipp{bars}"] = c / top - 1.0
    f["dip20_rank"] = rolling_rank(f["dip20"])
    f["dip20_lag"] = (h.rolling(20).max() - c) / (c * vol60.shift(5) * np.sqrt(20.0))
    f["since_high20"] = _bars_since_max(h.to_numpy(float), 20)
    for bars in (3, 5, 10):
        f[f"ret{bars}"] = c / c.shift(bars) - 1.0
        f[f"z{bars}"] = np.log(c / c.shift(bars)) / (vol60.shift(bars) * np.sqrt(float(bars)))
    f["rsi2"] = rsi(c, 2)
    f["rsi5"] = rsi(c, 5)
    f["rsi14"] = rsi(c, 14)
    spread = (h - l)
    f["ibs"] = ((c - l) / spread.replace(0.0, np.nan)).fillna(0.5)
    down = c < c1
    f["down_streak"] = down.groupby((~down).cumsum()).cumsum()
    for bars in (5, 10, 20):
        f[f"low{bars}"] = (c <= c.rolling(bars).min()).astype(float)
    f["bb"] = (c - sma20) / c.rolling(20).std()
    f["touch_e20"] = (l <= ema20).astype(float)
    f["touch_s50"] = (l <= sma50).astype(float)

    # ── forma della barra ──
    f["gap"] = (o - c1) / atr1
    f["range"] = spread / atr1
    f["body"] = (c - o) / atr1
    f["ret1n"] = (c - c1) / atr1
    f["up_prev_high"] = (c > h.shift(1)).astype(float)
    f["up_close"] = (c > c1).astype(float)
    f["lower_wick"] = (np.minimum(o, c) - l) / atr1
    f["min_gap5"] = f["gap"].rolling(5).min()
    f["min_ret1n5"] = f["ret1n"].rolling(5).min()
    f["max_ret1n5"] = f["ret1n"].rolling(5).max()

    # ── volumi ──
    volume_mean = v.rolling(50).mean()
    f["vrel"] = v / volume_mean.shift(1)
    f["vrel5"] = v.rolling(5).mean() / volume_mean.shift(5)
    f["vrank50"] = v.rolling(50).rank(pct=True)
    up_volume = v.where(c > c1, 0.0).rolling(50).sum()
    down_volume = v.where(c < c1, 0.0).rolling(50).sum()
    f["udvol50"] = up_volume / down_volume.replace(0.0, np.nan)
    f["vmax_down5"] = f["vrel"].where(c < c1, 0.0).rolling(5).max()
    f["liq"] = (c * v).rolling(60).median()

    # ── nuovi massimi e basi ──
    for bars in (20, 55, 126, 252):
        f[f"nh{bars}"] = (c > c1.rolling(bars).max()).astype(float)
    prior_range = (h.rolling(20).max() / l.rolling(20).min() - 1.0).shift(1)
    f["base20"] = prior_range / f["atrp"].shift(1)
    prior_range = (h.rolling(50).max() / l.rolling(50).min() - 1.0).shift(1)
    f["base50"] = prior_range / f["atrp"].shift(1)
    f["bbw_rank"] = (c.rolling(20).std() / sma20).rolling(252).rank(pct=True).shift(1)
    f["atr_contract"] = (atr / rma(true_range, 50)).shift(1)

    # ── livelli di liquidita' (swing a 5 barre) ──
    took_low, reclaimed, took_high = _swings(h.to_numpy(float), l.to_numpy(float), c.to_numpy(float), 5, 40)
    f["took_low"] = took_low.astype(float)
    f["reclaimed"] = reclaimed.astype(float)
    f["took_high"] = took_high.astype(float)

    # ── mercato ──
    if market is not None:
        m = market.reindex(df.index, method="ffill")
        for column in ("m_p200", "m_p50", "m_ret5", "m_ret20", "m_dipp20", "m_z5", "m_z10", "m_rsi2", "m_vol_rank"):
            f[column] = m[column]
        f["rs63"] = f["mom3"] - m["m_ret63"]
        f["rs126"] = f["mom6"] - m["m_ret126"]
        f["rs252"] = f["mom12"] - m["m_ret252"]
        market_returns = np.log(m["m_close"]).diff()
        beta = returns.rolling(252).cov(market_returns) / market_returns.rolling(252).var()
        f["beta"] = beta
        f["res5"] = (np.log(c / c.shift(5)) - beta.shift(5) * np.log(m["m_close"] / m["m_close"].shift(5))) / (vol60.shift(5) * np.sqrt(5.0))

    # ── cosa succede dopo (ingresso all'apertura della barra successiva) ──
    if outcomes:
        entry = o.shift(-1)
        for bars in HORIZONS:
            f[f"fwd{bars}"] = c.shift(-bars) / entry - 1.0
        for bars in EXCURSIONS:
            f[f"mae{bars}"] = _future_min(l, bars) / entry - 1.0
            f[f"mfe{bars}"] = _future_max(h, bars) / entry - 1.0
        f["gap_next"] = entry / c - 1.0
        arrays = [x.to_numpy(float) for x in (o, h, l, c, atr)]
        for name, stop_atr, max_bars, trail in TRADES:
            ret, r_multiple, held = _trades(*arrays, stop_atr, max_bars, trail)
            f[f"{name}_ret"] = ret
            f[f"{name}_r"] = r_multiple
            f[f"{name}_bars"] = held
    return f
