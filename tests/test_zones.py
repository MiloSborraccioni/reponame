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


def random_walk(size: int, seed: int = 1) -> pd.DataFrame:
    """Titolo inventato in salita, con fasi di volatilita' diversa e ombre inferiori lunghe."""
    rng = np.random.default_rng(seed)
    swings = 0.01 * (1 + (np.arange(size) // 150) % 3)
    close = 100 * np.exp(np.cumsum(rng.normal(0.003, swings)))
    open_ = np.r_[close[0], close[:-1]]
    above = np.abs(rng.normal(0, swings)) * close
    below = np.abs(rng.normal(0, 3 * swings)) * close
    rows = list(zip(open_, np.maximum(open_, close) + above, np.minimum(open_, close) - below, close))
    return frame(rows)


# Soglie fisse, uguali per ogni titolo
FAST = ZoneParams(adaptive=False, swing_len=2, trend_len=3, atr_len=3, band_atr=0.5)
SLOW = ZoneParams(adaptive=False, swing_len=2, trend_len=20, atr_len=3, band_atr=0.5)
# Soglie tarate sulla storia del titolo
TUNED = ZoneParams(swing_len=2, trend_len=20, atr_len=5, min_samples=50)
WALK = random_walk(1500)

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
    wide = ZoneParams(adaptive=False, swing_len=2, trend_len=20, atr_len=3, band_atr=3.0)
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


def test_history_rank_is_the_share_of_strictly_smaller_values():
    history = zones.History()
    for x in [3.0, 1.0, 2.0, 2.0]:
        history.add(x)
    assert history.values == [1.0, 2.0, 2.0, 3.0]
    assert history.rank(0.5) == 0.0
    assert history.rank(2.0) == 0.25       # i valori uguali non contano
    assert history.rank(2.5) == 0.75
    assert history.rank(9.0) == 1.0


def test_history_quantile_interpolates_between_neighbours():
    history = zones.History()
    values = [5.0, 1.0, 4.0, 2.0, 8.0]
    for x in values:
        history.add(x)
    assert history.quantile(0.0) == 1.0
    assert history.quantile(1.0) == 8.0
    for q in (0.1, 0.33, 0.5, 0.9):
        assert history.quantile(q) == pytest.approx(np.quantile(values, q))


def measures(df: pd.DataFrame, z: pd.DataFrame, p: ZoneParams) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Distanza dall'EMA, volatilita' e maschere, ricalcolate fuori da zones.py."""
    close = df["close"].to_numpy()
    ready = z["band_lo"].notna().to_numpy() & z["atr"].notna().to_numpy()
    uptrend = ready & (close > z["band_lo"].to_numpy())
    ext = (close - z["band_lo"].to_numpy()) / z["atr"].to_numpy()
    vol = z["atr"].to_numpy() / close
    return ready, uptrend, ext, vol


def test_band_width_is_a_quantile_of_the_past_distance_from_the_ema():
    z = zones.compute_zones(WALK, TUNED)
    ready, uptrend, ext, _ = measures(WALK, z, TUNED)
    seen = np.cumsum(uptrend) - uptrend          # barre sopra l'EMA prima di quella corrente
    first = int(np.flatnonzero(ready & (seen >= TUNED.min_samples))[0])
    # finche' la storia non basta vale l'ampiezza fissa
    assert (z["band_k"].to_numpy()[ready][: first - int(np.flatnonzero(ready)[0])] == TUNED.band_atr).all()
    assert not z["calibrated"].iloc[first - 1] and z["calibrated"].iloc[first]
    for i in (first, first + 1, 500, 1499):
        past = ext[:i][uptrend[:i]]
        assert z["band_k"].iloc[i] == pytest.approx(np.quantile(past, TUNED.band_quantile))
        assert z["band_hi"].iloc[i] == pytest.approx(z["band_lo"].iloc[i] + z["band_k"].iloc[i] * z["atr"].iloc[i])
    assert z["band_k"].iloc[first:].nunique() > 100      # la banda segue il titolo, non resta fissa


# con dip_len piu' lungo dell'EMA le prime barre sopra l'EMA non hanno ancora un ribasso misurabile
@pytest.mark.parametrize("dip_len", [20, 60])
def test_volatility_and_dip_are_ranked_against_the_past_of_the_same_ticker(dip_len):
    z = zones.compute_zones(WALK, ZoneParams(**{**TUNED.__dict__, "dip_len": dip_len}))
    ready, uptrend, _, vol = measures(WALK, z, TUNED)
    dip = z["dip"].to_numpy()
    in_dip_history = uptrend & ~np.isnan(dip)
    first_vol = int(np.flatnonzero(ready)[TUNED.min_samples])
    assert z["vol_rank"].iloc[:first_vol].isna().all()
    for i in (first_vol, 400, 1499):
        past = vol[:i][ready[:i]]
        assert z["vol_rank"].iloc[i] == pytest.approx((past < vol[i]).mean())
    first_dip = int(np.flatnonzero(in_dip_history)[TUNED.min_samples])
    assert z["dip_rank"].iloc[:first_dip].isna().all()
    for i in [first_dip] + np.flatnonzero(in_dip_history)[-3:].tolist():
        past = dip[:i][in_dip_history[:i]]
        assert z["dip_rank"].iloc[i] == pytest.approx((past < dip[i]).mean())
    # sotto l'EMA il ribasso non viene classificato
    assert z["dip_rank"][~uptrend].isna().all()


def test_calibration_never_looks_at_later_bars():
    whole = zones.compute_zones(WALK, TUNED)
    part = zones.compute_zones(WALK.iloc[:600], TUNED)
    pd.testing.assert_frame_equal(whole.iloc[:600], part)


def test_buy_needs_high_volatility_or_a_deep_dip():
    z = zones.compute_zones(WALK, TUNED)
    high_vol = (z["vol_rank"] >= TUNED.vol_rank).to_numpy()
    deep_dip = np.where(z["dip_rank"].isna(), z["dip"] >= TUNED.dip_atr, z["dip_rank"] >= TUNED.dip_rank)
    quality = high_vol.astype(int) + deep_dip.astype(int)
    assert z["quality"].tolist() == quality.tolist()
    assert set(z["quality"]) == {0, 1, 2}

    candidate = (z["take_low"] & (z["zone"] == 1)).to_numpy()
    assert z["candidate"].tolist() == candidate.tolist()
    assert z["buy"].tolist() == (candidate & (quality >= 1)).tolist()
    assert z["weak_buy"].tolist() == (candidate & (quality == 0)).tolist()
    assert z["buy"].sum() >= 3 and z["weak_buy"].sum() >= 3


def test_thresholds_at_the_boundary_count_as_high():
    z = zones.compute_zones(WALK, TUNED)
    i = int(np.flatnonzero((z["candidate"] & (z["quality"] == 1) & z["vol_rank"].notna() & z["dip_rank"].notna()).to_numpy())[0])
    vol_rank, dip_rank = z["vol_rank"].iloc[i], z["dip_rank"].iloc[i]
    at_vol = zones.compute_zones(WALK, ZoneParams(**{**TUNED.__dict__, "vol_rank": vol_rank, "dip_rank": 2.0}))
    above_vol = zones.compute_zones(WALK, ZoneParams(**{**TUNED.__dict__, "vol_rank": np.nextafter(vol_rank, 1), "dip_rank": 2.0}))
    assert at_vol["buy"].iloc[i] and not above_vol["buy"].iloc[i]
    at_dip = zones.compute_zones(WALK, ZoneParams(**{**TUNED.__dict__, "vol_rank": 2.0, "dip_rank": dip_rank}))
    above_dip = zones.compute_zones(WALK, ZoneParams(**{**TUNED.__dict__, "vol_rank": 2.0, "dip_rank": np.nextafter(dip_rank, 1)}))
    assert at_dip["buy"].iloc[i] and not above_dip["buy"].iloc[i]


def test_fixed_thresholds_apply_while_history_is_too_short():
    short = ZoneParams(swing_len=2, trend_len=20, atr_len=5, min_samples=10_000, band_atr=0.25, dip_atr=1.0)
    z = zones.compute_zones(WALK, short)
    ready = z["band_lo"].notna().to_numpy()
    assert not z["calibrated"].any()
    assert (z["band_k"][ready] == 0.25).all()
    assert z["vol_rank"].isna().all() and z["dip_rank"].isna().all()
    # senza storia conta solo il ribasso misurato in ATR
    assert z["quality"][ready].tolist() == (z["dip"][ready] >= 1.0).astype(int).tolist()
    assert z["buy"].tolist() == (z["candidate"] & (z["dip"] >= 1.0)).tolist()
    assert z["buy"].sum() >= 3 and z["weak_buy"].sum() >= 3


def test_without_calibration_every_candidate_is_a_buy():
    fixed = ZoneParams(adaptive=False, swing_len=2, trend_len=20, atr_len=5, band_atr=0.25)
    z = zones.compute_zones(WALK, fixed)
    assert (z["band_k"].dropna() == fixed.band_atr).all()
    assert z["candidate"].sum() >= 5
    assert z["buy"].tolist() == z["candidate"].tolist()
    assert not z["weak_buy"].any()


def test_track_record_counts_a_buy_once_its_outcome_is_known():
    z = zones.compute_zones(WALK, TUNED)
    record = zones.track_record(WALK, z, hold=3)
    open_, close = WALK["open"].to_numpy(), WALK["close"].to_numpy()
    signals = np.flatnonzero(z["buy"]).tolist()
    first, second = signals[0], signals[1]
    assert second > first + 4

    # comprato all'apertura dopo il segnale, tenuto 3 barre: l'esito si conosce 4 barre dopo
    assert record["buy_count"].iloc[first + 3] == 0
    assert np.isnan(record["buy_avg"].iloc[first + 3])
    assert record["buy_count"].iloc[first + 4] == 1
    first_return = close[first + 4] / open_[first + 1] - 1
    assert record["buy_avg"].iloc[first + 4] == pytest.approx(first_return)
    assert record["buy_wins"].iloc[first + 4] == int(first_return > 0)

    returns = [close[i + 4] / open_[i + 1] - 1 for i in signals if i + 4 < len(WALK)]
    assert record["buy_count"].iloc[-1] == len(returns)
    assert record["buy_avg"].iloc[-1] == pytest.approx(np.mean(returns))
    assert record["buy_wins"].iloc[-1] == sum(r > 0 for r in returns)

    ready = np.flatnonzero(z["band_lo"].notna() & z["atr"].notna()).tolist()
    everyone = [close[i + 4] / open_[i + 1] - 1 for i in ready if i + 4 < len(WALK)]
    assert record["all_avg"].iloc[-1] == pytest.approx(np.mean(everyone))
    assert np.isnan(record["all_avg"].iloc[ready[0] + 3])
    assert record["all_avg"].iloc[ready[0] + 4] == pytest.approx(everyone[0])
