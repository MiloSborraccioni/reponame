import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backtest"))

import engine  # noqa: E402
import zones  # noqa: E402
from zones import ZoneParams  # noqa: E402


def frame(rows: list[tuple[float, float, float, float]]) -> pd.DataFrame:
    idx = pd.bdate_range("2020-01-01", periods=len(rows))
    df = pd.DataFrame(rows, columns=["open", "high", "low", "close"], index=idx)
    df["volume"] = 1000.0
    return df


def bars(closes: list[float]) -> list[tuple[float, float, float, float]]:
    return [(c, c + 1, c - 1, c) for c in closes]


FAST = ZoneParams(swing_len=2, trend_len=3, atr_len=3, band_atr=0.5)
SLOW = ZoneParams(swing_len=2, trend_len=20, atr_len=3, band_atr=0.5)

# 20 barre piatte, poi un gradino in alto con uno swing low a 108 (barra 22), confermato alla barra 24.
# Anche l'ultima barra piatta e' uno swing low (a 99), ma resta sotto la banda.
STEP_WITH_SWING_LOW = bars([100.0] * 20 + [110.0, 111.0, 109.0, 111.0, 112.0])


def test_band_goes_from_ema_to_ema_plus_atr_multiple():
    df = frame(bars([100.0, 100.0, 100.0, 104.0, 108.0]))
    z = zones.compute_zones(df, FAST)
    ema = engine.ema(df["close"].to_numpy(), 3)
    atr = engine.atr(df["high"].to_numpy(), df["low"].to_numpy(), df["close"].to_numpy(), 3)
    assert z["band_lo"].to_numpy()[2:] == pytest.approx(ema[2:])
    assert z["band_hi"].to_numpy()[2:] == pytest.approx(ema[2:] + 0.5 * atr[2:])
    assert z["zone"].tolist() == [0, 0, 0, 1, 1]


def test_regime_changes_only_when_close_leaves_the_band():
    closes = [100.0] * 4 + [104.0, 108.0, 112.0, 112.0, 111.5, 111.5, 104.0, 104.5, 105.0, 112.0, 112.0]
    z = zones.compute_zones(frame(bars(closes)), FAST)
    assert z["zone"].tolist() == [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, -1, -1, -1, 1, 0]
    # dentro la banda (barre 8, 9 e 14) resta valido l'ultimo regime
    assert z["regime"].tolist() == [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, -1, -1, -1, 1, 1]
    assert np.flatnonzero(z["sell"]).tolist() == [10]
    assert np.flatnonzero(z["trend_up"]).tolist() == [4, 13]


def test_no_sell_without_a_previous_bullish_regime():
    closes = [100.0] * 4 + [96.0, 92.0, 88.0, 88.5, 84.0]
    z = zones.compute_zones(frame(bars(closes)), FAST)
    assert z["regime"].tolist()[-5:] == [-1, -1, -1, -1, -1]
    assert not z["sell"].any()


def test_buy_level_is_the_nearest_swing_low_while_it_sits_above_the_band():
    z = zones.compute_zones(frame(STEP_WITH_SWING_LOW), SLOW)
    assert z["n_ssl"].iloc[-1] == 2
    assert 99.0 < z["band_hi"].iloc[-1] < 108.0
    assert z["buy_level"].iloc[-1] == 108.0
    assert np.isnan(z["buy_level"].iloc[-2])    # prima della conferma dello swing non c'e' nessun livello
    assert not z["buy"].any()


def test_no_buy_level_when_the_nearest_swing_low_is_inside_the_band():
    wide = ZoneParams(swing_len=2, trend_len=20, atr_len=3, band_atr=3.0)
    z = zones.compute_zones(frame(STEP_WITH_SWING_LOW), wide)
    assert z["band_lo"].iloc[-1] < 108.0 < z["band_hi"].iloc[-1]
    assert np.isnan(z["buy_level"].iloc[-1])


def test_buy_when_liquidity_is_taken_and_close_stays_above_the_band():
    rows = STEP_WITH_SWING_LOW + [(112.0, 112.5, 107.5, 111.0)]
    z = zones.compute_zones(frame(rows), SLOW)
    assert z["take_low"].iloc[-1]
    assert z["zone"].iloc[-1] == 1
    assert np.flatnonzero(z["buy"]).tolist() == [25]
    # il livello a 108 e' stato consumato; quello a 99 sta sotto la banda e non conta
    assert z["n_ssl"].iloc[-1] == 1
    assert np.isnan(z["buy_level"].iloc[-1])


def test_no_buy_when_close_falls_back_into_the_band():
    rows = STEP_WITH_SWING_LOW + [(112.0, 112.5, 104.0, 104.5)]
    z = zones.compute_zones(frame(rows), SLOW)
    assert z["take_low"].iloc[-1]
    assert z["band_lo"].iloc[-1] < 104.5 < z["band_hi"].iloc[-1]
    assert not z["buy"].any()
    assert z["regime"].iloc[-1] == 1     # il trend non e' ancora rotto
    assert not z["sell"].any()


def test_no_buy_below_the_band():
    rows = STEP_WITH_SWING_LOW + [(112.0, 112.5, 99.0, 99.5)]
    z = zones.compute_zones(frame(rows), SLOW)
    assert z["take_low"].iloc[-1]
    assert not z["buy"].any()
    assert np.flatnonzero(z["sell"]).tolist() == [25]


def test_nearest_levels_are_reported_by_the_engine():
    # swing high a 113 (barra 3) e a 111 (barra 8), swing low a 104 (barra 6)
    rows = [
        (100, 101, 99, 100), (102, 104, 101, 103), (104, 108, 103, 107), (108, 113, 107, 110),
        (110, 111, 106, 107), (107, 108, 105, 106), (106, 107, 104, 105), (105, 109, 105, 108),
        (108, 111, 107, 110), (110, 110.5, 108, 109), (109, 110, 107.5, 108),
    ]
    sig = engine.compute_signals(frame(rows), engine.Params(swing_len=2, trend_len=3, atr_len=3, use_trend=False))
    assert np.isnan(sig["bsl_bottom"].iloc[4])
    assert sig["bsl_bottom"].iloc[5] == 113.0          # confermato due barre dopo
    assert sig["ssl_top"].iloc[8] == 104.0
    assert sig["bsl_bottom"].iloc[10] == 111.0         # il piu' vicino fra 113 e 111
