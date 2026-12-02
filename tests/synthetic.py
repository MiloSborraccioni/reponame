"""Candele inventate ma verosimili, sempre uguali a parita' di seme: un titolo e il suo indice."""

from __future__ import annotations

import numpy as np
import pandas as pd


def _candles(rng: np.random.Generator, returns: np.ndarray, start: float, dates: pd.DatetimeIndex) -> pd.DataFrame:
    n = len(returns)
    close = start * np.exp(np.cumsum(returns))
    open_ = np.concatenate(([start], close[:-1])) * np.exp(rng.normal(0.0, 0.003, n))
    high = np.maximum(open_, close) * np.exp(np.abs(rng.normal(0.0, 0.006, n)))
    low = np.minimum(open_, close) * np.exp(-np.abs(rng.normal(0.0, 0.006, n)))
    volume = rng.integers(100_000, 1_000_000, n).astype(float)
    return pd.DataFrame({"open": open_, "high": high, "low": low, "close": close, "volume": volume}, index=dates)


def market(seed: int = 0, bars: int = 2500) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Titolo e indice: rialzo di fondo, qualche ribasso di mercato, e giorni in cui uno dei due non scambia."""
    rng = np.random.default_rng(seed)
    dates = pd.bdate_range("2012-01-02", periods=bars, name="date")
    index_returns = rng.normal(0.0004, 0.010, bars)
    for start in rng.integers(300, bars - 30, bars // 160):
        index_returns[start:start + 12] -= 0.006
    stock_returns = 1.1 * index_returns + rng.normal(0.0004, 0.014, bars)
    stock = _candles(rng, stock_returns, 50.0, dates)
    index = _candles(rng, index_returns, 1000.0, dates)
    closed_stock = rng.choice(bars, bars // 120, replace=False)   # festivita' solo del titolo
    closed_index = rng.choice(bars, bars // 120, replace=False)   # festivita' solo dell'indice
    return stock.drop(stock.index[closed_stock]), index.drop(index.index[closed_index])
