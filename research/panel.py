"""Costruisce la tabella di lavoro: una riga per titolo e per giorno, con le grandezze
di `features.py`. Entrano solo le righe utilizzabili nello studio:

- Stati Uniti: giorni in cui il titolo era nell'S&P 500;
- scambi sufficienti (mediana a 60 giorni: 2 milioni di dollari, 1 milione di euro);
- almeno 300 barre di storia alle spalle;
- nessun salto giornaliero oltre +150% nei dintorni (dato quasi certamente sbagliato).

Uso: python research/panel.py            (prezzi rettificati per i dividendi)
     python research/panel.py --unadjusted
     python research/panel.py --weekly
"""

from __future__ import annotations

import argparse
import json
import warnings
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

import data
import features
import universe

HERE = Path(__file__).resolve().parent
# In Europa i dati di Yahoo prima del 2007 hanno troppe barre sbagliate.
START = {"US": pd.Timestamp("1999-01-01"), "EU": pd.Timestamp("2007-01-01")}
MIN_HISTORY = 300
LIQUIDITY = {"US": 2e6, "EU": 1e6}
# Un titolo dell'S&P 500 scambia ben piu' di cosi': sotto questa soglia il simbolo
# oggi appartiene a un'altra societa', e la serie di Yahoo non e' quella giusta.
REASSIGNED_BELOW = 1.5e6
MIN_ATR = 0.004  # sotto lo 0,4% al giorno il titolo e' fermo (di solito per un'offerta d'acquisto)
SPLICE = {"^OMX": "^GDAXI"}  # l'indice svedese di Yahoo parte dal 2008: prima si usa il DAX
TO_EUR = {".L": 0.0118, ".ST": 0.088, ".SW": 1.05}
REGIONS = ("US", "EU")


def panel_dir(adjusted: bool = True, weekly: bool = False) -> Path:
    name = "panel" + ("" if adjusted else "_unadj") + ("_1w" if weekly else "")
    return HERE / ".cache" / name


_market_cache: dict[tuple[str, bool], pd.DataFrame] = {}


def market(symbol: str, weekly: bool) -> pd.DataFrame:
    key = (symbol, weekly)
    if key not in _market_cache:
        bench = data.load(symbol, adjusted=False, is_index=True)
        if symbol in SPLICE:
            older = data.load(SPLICE[symbol], adjusted=False, is_index=True)
            older = older[older.index < bench.index[0]]
            scale = bench["open"].iloc[0] / older["close"].iloc[-1]
            older = older.assign(**{k: older[k] * scale for k in ("open", "high", "low", "close")})
            bench = pd.concat([older, bench])
        if weekly:
            bench = data.to_weekly(bench)
        _market_cache[key] = features.benchmark_features(bench)
    return _market_cache[key]


def build_one(args: tuple[str, int, bool, bool, list[tuple[str, str]] | None]) -> dict | None:
    symbol, ticker_id, adjusted, weekly, intervals = args
    warnings.filterwarnings("ignore")
    raw = data.load_raw(symbol)
    df = data.clean(raw, adjusted=adjusted)
    if len(df) < MIN_HISTORY + 50:
        return None
    region = "US" if universe.country(symbol) == "US" else "EU"
    turnover = (raw["close"] * raw["volume"]).reindex(df.index)
    for suffix, rate in TO_EUR.items():
        if symbol.endswith(suffix):
            turnover = turnover * rate
    liquid = turnover.rolling(60).median() >= LIQUIDITY[region]
    member = None
    if intervals is not None:
        member = pd.Series(False, index=df.index)
        for start, end in intervals:
            member |= (df.index >= pd.Timestamp(start)) & (df.index < pd.Timestamp(end))
        if not member.any() or turnover[member].median() < REASSIGNED_BELOW:
            return None
    if weekly:
        if member is not None:
            member = member.resample("W-FRI").last()
            member.index = member.index - pd.Timedelta(days=4)
            member = member.reindex(data.to_weekly(df).index).fillna(False).astype(bool)
        liquid = liquid.resample("W-FRI").last()
        df = data.to_weekly(df)
        liquid.index = liquid.index - pd.Timedelta(days=4)
        liquid = liquid.reindex(df.index).fillna(False).astype(bool)
    # alla larga dalle discontinuita' sospette: un anno dopo (grandezze) e sei mesi prima (esiti)
    after, before = (52, 26) if weekly else (250, 120)
    flag = df["suspect"].astype(float)
    tainted = (flag.rolling(after + 1, min_periods=1).max() > 0) | (flag[::-1].rolling(before + 1, min_periods=1).max()[::-1] > 0)
    bench = universe.BENCHMARKS[universe.country(symbol)]
    f = features.compute(df, market(bench, weekly))
    keep = pd.Series(np.arange(len(df)) >= (MIN_HISTORY // 5 if weekly else MIN_HISTORY), index=df.index)
    keep &= (df.index >= START[region]) & liquid & ~tainted & (f["atrp"] >= MIN_ATR)
    if member is not None:
        keep &= member
    if not keep.any():
        return None
    f = f[keep]
    out = {name: f[name].to_numpy(np.float32) for name in f.columns}
    out["close"] = df["close"][keep].to_numpy(np.float32)
    out["day"] = f.index.to_numpy("datetime64[D]").astype(np.int32)
    out["ticker"] = np.full(len(f), ticker_id, np.int16)
    return out


def build(adjusted: bool = True, weekly: bool = False, workers: int = 4) -> Path:
    membership = universe.sp500_membership()
    membership["symbol"] = membership["ticker"].map(universe.yahoo_symbol)
    membership["end"] = membership["end"].fillna(pd.Timestamp("2100-01-01"))
    intervals: dict[str, list[tuple[str, str]]] = {}
    for row in membership.itertuples():
        intervals.setdefault(row.symbol, []).append((str(row.start.date()), str(row.end.date())))
    symbols = [s for s in universe.all_symbols() if data.available(s)]
    jobs = [(s, i, adjusted, weekly, intervals.get(s) if universe.country(s) == "US" else None) for i, s in enumerate(symbols)]
    with ProcessPoolExecutor(workers) as pool:
        parts = list(pool.map(build_one, jobs, chunksize=8))
    kept = [(s, part) for s, part in zip(symbols, parts) if part is not None]
    target = panel_dir(adjusted, weekly)
    target.mkdir(parents=True, exist_ok=True)
    for name in kept[0][1]:
        np.save(target / f"{name}.npy", np.concatenate([part[name] for _, part in kept]))
    meta = {
        "symbols": symbols,
        "used": [s for s, _ in kept],
        "group": [universe.GROUPS.index(universe.group(s)) for s in symbols],
        "region": [0 if universe.country(s) == "US" else 1 for s in symbols],
        "country": [universe.country(s) for s in symbols],
    }
    (target / "meta.json").write_text(json.dumps(meta))
    rows = sum(len(part["day"]) for _, part in kept)
    print(f"{target}: {rows} righe, {len(kept)} titoli")
    return target


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--unadjusted", action="store_true")
    ap.add_argument("--weekly", action="store_true")
    args = ap.parse_args()
    build(adjusted=not args.unadjusted, weekly=args.weekly)
