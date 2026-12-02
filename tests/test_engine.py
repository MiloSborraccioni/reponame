import sys
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backtest"))

import data  # noqa: E402
import engine  # noqa: E402
from engine import Params  # noqa: E402


def frame(rows: list[tuple[float, float, float, float]], volume: float = 1000.0) -> pd.DataFrame:
    idx = pd.bdate_range("2020-01-01", periods=len(rows))
    df = pd.DataFrame(rows, columns=["open", "high", "low", "close"], index=idx)
    df["volume"] = volume
    return df


def flat(n: int, price: float = 100.0) -> list[tuple[float, float, float, float]]:
    return [(price, price + 1, price - 1, price)] * n


# Parametri "piccoli" per poter costruire gli scenari a mano.
SMALL = Params(swing_len=2, trend_len=3, atr_len=3, stop_atr=0, use_trend=False, commission=0.0)


def test_ema_matches_pine_definition():
    x = np.array([1.0, 2.0, 3.0, 4.0, 5.0])
    out = engine.ema(x, 3)
    assert np.isnan(out[:2]).all()
    assert out[2] == pytest.approx(2.0)            # seme = media semplice
    assert out[3] == pytest.approx(0.5 * 4 + 0.5 * 2.0)
    assert out[4] == pytest.approx(0.5 * 5 + 0.5 * 3.0)


def test_atr_uses_wilder_smoothing():
    high = np.array([10.0, 11.0, 12.0, 13.0])
    low = np.array([9.0, 10.0, 10.0, 12.0])
    close = np.array([9.5, 10.5, 11.0, 12.5])
    out = engine.atr(high, low, close, 2)
    assert np.isnan(out[0])
    assert out[1] == pytest.approx((1.0 + 1.5) / 2)
    assert out[2] == pytest.approx(0.5 * 2.0 + 0.5 * 1.25)


def test_pivot_is_confirmed_after_swing_len_bars_without_lookahead():
    lows = np.array([10.0, 9.0, 8.0, 9.0, 10.0, 11.0])
    highs = lows + 1
    _, pl = engine.pivots(highs, lows, 2)
    assert np.isnan(pl[:4]).all()
    assert pl[4] == 8.0
    assert np.isnan(pl[5])


def test_pivot_tie_goes_to_the_most_recent_bar():
    lows = np.array([11.0, 10.0, 8.0, 9.0, 8.0, 9.0, 10.0, 11.0])
    _, pl = engine.pivots(lows + 1, lows, 2)
    assert np.isnan(pl[4])       # il primo 8 non e' stretto rispetto alle barre a destra
    assert pl[6] == 8.0          # il secondo 8 si'
    assert np.nansum(pl) == 8.0


def dip_scenario() -> pd.DataFrame:
    rows = flat(4)
    rows += [(100, 101, 95, 96), (96, 99, 96, 98), (98, 101, 97, 100)]      # swing low a 95 (barra 4), confermato alla barra 6
    rows += [(100, 104, 99, 103), (103, 106, 102, 105), (105, 108, 104, 107)]
    rows += [(107, 107, 94, 96)]                                              # barra 10: scende sotto 95 -> segnale
    rows += [(97, 99, 96, 98), (98, 100, 97, 99), (99, 100, 98, 99)]
    return frame(rows)


def test_taking_sell_side_liquidity_generates_long_signal_and_consumes_level():
    df = dip_scenario()
    sig = engine.compute_signals(df, SMALL)
    assert sig["pivot_low"].iloc[6] == 95
    assert sig["n_ssl"].iloc[9] >= 1
    assert list(np.flatnonzero(sig["take_low"])) == [10]
    assert bool(sig["long_sig"].iloc[10])
    assert bool(sig["bull_sweep"].iloc[10])          # chiusura 96, di nuovo sopra 95
    assert sig["n_ssl"].iloc[10] == sig["n_ssl"].iloc[9] - 1


def test_reclaim_option_requires_close_back_above_level():
    df = dip_scenario()
    strict = engine.compute_signals(df, replace(SMALL, require_reclaim=True))
    assert bool(strict["long_sig"].iloc[10])        # chiusura 96 > 95: e' uno sweep
    df.iloc[10, df.columns.get_loc("close")] = 94.5
    strict = engine.compute_signals(df, replace(SMALL, require_reclaim=True))
    loose = engine.compute_signals(df, SMALL)
    assert not strict["long_sig"].iloc[10]
    assert bool(loose["long_sig"].iloc[10])


def test_trend_filter_blocks_longs_below_ema():
    df = dip_scenario()
    sig = engine.compute_signals(df, replace(SMALL, use_trend=True))
    assert df["close"].iloc[10] < sig["trend"].iloc[10]
    assert not sig["long_sig"].iloc[10]


def test_volume_filter():
    df = dip_scenario()
    p = replace(SMALL, use_volume=True, vol_len=3, vol_mult=1.5)
    assert not engine.compute_signals(df, p)["long_sig"].iloc[10]
    df.iloc[10, df.columns.get_loc("volume")] = 5000.0
    assert engine.compute_signals(df, p)["long_sig"].iloc[10]


def test_entry_fills_at_next_open_and_exits_on_opposite_liquidity():
    rows = flat(4)
    rows += [(100, 101, 95, 96), (96, 99, 96, 98), (98, 101, 97, 100)]       # swing low 95
    rows += [(100, 110, 99, 103), (103, 106, 102, 105), (105, 107, 104, 106)]  # swing high 110 (barra 7), confermato alla 9
    rows += [(106, 106, 94, 96)]                                              # barra 10: segnale long
    rows += [(97, 99, 96, 98), (98, 111, 97, 109)]                           # barra 12: supera 110 -> uscita
    rows += [(108, 109, 107, 108), (108, 109, 107, 108)]
    df = frame(rows)
    res = engine.backtest(df, SMALL)
    assert len(res.trades) == 1
    t = res.trades[0]
    assert (t.entry_i, t.entry) == (11, 97)
    assert (t.exit_i, t.exit) == (13, 108)
    assert t.reason == "liquidita' opposta"
    assert t.ret == pytest.approx(108 / 97 - 1)


def test_commission_is_charged_on_both_sides():
    df = dip_scenario()
    res = engine.backtest(df, replace(SMALL, max_bars=2, exit_on_liquidity=False, commission=0.001))
    t = res.trades[0]
    assert t.ret == pytest.approx((t.exit / t.entry) * 0.999 / 1.001 - 1)


def test_stop_is_placed_from_signal_close_and_fills_at_stop_price():
    rows = flat(4)
    rows += [(100, 101, 95, 96), (96, 99, 96, 98), (98, 101, 97, 100)]
    rows += [(100, 104, 99, 103), (103, 106, 102, 105), (105, 108, 104, 107)]
    rows += [(107, 107, 94, 96)]                 # segnale
    rows += [(97, 98, 96, 97), (97, 98, 80, 82), (82, 83, 81, 82)]
    df = frame(rows)
    p = replace(SMALL, stop_atr=1.0, exit_on_liquidity=False)
    res = engine.backtest(df, p)
    stop = 96 - res.signals["atr"].iloc[10]
    t = res.trades[0]
    assert t.stop0 == pytest.approx(stop)
    assert t.reason == "stop"
    assert t.exit == pytest.approx(stop)
    assert t.exit_i == 12


def test_gap_through_stop_fills_at_open():
    assert engine._exit_fill(1, o=90, h=92, l=88, stop=95, limit=float("nan")) == (90, "stop")
    assert engine._exit_fill(-1, o=110, h=112, l=108, stop=105, limit=float("nan")) == (110, "stop")


def test_stop_and_target_in_same_bar_follow_tradingview_intrabar_path():
    # open piu' vicino al massimo: open -> high -> low -> close => prima il target
    assert engine._exit_fill(1, o=100, h=102, l=90, stop=91, limit=101) == (101, "target")
    # open piu' vicino al minimo: open -> low -> high -> close => prima lo stop
    assert engine._exit_fill(1, o=100, h=110, l=98, stop=99, limit=109) == (99, "stop")
    assert engine._exit_fill(-1, o=100, h=102, l=90, stop=101, limit=91) == (101, "stop")


def test_time_exit_closes_at_open_after_max_bars():
    df = dip_scenario()
    res = engine.backtest(df, replace(SMALL, max_bars=2, exit_on_liquidity=False))
    t = res.trades[0]
    assert t.entry_i == 11
    assert t.exit_i == 13
    assert t.reason == "tempo"


def test_no_entry_while_already_in_position():
    rows = flat(4)
    rows += [(100, 101, 95, 96), (96, 99, 96, 98), (98, 101, 97, 100)]       # swing low 95
    rows += [(100, 101, 93, 96), (96, 99, 96, 98), (98, 101, 97, 100)]       # barra 7: prende 95 -> long; swing low 93
    rows += [(100, 101, 92, 96)]                                              # barra 10: prende 93, ma siamo gia' long
    rows += flat(3, 96)
    df = frame(rows)
    res = engine.backtest(df, replace(SMALL, exit_on_liquidity=False))
    assert res.trades == []
    assert res.open_trade is not None
    assert res.open_trade.entry_i == 8


def test_start_date_blocks_earlier_entries():
    df = dip_scenario()
    res = engine.backtest(df, replace(SMALL, max_bars=1), start=df.index[11])
    assert res.trades == []


def test_weekly_resample_is_labelled_on_monday():
    idx = pd.bdate_range("2024-01-01", "2024-01-12")
    daily = pd.DataFrame(
        {"open": range(10), "high": range(10, 20), "low": range(-10, 0), "close": range(1, 11), "volume": 1.0},
        index=idx,
    ).astype(float)
    weekly = data.to_weekly(daily)
    assert list(weekly.index) == [pd.Timestamp("2024-01-01"), pd.Timestamp("2024-01-08")]
    assert weekly["open"].tolist() == [0.0, 5.0]
    assert weekly["high"].tolist() == [14.0, 19.0]
    assert weekly["low"].tolist() == [-10.0, -5.0]
    assert weekly["close"].tolist() == [5.0, 10.0]
    assert weekly["volume"].tolist() == [5.0, 5.0]
