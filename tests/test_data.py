"""Pulizia dei prezzi di Yahoo (`research/data.py`)."""

import numpy as np
import pandas as pd

import data


def raw(close, volume=None, open_=None, high=None, low=None, adjclose=None):
    close = np.asarray(close, dtype=float)
    n = len(close)
    frame = pd.DataFrame({
        "open": close if open_ is None else np.asarray(open_, dtype=float),
        "high": close * 1.01 if high is None else np.asarray(high, dtype=float),
        "low": close * 0.99 if low is None else np.asarray(low, dtype=float),
        "close": close,
        "adjclose": close if adjclose is None else np.asarray(adjclose, dtype=float),
        "volume": np.full(n, 1000.0) if volume is None else np.asarray(volume, dtype=float),
    }, index=pd.bdate_range("2024-01-01", periods=n, name="date"))
    return frame


def test_closed_days_are_dropped():
    frame = raw([10, 10.2, 10.2, 10.4], volume=[1000, 1000, 0, 1000])
    cleaned = data.clean(frame)
    assert len(cleaned) == 3
    assert frame.index[2] not in cleaned.index


def test_index_keeps_bars_without_volume():
    frame = raw([10, 10.2, 10.2, 10.4], volume=[0, 0, 0, 0])
    assert len(data.clean(frame, is_index=True)) == 4


def test_one_day_spike_is_dropped():
    rng = np.random.default_rng(0)
    close = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, 80)))
    close[60] *= 3.0                       # una barra fuori scala, annullata il giorno dopo
    cleaned = data.clean(raw(close))
    assert len(cleaned) == 79
    assert cleaned["close"].max() < 200


def test_wrong_open_and_wicks_are_repaired():
    close = np.full(30, 100.0)
    open_ = close.copy()
    open_[10] = 30.0                       # apertura impossibile
    low = close * 0.99
    low[20] = 1.0                          # minimo impossibile
    high = close * 1.01
    high[25] = 900.0                       # massimo impossibile
    cleaned = data.clean(raw(close, open_=open_, low=low, high=high))
    assert cleaned["open"].iloc[10] == 100.0
    assert cleaned["low"].iloc[20] == 100.0
    assert cleaned["high"].iloc[25] == 100.0
    assert (cleaned["high"] >= cleaned[["open", "close"]].max(axis=1)).all()
    assert (cleaned["low"] <= cleaned[["open", "close"]].min(axis=1)).all()


def test_dividend_adjustment_removes_the_gap():
    close = np.array([100.0, 100.0, 97.0, 97.0])       # stacco di 3 alla terza barra
    adjclose = np.array([97.0, 97.0, 97.0, 97.0])
    adjusted = data.clean(raw(close, adjclose=adjclose), adjusted=True)
    assert np.allclose(adjusted["close"], 97.0)
    unadjusted = data.clean(raw(close, adjclose=adjclose), adjusted=False)
    assert np.allclose(unadjusted["close"], close)


def test_implausible_dividend_is_ignored():
    close = np.array([100.0, 100.0, 100.0, 100.0])     # Yahoo segnala uno stacco del 30% ma il prezzo non si muove
    adjclose = np.array([70.0, 70.0, 100.0, 100.0])
    cleaned = data.clean(raw(close, adjclose=adjclose), adjusted=True)
    assert np.allclose(cleaned["close"], 100.0)


def test_unexplained_jump_is_marked_suspect():
    rng = np.random.default_rng(1)
    close = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, 80)))
    close[50:] *= 3.0                      # il prezzo triplica e resta li': split non rettificato o simbolo riassegnato
    cleaned = data.clean(raw(close))
    assert cleaned["suspect"].sum() == 1
    assert cleaned["suspect"].iloc[50]


def test_weekly_bars_start_on_monday():
    frame = data.clean(raw(np.linspace(10, 11, 10)))
    weekly = data.to_weekly(frame)
    assert (weekly.index.day_of_week == 0).all()
    assert weekly["close"].iloc[0] == frame["close"].iloc[4]
