"""Controllo di parita' fra gli script Pine e il codice Python.

Gli script vengono eseguiti con PineTS (runtime open source di Pine Script) e il
risultato confrontato barra per barra con il Python:

* indicatore `liquidity_zones_indicator.pine` contro backtest/zones.py: segnali
  BUY e SELL, regime, banda, taratura sul titolo (ampiezza della banda,
  percentili di volatilita' e ribasso), livelli di liquidita', storico dei BUY;
* strategia `liquidity_dip_strategy.pine` contro backtest/engine.py: segnali,
  livelli, EMA e ogni singola operazione (barra e prezzo d'ingresso e d'uscita).

    cd tests/parity && npm install
    python tests/parity/check_parity.py            # titoli e configurazioni di default
    python tests/parity/check_parity.py AAPL ENI.MI

Nota: PineTS non e' TradingView. E' una verifica indipendente della logica, non
una garanzia che il compilatore di TradingView accetti gli script.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "backtest"))

import data  # noqa: E402
import engine  # noqa: E402
import zones  # noqa: E402

INDICATOR = "liquidity_zones_indicator.pine"
STRATEGY = "liquidity_dip_strategy.pine"

DEFAULT_TICKERS = ["SPY", "AAPL", "GE", "NVDA", "ENI.MI", "ISP.MI", "ENR.DE"]


def swap(label: str, old: str, new: str) -> dict[str, str]:
    """Sostituisce il valore di default di un input, individuato dalla sua etichetta."""
    return {f'({old}, "{label}': f'({new}, "{label}'}


FIXED = swap("Tara le soglie", "true", "false")

# nome -> (override sugli input Pine, parametri Python equivalenti)
ZONE_CONFIGS: dict[str, tuple[dict[str, str], dict]] = {
    "default (tarato sugli ultimi 5 anni del titolo)": ({}, {}),
    "taratura su tutta la storia": (swap("Anni di storia usati", "5", "0"), dict(window_years=0)),
    "taratura: ultimi 2,5 anni, banda 20, volatilita' 60, ribasso 70 su 60 barre, 100 barre di storia, EMA 30, storico a 5 barre": (
        swap("Anni di storia usati", "5", "2.5") | swap("Banda: percentile", "33", "20") | swap("Volatilità alta", "50", "60") | swap("Ribasso profondo", "85", "70")
        | swap("Ribasso misurato", "20", "60") | swap("Barre di storia richieste", "200", "100")
        | swap("Periodo EMA di trend", "200", "30") | swap("Barre dopo il BUY", "20", "5"),
        dict(window_years=2.5, band_quantile=0.2, vol_rank=0.6, dip_rank=0.7, dip_len=60, min_samples=100, trend_len=30, hold=5),
    ),
    "storia mai sufficiente: banda 1 ATR, ribasso 1.5 ATR": (
        swap("Barre di storia richieste", "200", "1000000") | swap("Senza taratura: ampiezza", "2.0", "1.0")
        | swap("Senza taratura: ribasso", "3.0", "1.5"),
        dict(min_samples=1_000_000, band_atr=1.0, dip_atr=1.5),
    ),
    "senza taratura": (FIXED, dict(adaptive=False)),
    "senza taratura, banda 0 ATR, EMA 50, swing 3, 5 livelli": (
        FIXED | swap("Senza taratura: ampiezza", "2.0", "0.0") | swap("Periodo EMA di trend", "200", "50")
        | swap("Lunghezza swing", "5", "3") | swap("Livelli attivi massimi", "40", "5"),
        dict(adaptive=False, band_atr=0.0, trend_len=50, swing_len=3, max_pools=5),
    ),
    "senza taratura, banda 3.5 ATR, ATR 30": (
        FIXED | swap("Senza taratura: ampiezza", "2.0", "3.5") | swap("Periodo ATR", "14", "30"),
        dict(adaptive=False, band_atr=3.5, atr_len=30),
    ),
}

STRATEGY_CONFIGS: dict[str, tuple[dict[str, str], dict]] = {
    "default": ({}, {}),
    "stop stretto + trailing + target": (
        swap("Stop loss su 1D", "6.0", "2.0") | swap("Stop loss su 1W", "4.0", "2.0")
        | swap("Trailing stop", "0.0", "3.0") | swap("Take profit", "0.0", "2.0"),
        dict(stop_atr=2.0, trail_atr=3.0, rr=2.0),
    ),
    "long e short": (swap("Direzione", '"Solo long"', '"Long e short"'), dict(allow_short=True)),
    "solo short, senza stop, trailing": (
        swap("Direzione", '"Solo long"', '"Solo short"') | swap("Stop loss su 1D", "6.0", "0.0")
        | swap("Stop loss su 1W", "4.0", "0.0") | swap("Trailing stop", "0.0", "4.0"),
        dict(allow_long=False, allow_short=True, stop_atr=0.0, trail_atr=4.0),
    ),
    "sweep classico + volume": (
        swap("Richiedi chiusura", "false", "true") | swap("Filtro volume", "false", "true") | swap("Volume minimo", "1.0", "1.3"),
        dict(require_reclaim=True, use_volume=True, vol_mult=1.3),
    ),
    "uscita su trend e a tempo, EMA 50": (
        swap("Esci quando viene presa", "true", "false") | swap("Esci se la chiusura", "false", "true")
        | swap("Uscita a tempo", "0", "15") | swap("Periodo EMA di trend", "200", "50"),
        dict(exit_on_liquidity=False, exit_on_trend=True, max_bars=15, trend_len=50),
    ),
    "swing 3, 5 livelli, senza trend, long e short": (
        swap("Lunghezza swing", "5", "3") | swap("Livelli attivi massimi", "40", "5")
        | swap("Filtro di trend", "true", "false") | swap("Direzione", '"Solo long"', '"Long e short"'),
        dict(swing_len=3, max_pools=5, use_trend=False, allow_short=True),
    ),
    "opera solo dal 2000": (swap("Opera solo a partire da", "false", "true"), dict(start="2000-01-01")),
}


def run_pine(script: str, csv: Path, timeframe: str, overrides: dict[str, str]) -> dict:
    with tempfile.NamedTemporaryFile(suffix=".json") as out:
        tf = "W" if timeframe == "1W" else "D"
        proc = subprocess.run(
            ["node", str(HERE / "run_pine.mjs"), script, str(csv), tf, out.name, json.dumps(overrides)],
            capture_output=True, text=True, cwd=HERE,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"PineTS ha fallito:\n{proc.stdout[-2000:]}\n{proc.stderr[-4000:]}")
        return json.loads(Path(out.name).read_text())


def as_array(values: list) -> np.ndarray:
    return np.array([np.nan if v is None else v for v in values], dtype=float)


def count_diff(pine: list, py: np.ndarray) -> int:
    """Valori interi (segnali, conteggi): devono coincidere esattamente."""
    return int((np.nan_to_num(as_array(pine)) != py.astype(float)).sum())


def price_diff(pine: list, py: np.ndarray) -> int:
    """Prezzi: stesse barre senza valore e differenza relativa sotto 1e-6."""
    pine_arr = as_array(pine)
    valid = ~np.isnan(py) & ~np.isnan(pine_arr)
    return int((np.isnan(pine_arr) != np.isnan(py)).sum() + (np.abs(pine_arr[valid] - py[valid]) > 1e-6 * np.abs(py[valid])).sum())


def value_diff(pine: list, py: np.ndarray) -> int:
    """Medie di rendimenti: stesse barre senza valore e differenza assoluta sotto 1e-9."""
    pine_arr = as_array(pine)
    valid = ~np.isnan(py) & ~np.isnan(pine_arr)
    return int((np.isnan(pine_arr) != np.isnan(py)).sum() + (np.abs(pine_arr[valid] - py[valid]) > 1e-9).sum())


def rank_diff(pine: list, py: np.ndarray, values: np.ndarray, counted: np.ndarray, when: np.ndarray, max_age: float) -> int:
    """Percentili sulla storia del titolo.

    PineTS arrotonda le serie a 10 decimali, quindi due valori quasi uguali
    possono scambiarsi di posto nella storia ordinata. Il percentile Pine e'
    accettato se cade fra i percentili che il Python assegna al valore spostato
    di una parte su un milione in giu' e in su.
    """
    pine_arr = as_array(pine)
    bad = int((np.isnan(pine_arr) != np.isnan(py)).sum())
    history = zones.History(max_age)
    for i in np.flatnonzero(counted):
        history.forget_old(when[i])
        if not np.isnan(py[i]) and not np.isnan(pine_arr[i]):
            slack = 1e-6 * (1 + abs(values[i]))
            lowest, highest = history.rank(values[i] - slack), history.rank(values[i] + slack)
            bad += not (lowest - 1e-9 <= pine_arr[i] <= highest + 1e-9)
        history.add(values[i], when[i])
    return bad


def candles_csv(ticker: str, timeframe: str, workdir: Path) -> tuple[pd.DataFrame, Path]:
    df = data.load(ticker, timeframe)
    csv = workdir / f"{ticker}_{timeframe}.csv"
    if not csv.exists():
        df.to_csv(csv)
    return df, csv


def compare_indicator(ticker: str, timeframe: str, overrides: dict[str, str], params: zones.ZoneParams, hold: int, workdir: Path) -> int:
    df, csv = candles_csv(ticker, timeframe, workdir)
    plots = run_pine(INDICATOR, csv, timeframe, overrides)["plots"]
    z = zones.compute_zones(df, params)
    record = zones.track_record(df, z, hold)
    close = df["close"].to_numpy(float)
    ready = ~np.isnan(z["band_lo"].to_numpy()) & ~np.isnan(z["atr"].to_numpy())
    in_uptrend = ready & (close > z["band_lo"].to_numpy()) & ~np.isnan(z["dip"].to_numpy())
    when = df.index.astype("datetime64[ms]").astype("int64").to_numpy()
    max_age = params.window_years * zones.YEAR_MS

    diffs = {
        "BUY": count_diff(plots["Segnale buy (0/1)"], z["buy"].to_numpy()),
        "segnali deboli": count_diff(plots["Segnale debole (0/1)"], z["weak_buy"].to_numpy()),
        "SELL": count_diff(plots["Segnale sell (0/1)"], z["sell"].to_numpy()),
        "regime": count_diff(plots["Regime (-1/0/1)"], z["regime"].to_numpy()),
        "livelli sell-side": count_diff(plots["Livelli sell-side attivi"], z["n_ssl"].to_numpy()),
        "livelli buy-side": count_diff(plots["Livelli buy-side attivi"], z["n_bsl"].to_numpy()),
        "EMA": price_diff(plots["EMA di trend"], z["band_lo"].to_numpy()),
        "bordo superiore": price_diff(plots["Bordo superiore della banda"], z["band_hi"].to_numpy()),
        "ampiezza della banda": price_diff(plots["Ampiezza della banda (ATR)"], z["band_k"].to_numpy()),
        "percentile volatilita'": rank_diff(plots["Percentile volatilità (0-1)"], z["vol_rank"].to_numpy(), z["atr"].to_numpy() / close, ready, when, max_age),
        "percentile ribasso": rank_diff(plots["Percentile ribasso (0-1)"], z["dip_rank"].to_numpy(), z["dip"].to_numpy(), in_uptrend, when, max_age),
        "qualita'": count_diff(plots["Qualità (0-2)"], z["quality"].to_numpy()),
        "storico: BUY conclusi": count_diff(plots["Storico: BUY conclusi"], record["buy_count"].to_numpy()),
        "storico: media dopo un BUY": value_diff(plots["Storico: rendimento medio dopo un BUY"], record["buy_avg"].to_numpy()),
        "storico: media di una barra": value_diff(plots["Storico: rendimento medio di una barra qualsiasi"], record["all_avg"].to_numpy()),
        "livello d'acquisto": price_diff(plots["Livello d'acquisto più vicino"], z["buy_level"].to_numpy()),
        "liquidita' sopra": price_diff(plots["Liquidità sopra più vicina"], z["bsl_level"].to_numpy()),
    }
    total = sum(diffs.values())
    status = "OK  " if total == 0 else "DIFF"
    print(f"   {status} {ticker:8s} {timeframe} barre={len(df):5d} BUY={int(z['buy'].sum()):4d} deboli={int(z['weak_buy'].sum()):4d} "
          f"SELL={int(z['sell'].sum()):4d} tarate={int(z['calibrated'].sum()):5d}"
          + ("" if total == 0 else f"  {diffs}"))
    return total


def compare_strategy(ticker: str, timeframe: str, overrides: dict[str, str], params: engine.Params, start: str | None, workdir: Path) -> int:
    df, csv = candles_csv(ticker, timeframe, workdir)
    pine = run_pine(STRATEGY, csv, timeframe, overrides)
    plots = pine["plots"]
    res = engine.backtest(df, params, start=pd.Timestamp(start) if start else None)
    sig = res.signals

    diffs = {
        "segnali long": count_diff(plots["Segnale long (0/1)"], sig["long_sig"].to_numpy()),
        "segnali short": count_diff(plots["Segnale short (0/1)"], sig["short_sig"].to_numpy()),
        "livelli sell-side": count_diff(plots["Livelli sell-side attivi"], sig["n_ssl"].to_numpy()),
        "livelli buy-side": count_diff(plots["Livelli buy-side attivi"], sig["n_bsl"].to_numpy()),
        "EMA": price_diff(plots["EMA di trend"], sig["trend"].to_numpy()),
    }

    py_trades, pine_trades = res.trades, pine["trades"]
    bad = abs(len(py_trades) - len(pine_trades))
    for a, b in zip(py_trades, pine_trades):
        same = (
            a.side == b["side"] and a.entry_i == b["entry_i"] and a.exit_i == b["exit_i"]
            and abs(a.entry / b["entry"] - 1) < 1e-6 and abs(a.exit / b["exit"] - 1) < 1e-6
        )
        if not same:
            bad += 1
            if bad <= 3:
                print(f"      diverso: python {a.side:+d} {a.entry_i}@{a.entry:.4f} -> {a.exit_i}@{a.exit:.4f} ({a.reason}) | pine {b}")
    diffs["operazioni"] = bad

    total = sum(diffs.values())
    py_net = (np.prod([1 + t.ret for t in py_trades]) - 1) * 100
    status = "OK  " if total == 0 else "DIFF"
    print(f"   {status} {ticker:8s} {timeframe} barre={len(df):5d} operazioni={len(py_trades):4d}/{len(pine_trades):4d} "
          f"netto py={py_net:9.1f}% pine={pine['net_profit_pct']:9.1f}%" + ("" if total == 0 else f"  {diffs}"))
    return total


def main() -> int:
    tickers = sys.argv[1:] or DEFAULT_TICKERS
    if not (HERE / "node_modules" / "pinets").exists():
        print("PineTS non installato: esegui `npm install` in tests/parity")
        return 2
    total = 0
    with tempfile.TemporaryDirectory() as tmp:
        for name, (overrides, changes) in ZONE_CONFIGS.items():
            print(f"## indicatore: {name}")
            params = zones.ZoneParams(**{k: v for k, v in changes.items() if k != "hold"})
            for timeframe in ("1D", "1W"):
                for ticker in tickers:
                    total += compare_indicator(ticker, timeframe, overrides, params, changes.get("hold", 20), Path(tmp))
        for name, (overrides, changes) in STRATEGY_CONFIGS.items():
            print(f"## strategia: {name}")
            for timeframe in ("1D", "1W"):
                start = changes.get("start")
                params = replace(engine.default_params(timeframe), **{k: v for k, v in changes.items() if k != "start"})
                for ticker in tickers:
                    total += compare_strategy(ticker, timeframe, overrides, params, start, Path(tmp))
    print("\nNessuna differenza." if total == 0 else f"\nDIFFERENZE TOTALI: {total}")
    return 0 if total == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
