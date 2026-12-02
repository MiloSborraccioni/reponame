"""La regola calcolata con le convenzioni di Pine (`research/reference.py`)."""

import numpy as np
import pandas as pd
import pytest

import features
import reference
import rule
import synthetic


def series(values):
    return pd.Series(values, index=pd.bdate_range("2024-01-01", periods=len(values)), dtype=float)


def test_recursive_averages_start_from_the_simple_average():
    values = series([1, 2, 3, 4, 5, 6])
    ema = reference.ema(values, 3)
    assert np.isnan(ema.iloc[:2]).all()
    assert ema.iloc[2] == pytest.approx(2.0)                       # media delle prime tre
    assert ema.iloc[3] == pytest.approx(0.5 * 4 + 0.5 * 2.0)       # alfa = 2 / (3 + 1)
    rma = reference.rma(values, 3)
    assert rma.iloc[3] == pytest.approx(4 / 3 + 2.0 * 2 / 3)       # alfa = 1 / 3


def test_atr_uses_the_range_on_the_first_bar():
    df = pd.DataFrame({"high": [10.0, 12.0, 11.0], "low": [9.0, 10.5, 8.0], "close": [9.5, 11.0, 9.0]}, index=pd.bdate_range("2024-01-01", periods=3))
    atr = reference.atr(df, 2)
    # range vero: 1.0, max(1.5, |12 - 9.5|, |10.5 - 9.5|) = 2.5, max(3, 0, 3) = 3
    assert atr.iloc[1] == pytest.approx((1.0 + 2.5) / 2)
    assert atr.iloc[2] == pytest.approx(0.5 * 3.0 + 0.5 * 1.75)


def test_weekly_candles_are_dated_at_the_last_session():
    dates = pd.to_datetime(["2024-03-25", "2024-03-26", "2024-03-27", "2024-03-28", "2024-04-02", "2024-04-03"])   # venerdi' santo e pasquetta chiusi
    df = pd.DataFrame({"open": [1, 2, 3, 4, 5, 6], "high": [2, 3, 4, 5, 6, 7], "low": [0.5, 1, 2, 3, 4, 5], "close": [1.5, 2.5, 3.5, 4.5, 5.5, 6.5], "volume": [10] * 6}, index=dates, dtype=float)
    weekly = reference.to_weekly(df)
    assert list(weekly.index) == [pd.Timestamp("2024-03-28"), pd.Timestamp("2024-04-03")]
    assert weekly.iloc[0].to_dict() == {"open": 1.0, "high": 5.0, "low": 0.5, "close": 4.5, "volume": 40.0}


def test_labels_mark_the_start_of_an_episode_and_the_first_a():
    #        0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17
    grade = [0, 1, 1, 2, 2, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 1]
    labels = reference.labels(np.array(grade), pause=5)
    # episodio 1 (barre 1-8): B all'inizio, A alla prima barra di grado A; la barra 8 e' ancora lo stesso episodio
    # episodio 2 (da 16, dopo 7 barre senza segnali): comincia con un A
    assert list(labels) == [0, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0]


def test_episodes_find_the_first_a_and_the_first_b():
    #        0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17
    grade = [0, 1, 1, 2, 2, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 1]
    _, first_a, first_b = reference.episodes(np.array(grade), pause=5)
    assert list(np.flatnonzero(first_a)) == [3, 16]
    assert list(np.flatnonzero(first_b)) == [1, 17]              # il B della barra 17 non ha etichetta, ma e' il primo del suo episodio


def signals(grade, pause=10, **columns):
    """Colonne che `track_record` si aspetta, a partire dai gradi."""
    _, first_a, first_b = reference.episodes(np.array(grade), pause)
    return pd.DataFrame({"grade": grade, "first_a": first_a, "first_b": first_b, **columns}, index=pd.bdate_range("2024-01-01", periods=len(grade)))


def test_track_record_only_counts_finished_signals():
    n = 12
    dates = pd.bdate_range("2024-01-01", periods=n)
    chart = pd.DataFrame({"open": np.arange(10.0, 10.0 + n), "close": np.arange(10.5, 10.5 + n), "low": np.arange(9.0, 9.0 + n)}, index=dates)
    values = signals([0, 2, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], trend=[True] * n, stop=[9.5] * n)
    record = reference.track_record(chart, values, hold=3)
    # segnale A alla barra 1: si compra all'apertura della barra 2 (12) e si esce alla chiusura della barra 4 (14.5)
    assert record["a_count"].tolist() == [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1]
    assert record["a_sum"].iloc[4] == pytest.approx(14.5 / 12.0 - 1.0)
    assert record["a_wins"].iloc[-1] == 1
    assert record["a_stops"].iloc[-1] == 0                          # minimi delle barre 2-4: 11, 12, 13, sopra lo stop a 9.5
    assert record["b_count"].tolist() == [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1]
    assert record["t_count"].iloc[-1] == n - 3                      # le ultime tre barre non hanno ancora un esito
    assert record["a_episodes"].tolist() == record["a_count"].tolist()
    assert record["b_episodes"].tolist() == record["b_count"].tolist()


def test_track_record_counts_bars_and_episodes():
    n = 40
    dates = pd.bdate_range("2024-01-01", periods=n)
    chart = pd.DataFrame({"open": np.full(n, 10.0), "close": np.full(n, 10.2), "low": np.full(n, 9.9)}, index=dates)
    grade = [0] * n
    grade[2:6] = [2, 2, 1, 2]          # primo episodio: tre barre A e una B
    grade[20:22] = [1, 2]              # secondo episodio, dopo piu' di cinque barre senza segnali
    grade[38] = 2                      # terzo episodio: non ancora concluso
    record = reference.track_record(chart, signals(grade, pause=5, trend=[False] * n, stop=[9.0] * n), hold=3)
    last = record.iloc[-1]
    assert (last["a_count"], last["a_episodes"]) == (4, 2)
    assert (last["b_count"], last["b_episodes"]) == (2, 2)
    assert last["a_wins"] == 4 and last["a_stops"] == 0


def test_stop_is_touched_when_a_low_reaches_it():
    dates = pd.bdate_range("2024-01-01", periods=6)
    chart = pd.DataFrame({"open": [10.0] * 6, "close": [10.0] * 6, "low": [9.9, 9.9, 9.9, 8.0, 9.9, 9.9]}, index=dates)
    values = signals([2, 0, 0, 2, 0, 0], trend=[False] * 6, stop=[8.5] * 6)
    record = reference.track_record(chart, values, hold=2)
    assert record["a_stops"].tolist() == [0, 0, 0, 0, 0, 0]         # barra 0: minimi 1-2 sopra 8.5; barra 3: il minimo a 8.0 e' della barra del segnale, non conta
    values = signals([0, 0, 2, 0, 0, 0], trend=[False] * 6, stop=[8.5] * 6)
    assert reference.track_record(chart, values, hold=2)["a_stops"].tolist() == [0, 0, 0, 0, 1, 1]


@pytest.mark.parametrize("seed", [1, 2, 3])
def test_same_grades_as_the_rule_studied_in_the_research(seed):
    """L'indicatore applica proprio la regola dello studio: stessi gradi su ogni barra."""
    stock, index = synthetic.market(seed)
    expected = reference.compute(stock, index, "1D")
    studied = features.compute(stock, market=features.benchmark_features(index), outcomes=False)
    a, b = rule.grades(studied)
    assert (expected["grade"].to_numpy() == np.where(a, 2, np.where(b, 1, 0))).all()
    assert (expected["grade"] == 2).sum() > 5 and (expected["grade"] == 1).sum() > 5


def test_index_is_read_at_the_same_date_or_the_last_one_before():
    stock, index = synthetic.market(4)
    out = reference.compute(stock, index, "1D")
    missing = ~stock.index.isin(index.index)
    assert missing.sum() > 5
    assert (out["index_lag"][~missing] == 0).all()
    assert (out["index_lag"][missing] > 0).all()
    day = stock.index[missing][3]
    before = index.index[index.index < day][-1]
    high = index["close"].loc[:before].tail(reference.INDEX_HIGH_BARS).max()
    assert out.loc[day, "index_dip"] == pytest.approx(index["close"].loc[before] / high - 1.0)


def test_weekly_chart_reads_the_last_session_of_the_week():
    stock, index = synthetic.market(5)
    daily = reference.compute(stock, index, "1D")
    weekly = reference.compute(stock, index, "1W")
    assert weekly.index.isin(daily.index).all()
    for column in ("grade", "trend", "zone", "market_dip", "orderly", "strong", "market_up", "distance", "stop"):
        pd.testing.assert_series_equal(weekly[column], daily.loc[weekly.index, column])
    weeks = stock.index.to_period("W-SUN")
    assert len(weekly) == weeks.nunique()
    assert (weekly.index == stock.index.to_series().groupby(weeks).last().to_numpy()).all()


def test_grades_need_the_setup_and_count_the_checks():
    def source(**flags):
        base = {"p200": 0.1, "slope200": 0.01, "d20": -1.5, "m_dipp20": -0.05, "ret5": -0.02, "m_ret5": -0.02, "atrp": 0.02, "d200": 10.0, "d50": 5.0, "m_p200": 0.05}
        base.update(flags)
        return {k: np.array([v]) for k, v in base.items()}

    grade = lambda **flags: tuple(bool(x[0]) for x in rule.grades(source(**flags)))  # noqa: E731
    assert grade() == (True, False)                                  # tutto vero: A
    assert grade(m_p200=-0.05) == (False, True)                      # indice sotto la media 200: due conferme, B
    assert grade(m_p200=-0.05, d50=8.0) == (False, False)            # una sola conferma
    assert grade(m_dipp20=-0.02) == (False, False)                   # l'indice non e' in calo: niente segnale
    assert grade(d20=-0.9) == (False, False)                         # fuori dalla zona
    assert grade(slope200=-0.01) == (False, False)                   # la media 200 non sale
    assert grade(ret5=-0.12) == (False, True)                        # ribasso molto piu' forte dell'indice
