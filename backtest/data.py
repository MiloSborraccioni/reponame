"""Download e cache dei dati storici (Yahoo Finance).

Di default i prezzi sono rettificati per gli split ma NON per i dividendi, come
il grafico di TradingView con l'opzione "ADJ" disattivata. Con ADJUSTED = True
sono rettificati anche per i dividendi, come il grafico con "ADJ" attiva.
"""

from __future__ import annotations

from pathlib import Path

import pandas as pd

CACHE_DIR = Path(__file__).resolve().parent / ".cache"
COLUMNS = ["open", "high", "low", "close", "volume"]
ADJUSTED = False


def _download(ticker: str) -> pd.DataFrame:
    import yfinance as yf

    raw = yf.download(
        ticker,
        period="max",
        interval="1d",
        auto_adjust=ADJUSTED,
        progress=False,
        threads=False,
    )
    if raw is None or raw.empty:
        raise ValueError(f"Nessun dato per {ticker}")
    if isinstance(raw.columns, pd.MultiIndex):
        raw.columns = raw.columns.get_level_values(0)
    df = raw.rename(columns=str.lower)[COLUMNS].copy()
    df.index = pd.to_datetime(df.index).tz_localize(None)
    df.index.name = "date"
    return df


def clean(df: pd.DataFrame) -> pd.DataFrame:
    """Elimina barre non valide (prezzi nulli o OHLC incoerenti)."""
    df = df.dropna(subset=["open", "high", "low", "close"])
    df = df[(df["low"] > 0) & (df["high"] >= df["low"])]
    df = df[(df["high"] >= df[["open", "close"]].max(axis=1)) & (df["low"] <= df[["open", "close"]].min(axis=1))]
    df = df.assign(volume=df["volume"].fillna(0.0))
    return df[~df.index.duplicated(keep="last")].sort_index()


def load_daily(ticker: str, refresh: bool = False) -> pd.DataFrame:
    CACHE_DIR.mkdir(exist_ok=True)
    path = CACHE_DIR / f"{ticker.replace('/', '_')}{'_adj' if ADJUSTED else ''}.csv"
    if path.exists() and not refresh:
        df = pd.read_csv(path, index_col="date", parse_dates=True)
    else:
        df = _download(ticker)
        df.to_csv(path)
    return clean(df)


def to_weekly(daily: pd.DataFrame) -> pd.DataFrame:
    """Aggrega in barre settimanali (lun-ven), come il timeframe 1W di TradingView."""
    weekly = daily.resample("W-FRI").agg(
        {"open": "first", "high": "max", "low": "min", "close": "last", "volume": "sum"}
    )
    weekly = weekly.dropna(subset=["open", "close"])
    # Come su TradingView, la barra porta la data d'inizio settimana (lunedi').
    weekly.index = weekly.index - pd.Timedelta(days=4)
    return weekly


def load(ticker: str, timeframe: str = "1D", refresh: bool = False) -> pd.DataFrame:
    daily = load_daily(ticker, refresh=refresh)
    if timeframe.upper() == "1D":
        return daily
    if timeframe.upper() == "1W":
        return to_weekly(daily)
    raise ValueError("timeframe deve essere 1D oppure 1W")
