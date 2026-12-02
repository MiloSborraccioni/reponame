"""Download, cache e pulizia dei prezzi giornalieri (Yahoo Finance).

Per ogni titolo si salva il dato grezzo di Yahoo: prezzi rettificati per gli
split e, a parte, la chiusura rettificata anche per i dividendi. `load` restituisce
di default i prezzi rettificati per i dividendi, come il grafico di TradingView
con ADJ attiva: e' la serie giusta per misurare i rendimenti, perche' lo stacco
di un dividendo non diventa un finto ribasso.
"""

from __future__ import annotations

import time
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
CACHE_DIR = HERE / ".cache" / "prices"
RAW_COLUMNS = ["open", "high", "low", "close", "adjclose", "volume"]
COLUMNS = ["open", "high", "low", "close", "volume"]


def _path(symbol: str) -> Path:
    return CACHE_DIR / f"{symbol.replace('/', '_')}.csv"


def _tidy(frame: pd.DataFrame) -> pd.DataFrame:
    frame = frame.rename(columns={"Adj Close": "adjclose"}).rename(columns=str.lower)
    frame = frame[RAW_COLUMNS].dropna(how="all")
    frame.index = pd.to_datetime(frame.index).tz_localize(None)
    frame.index.name = "date"
    return frame


def fetch(symbols: list[str], batch: int = 40, pause: float = 1.0, refresh: bool = False) -> dict[str, int]:
    """Scarica i titoli mancanti dalla cache. Restituisce il numero di barre per titolo (0 = non trovato)."""
    import yfinance as yf

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    todo = [s for s in symbols if refresh or not (_path(s).exists() or _path(s).with_suffix(".missing").exists())]
    found: dict[str, int] = {}
    for start in range(0, len(todo), batch):
        chunk = todo[start:start + batch]
        raw = None
        for attempt in range(4):
            try:
                raw = yf.download(chunk, period="max", interval="1d", auto_adjust=False, group_by="ticker", threads=True, progress=False)
                break
            except Exception:
                time.sleep(4 * 2 ** attempt)
        for symbol in chunk:
            frame = None
            if raw is not None:
                try:
                    frame = _tidy(raw[symbol] if isinstance(raw.columns, pd.MultiIndex) else raw)
                except Exception:
                    frame = None
            if frame is None or frame.empty:
                _path(symbol).with_suffix(".missing").touch()
                found[symbol] = 0
            else:
                frame.to_csv(_path(symbol))
                found[symbol] = len(frame)
        time.sleep(pause)
    return found


def available(symbol: str) -> bool:
    return _path(symbol).exists()


def load_raw(symbol: str) -> pd.DataFrame:
    return pd.read_csv(_path(symbol), index_col="date", parse_dates=True)


def dividend_steps(close: pd.Series, adjclose: pd.Series) -> pd.Series:
    """Rapporto fra il fattore dividendi di un giorno e quello del giorno prima (1 = nessuno stacco).

    Yahoo sbaglia spesso i dividendi piu' vecchi (importi non rettificati per gli
    split, valute sbagliate, fattori negativi). Uno stacco si accetta solo se e'
    plausibile: il fattore cresce, e quando lo stacco e' grande (oltre il 6% del
    prezzo) il prezzo deve essere sceso davvero, di almeno un terzo dell'importo.
    Cosi' restano gli scorpori e i dividendi straordinari veri, e spariscono gli errori.
    """
    factor = adjclose / close
    step = factor / factor.shift(1)
    change = close / close.shift(1) - 1.0
    implied = 1.0 - 1.0 / step
    plausible = np.isfinite(step) & (factor > 0) & (factor.shift(1) > 0) & (step >= 1.0001)
    plausible &= (step <= 1.06) | (change <= -implied / 3.0)
    return step.where(plausible, 1.0)


def clean(raw: pd.DataFrame, adjusted: bool = True, is_index: bool = False) -> pd.DataFrame:
    """Barre valide, in ordine di data, senza giorni di borsa chiusa ne' stampe sbagliate.

    La colonna `suspect` segna le barre con una discontinuita' che non sembra un
    movimento vero (split o scorporo non rettificato, simbolo riassegnato): chi usa
    i dati deve stare alla larga da quei tratti.
    """
    df = raw.dropna(subset=["open", "high", "low", "close"]).copy()
    df = df[~df.index.duplicated(keep="last")].sort_index()
    df = df[(df[["open", "high", "low", "close"]] > 0).all(axis=1)]
    df["volume"] = df["volume"].fillna(0.0)
    df["suspect"] = False
    if not is_index:
        # Yahoo riporta i giorni di borsa chiusa come barre a volume zero con la chiusura del giorno prima
        closed = (df["volume"] <= 0) & ((df["close"] == df["close"].shift(1)) | (df["high"] == df["low"]))
        df = df[~closed].copy()
        # Una barra intera fuori scala: salto enorme rispetto alla volatilita' del titolo, annullato il giorno dopo
        move = np.log(df["close"] / df["close"].shift(1))
        typical = move.rolling(60, min_periods=20).std().shift(1)
        spike = (move.abs() > np.maximum(0.25, 8.0 * typical)) & ((move + move.shift(-1)).abs() < 0.25 * move.abs())
        df = df[~spike].copy()
        # Stampe sbagliate: apertura, minimo o massimo lontanissimi sia dalla chiusura sia dal giorno prima
        previous = df["close"].shift(1).fillna(df["close"])
        floor = np.minimum(previous, df["close"])
        ceiling = np.maximum(previous, df["close"])
        wrong_open = (df["open"] < 0.6 * floor) | (df["open"] > ceiling / 0.6)
        # ... oppure un'apertura isolata oltre il 15% dal giorno prima, rientrata quasi del tutto in chiusura
        gap = np.log(df["open"] / previous)
        wrong_open |= (gap.abs() > 0.15) & (np.log(df["close"] / previous).abs() < 0.25 * gap.abs())
        df["open"] = df["open"].where(~wrong_open, previous)
        body_low = np.minimum(df["open"], df["close"])
        body_high = np.maximum(df["open"], df["close"])
        df["low"] = df["low"].where(df["low"] >= 0.5 * np.minimum(body_low, previous), body_low)
        df["high"] = df["high"].where(df["high"] <= 2.0 * np.maximum(body_high, previous), body_high)
        steps = dividend_steps(df["close"], df["adjclose"])
        if adjusted:
            factor = 1.0 / steps[::-1].cumprod()[::-1].shift(-1).fillna(1.0)
            for column in ("open", "high", "low", "close"):
                df[column] = df[column] * factor
        move = np.log(df["close"] / df["close"].shift(1))
        busy = df["volume"] >= 3.0 * df["volume"].rolling(60, min_periods=20).median().shift(1)
        df["suspect"] = (move > np.log(2.5)) | ((move.abs() > -np.log(0.6)) & ~busy)
        if not adjusted:
            df["suspect"] |= steps > 1.2
    df["high"] = df[["open", "high", "close"]].max(axis=1)
    df["low"] = df[["open", "low", "close"]].min(axis=1)
    return df[COLUMNS + ["suspect"]]


def load(symbol: str, adjusted: bool = True, is_index: bool | None = None) -> pd.DataFrame:
    if is_index is None:
        is_index = symbol.startswith("^") or symbol == "FTSEMIB.MI"
    return clean(load_raw(symbol), adjusted=adjusted, is_index=is_index)


def to_weekly(daily: pd.DataFrame) -> pd.DataFrame:
    """Barre settimanali (lun-ven) con la data del lunedi', come il timeframe 1W di TradingView."""
    how = {"open": "first", "high": "max", "low": "min", "close": "last", "volume": "sum"}
    if "suspect" in daily:
        how["suspect"] = "max"
    weekly = daily.resample("W-FRI").agg(how)
    weekly = weekly.dropna(subset=["open", "close"])
    if "suspect" in weekly:
        weekly["suspect"] = weekly["suspect"].astype(bool)
    weekly.index = weekly.index - pd.Timedelta(days=4)
    return weekly


if __name__ == "__main__":
    import universe

    symbols = universe.all_symbols() + sorted(set(universe.BENCHMARKS.values())) + ["^VIX", "^STOXX50E"]
    result = fetch(symbols)
    missing = [s for s, bars in result.items() if bars == 0]
    print(f"scaricati {len(result) - len(missing)} titoli, non trovati {len(missing)}")
