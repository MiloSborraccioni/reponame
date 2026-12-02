"""Prova scartata: scegliere i parametri titolo per titolo guardando il passato.

Per ogni titolo si provano 48 combinazioni di lunghezza dello swing, periodo
dell'EMA e ampiezza fissa della banda. A ogni barra si sceglie la combinazione
che su quel titolo ha reso di piu' fino a quel momento, contando solo i segnali
il cui esito e' gia' noto, e la si usa per il segnale di quella barra.

Il risultato e' in backtest/REPORT_INDICATORE.md: non batte i parametri uguali
per tutti. Per questo l'indicatore non ottimizza i parametri sul titolo, ma
misura volatilita' e ribassi sulla scala del titolo (backtest/zones.py).
"""

from __future__ import annotations

import itertools

import numpy as np
import pandas as pd

import engine

SWINGS = (3, 5, 8, 13)
TRENDS = (50, 100, 200)
BANDS = (0.0, 1.0, 2.0, 3.0)
GRID = list(itertools.product(SWINGS, TRENDS, BANDS))
DEFAULT = GRID.index((5, 200, 2.0))

SHRINK = 10     # segnali fittizi a rendimento nullo: frena le combinazioni con pochi casi
MIN_SIGNALS = 10
WARMUP = 750    # barre iniziali in cui non si sceglie e non si misura

RULES = (
    "Parametri uguali per tutti (swing 5, EMA 200, banda 2 ATR)",
    "Parametri scelti titolo per titolo sul passato",
    "Parametri uguali per tutti, solo dove finora hanno reso sul titolo",
    "Parametri uguali per tutti, dove finora non hanno reso sul titolo",
    "Parametri migliori col senno di poi (non realizzabile)",
)


def grid_signals(df: pd.DataFrame) -> np.ndarray:
    """Per ogni combinazione, le barre con presa di uno swing low e chiusura sopra la banda."""
    high, low, close = (df[k].to_numpy(float) for k in ("high", "low", "close"))
    atr = engine.atr(high, low, close, 14)
    emas = {length: engine.ema(close, length) for length in TRENDS}
    takes = {
        swing: engine.compute_signals(df, engine.Params(swing_len=swing, use_trend=False))["take_low"].to_numpy()
        for swing in SWINGS
    }
    out = np.zeros((len(GRID), len(df)), bool)
    for k, (swing, length, band) in enumerate(GRID):
        ema = emas[length]
        out[k] = takes[swing] & ~np.isnan(ema) & ~np.isnan(atr) & (close > ema + band * atr)
    return out


def past_scores(signals: np.ndarray, fwd: np.ndarray, horizon: int) -> np.ndarray:
    """Per ogni combinazione e barra, quanto ha reso finora sul titolo rispetto a una barra qualsiasi.

    Alla barra i sono noti gli esiti dei segnali fino alla barra i - horizon - 1.
    Senza abbastanza segnali il punteggio e' -inf.
    """
    size = len(fwd)
    lag = horizon + 1
    known = np.where(np.isnan(fwd), 0.0, fwd)
    count = np.cumsum(signals, axis=1)
    total = np.cumsum(signals * known, axis=1)
    average = np.cumsum(known) / np.arange(1, size + 1)

    scores = np.full(signals.shape, -np.inf)
    past_count, past_total = count[:, : size - lag], total[:, : size - lag]
    value = (past_total - past_count * average[: size - lag]) / (past_count + SHRINK)
    scores[:, lag:] = np.where(past_count >= MIN_SIGNALS, value, -np.inf)
    scores[:, :WARMUP] = -np.inf
    return scores


def evaluate(frames: dict[str, pd.DataFrame], horizon: int) -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """Per ogni regola: rendimento in piu' rispetto alla media del titolo e mese di ogni segnale."""
    excess: dict[str, list[np.ndarray]] = {rule: [] for rule in RULES}
    months: dict[str, list[np.ndarray]] = {rule: [] for rule in RULES}
    for df in frames.values():
        size = len(df)
        if size <= WARMUP + horizon + 1:
            continue
        open_, close = df["open"].to_numpy(float), df["close"].to_numpy(float)
        fwd = np.full(size, np.nan)
        fwd[: size - horizon - 1] = close[horizon + 1:] / open_[1: size - horizon] - 1
        measured = ~np.isnan(fwd) & (np.arange(size) >= WARMUP)
        baseline = fwd[measured].mean()
        month = df.index.to_period("M").astype(str).to_numpy()

        signals = grid_signals(df)
        scores = past_scores(signals, fwd, horizon)
        best = scores.argmax(axis=0)
        best_score = scores.max(axis=0)
        chosen = signals[best, np.arange(size)] & np.isfinite(best_score)
        default_worked = scores[DEFAULT] > 0

        # col senno di poi: la combinazione con il punteggio migliore sull'intera storia del titolo
        hindsight = [
            np.where(signals[k] & measured, fwd - baseline, 0.0).sum() / ((signals[k] & measured).sum() + SHRINK)
            for k in range(len(GRID))
        ]
        masks = (
            signals[DEFAULT],
            chosen,
            signals[DEFAULT] & default_worked,
            signals[DEFAULT] & ~default_worked,
            signals[int(np.argmax(hindsight))],
        )
        for rule, mask in zip(RULES, masks):
            mask = mask & measured
            excess[rule].append(fwd[mask] - baseline)
            months[rule].append(month[mask])
    return {rule: (np.concatenate(excess[rule]), np.concatenate(months[rule])) for rule in RULES}
