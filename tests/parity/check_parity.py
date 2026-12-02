"""Controllo di parita' fra lo script Pine e il motore Python.

Lo script Pine viene eseguito con PineTS (runtime open source di Pine Script) e
il risultato confrontato barra per barra con backtest/engine.py: segnali, numero
di livelli di liquidita' attivi, EMA e ogni singola operazione (barra e prezzo
d'ingresso e d'uscita).

    cd tests/parity && npm install
    python tests/parity/check_parity.py            # titoli e configurazioni di default
    python tests/parity/check_parity.py AAPL ENI.MI

Nota: PineTS non e' TradingView. E' una verifica indipendente della logica, non
una garanzia che il compilatore di TradingView accetti lo script.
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

DEFAULT_TICKERS = ["SPY", "AAPL", "GE", "NVDA", "ENI.MI", "ISP.MI"]


def swap(label: str, old: str, new: str) -> dict[str, str]:
    """Sostituisce il valore di default di un input, individuato dalla sua etichetta."""
    return {f'({old}, "{label}': f'({new}, "{label}'}


# nome -> (override sugli input Pine, parametri Python equivalenti)
CONFIGS: dict[str, tuple[dict[str, str], dict]] = {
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


def run_pine(csv: Path, timeframe: str, overrides: dict[str, str]) -> dict:
    with tempfile.NamedTemporaryFile(suffix=".json") as out:
        tf = "W" if timeframe == "1W" else "D"
        proc = subprocess.run(
            ["node", str(HERE / "run_pine.mjs"), str(csv), tf, out.name, json.dumps(overrides)],
            capture_output=True, text=True, cwd=HERE,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"PineTS ha fallito:\n{proc.stdout[-2000:]}\n{proc.stderr[-4000:]}")
        return json.loads(Path(out.name).read_text())


def as_array(values: list) -> np.ndarray:
    return np.array([np.nan if v is None else v for v in values], dtype=float)


def compare(ticker: str, timeframe: str, overrides: dict[str, str], params: engine.Params, start: str | None, workdir: Path) -> int:
    df = data.load(ticker, timeframe)
    csv = workdir / f"{ticker}_{timeframe}.csv"
    df.to_csv(csv)
    pine = run_pine(csv, timeframe, overrides)
    res = engine.backtest(df, params, start=pd.Timestamp(start) if start else None)
    sig = res.signals

    diffs = {
        "segnali long": int((np.nan_to_num(as_array(pine["long_sig"])) != sig["long_sig"].to_numpy().astype(float)).sum()),
        "segnali short": int((np.nan_to_num(as_array(pine["short_sig"])) != sig["short_sig"].to_numpy().astype(float)).sum()),
        "livelli sell-side": int((as_array(pine["n_ssl"]) != sig["n_ssl"].to_numpy()).sum()),
        "livelli buy-side": int((as_array(pine["n_bsl"]) != sig["n_bsl"].to_numpy()).sum()),
    }
    trend_py = sig["trend"].to_numpy()
    trend_pine = as_array(pine["trend"])
    valid = ~np.isnan(trend_py)
    diffs["EMA"] = int((np.isnan(trend_pine) != np.isnan(trend_py)).sum() + (np.abs(trend_pine[valid] / trend_py[valid] - 1) > 1e-6).sum())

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
        for name, (overrides, changes) in CONFIGS.items():
            print(f"## {name}")
            for timeframe in ("1D", "1W"):
                start = changes.get("start")
                params = replace(engine.default_params(timeframe), **{k: v for k, v in changes.items() if k != "start"})
                for ticker in tickers:
                    total += compare(ticker, timeframe, overrides, params, start, Path(tmp))
    print("\nNessuna differenza." if total == 0 else f"\nDIFFERENZE TOTALI: {total}")
    return 0 if total == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
