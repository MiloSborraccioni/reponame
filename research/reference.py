"""La regola calcolata come la calcola l'indicatore su TradingView.

`rule.py` applica la regola alle colonne del pannello di ricerca; qui la stessa
regola e' ricalcolata dai prezzi con le convenzioni di Pine Script (medie mobili
con lo stesso avvio, indice allineato per data, grafico settimanale che legge i
valori giornalieri dell'ultima seduta della settimana). `pine/ingressi_ritracciamento.pine`
viene confrontato barra per barra con questo modulo (tests/parity).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

import rule

ATR_LEN = 14
FAST_LEN = 20
MID_LEN = 50
SLOW_LEN = 200
DROP_BARS = 5         # barre su cui si confronta il ribasso del titolo con quello dell'indice
INDEX_HIGH_BARS = 20  # massimo delle chiusure dell'indice su 20 barre
ZONE_DEPTH_ATR = 3.0  # bordo inferiore della zona disegnata: 3 ATR sotto la EMA 20
HOLD = {"1D": 20, "1W": 4}  # barre del grafico dopo le quali lo storico misura l'esito
PAUSE = {"1D": 10, "1W": 2}  # barre senza segnali dopo le quali comincia un nuovo episodio


def sma(values: pd.Series, length: int) -> pd.Series:
    return values.rolling(length).mean()


def _recursive(values: pd.Series, length: int, alpha: float) -> pd.Series:
    """Media esponenziale di Pine: parte dalla media semplice delle prime `length` barre."""
    x = values.to_numpy(float)
    out = np.full(len(x), np.nan)
    if len(x) >= length:
        out[length - 1] = x[:length].mean()
        for i in range(length, len(x)):
            out[i] = alpha * x[i] + (1.0 - alpha) * out[i - 1]
    return pd.Series(out, index=values.index)


def ema(values: pd.Series, length: int) -> pd.Series:
    return _recursive(values, length, 2.0 / (length + 1.0))


def rma(values: pd.Series, length: int) -> pd.Series:
    return _recursive(values, length, 1.0 / length)


def atr(df: pd.DataFrame, length: int = ATR_LEN) -> pd.Series:
    previous = df["close"].shift(1)
    true_range = pd.concat([df["high"] - df["low"], (df["high"] - previous).abs(), (df["low"] - previous).abs()], axis=1).max(axis=1)
    return rma(true_range, length)


def stock_values(df: pd.DataFrame) -> pd.DataFrame:
    """Valori giornalieri del titolo usati dalla regola."""
    close = df["close"]
    slow = sma(close, SLOW_LEN)
    return pd.DataFrame({
        "close": close,
        "atr": atr(df),
        "fast": ema(close, FAST_LEN),
        "mid": sma(close, MID_LEN),
        "slow": slow,
        "slow_before": slow.shift(rule.SLOPE_BARS),
        "close_before": close.shift(DROP_BARS),
    })


def index_values(index: pd.DataFrame) -> pd.DataFrame:
    """Valori giornalieri dell'indice, sul calendario dell'indice."""
    close = index["close"]
    return pd.DataFrame({
        "i_close": close,
        "i_high": close.rolling(INDEX_HIGH_BARS).max(),
        "i_slow": sma(close, SLOW_LEN),
        "i_close_before": close.shift(DROP_BARS),
    })


def to_weekly(df: pd.DataFrame) -> pd.DataFrame:
    """Candele settimanali; l'indice e' la data dell'ultima seduta della settimana."""
    week = df.index.to_period("W-SUN")
    out = df.groupby(week).agg(open=("open", "first"), high=("high", "max"), low=("low", "min"), close=("close", "last"), volume=("volume", "sum"))
    out.index = pd.DatetimeIndex(df.index.to_series().groupby(week).last().to_numpy(), name="date")
    return out


def compute(stock: pd.DataFrame, index: pd.DataFrame, timeframe: str = "1D") -> pd.DataFrame:
    """Una riga per barra del grafico (giornaliero o settimanale) con condizioni, grado, livelli e storico."""
    index_daily = index_values(index)
    index_daily["i_date"] = index_daily.index
    daily = stock_values(stock).join(index_daily.reindex(stock.index, method="ffill"))
    if timeframe == "1W":
        chart = to_weekly(stock)
        daily = daily.loc[chart.index]
    else:
        chart = stock
    out = pd.DataFrame(index=chart.index)
    close, atr_, fast, mid, slow = (daily[k] for k in ("close", "atr", "fast", "mid", "slow"))
    step = atr_ / close * np.sqrt(float(DROP_BARS))
    out["distance"] = (close - fast) / atr_
    out["strength"] = (mid - slow) / atr_
    out["index_dip"] = daily["i_close"] / daily["i_high"] - 1.0
    out["index_trend"] = daily["i_close"] / daily["i_slow"] - 1.0
    out["relative"] = (np.log(close / daily["close_before"]) - np.log(daily["i_close"] / daily["i_close_before"])) / step
    out["index_lag"] = (daily.index - pd.DatetimeIndex(daily["i_date"])).days   # giorni fra la seduta del titolo e la barra dell'indice usata

    out["trend"] = (close > slow) & (slow > daily["slow_before"])
    out["zone"] = out["distance"] < -rule.ZONE_ATR
    out["market_dip"] = out["index_dip"] < -rule.MARKET_DIP
    out["orderly"] = out["relative"] > rule.ORDERLY
    out["strong"] = out["strength"] > rule.STRONG_ATR
    out["market_up"] = out["index_trend"] > 0.0
    out["extended"] = out["distance"] > rule.EXTENDED_ATR
    checks = out["orderly"].astype(int) + out["strong"].astype(int) + out["market_up"].astype(int)
    setup = out["trend"] & out["zone"] & out["market_dip"]
    out["grade"] = np.where(setup & (checks == 3), 2, np.where(setup & (checks == 2), 1, 0))
    out["label"], out["first_a"], out["first_b"] = episodes(out["grade"].to_numpy(), PAUSE[timeframe])

    out["fast"], out["mid"], out["slow"], out["atr"] = fast, mid, slow, atr_
    out["zone_top"] = fast - rule.ZONE_ATR * atr_
    out["zone_bottom"] = fast - ZONE_DEPTH_ATR * atr_
    out["stop"] = close - rule.STOP_ATR * atr_
    return out.join(track_record(chart, out, HOLD[timeframe]))


def episodes(grade: np.ndarray, pause: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Episodi di segnali: etichette sul grafico, prima barra di grado A e prima barra di grado B di ogni episodio.

    Un episodio e' una serie di barre con segnale (A o B); ne comincia uno nuovo
    dopo almeno `pause` barre senza segnali. Le barre di uno stesso episodio
    raccontano la stessa occasione: lo storico le conta, ma dice anche in quanti
    episodi sono cadute.

    Etichette: 2 sulla prima barra di grado A dell'episodio, 1 sulla prima barra
    di un episodio che comincia con un B.
    """
    label = np.zeros(len(grade), dtype=int)
    first_a = np.zeros(len(grade), dtype=bool)
    first_b = np.zeros(len(grade), dtype=bool)
    last, had_a, had_b = None, False, False
    for i, g in enumerate(grade):
        if g == 0:
            continue
        new = last is None or i - last > pause
        if new:
            had_a = had_b = False
        if g == 2 and not had_a:
            first_a[i] = True
            label[i] = 2
        if g == 1 and not had_b:
            first_b[i] = True
            if new:
                label[i] = 1
        had_a = had_a or g == 2
        had_b = had_b or g == 1
        last = i
    return label, first_a, first_b


def labels(grade: np.ndarray, pause: int) -> np.ndarray:
    return episodes(grade, pause)[0]


def track_record(chart: pd.DataFrame, values: pd.DataFrame, hold: int) -> pd.DataFrame:
    """Storico sul titolo, barra per barra: quanti segnali conclusi (e in quanti episodi), esito medio, quota in guadagno.

    L'esito di una barra e' il rendimento comprando all'apertura della barra dopo
    e tenendo fino alla chiusura di `hold` barre dopo il segnale; lo stop e'
    "toccato" se in quelle barre un minimo scende fino a 3 ATR sotto la chiusura
    del segnale. A ogni barra lo storico contiene solo esiti gia' noti.
    """
    result = chart["close"] / chart["open"].shift(hold - 1) - 1.0   # esito della barra di `hold` barre fa
    stop_hit = chart["low"].rolling(hold).min() <= values["stop"].shift(hold)
    out = pd.DataFrame(index=chart.index)
    groups = {"a": values["grade"] == 2, "b": values["grade"] == 1, "t": values["trend"]}
    for name, flag in groups.items():
        done = flag.shift(hold, fill_value=False) & result.notna()
        out[f"{name}_count"] = done.cumsum()
        out[f"{name}_sum"] = result.where(done, 0.0).cumsum()
        out[f"{name}_wins"] = (done & (result > 0.0)).cumsum()
        out[f"{name}_stops"] = (done & stop_hit).cumsum()
    for name in ("a", "b"):
        out[f"{name}_episodes"] = (values[f"first_{name}"].shift(hold, fill_value=False) & result.notna()).cumsum()
    return out
