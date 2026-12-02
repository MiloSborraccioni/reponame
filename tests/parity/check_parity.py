"""Controllo di parita' fra lo script Pine e il Python.

`pine/ingressi_ritracciamento.pine` viene eseguito con PineTS (runtime open
source di Pine Script) sulle candele del titolo e del suo indice, e ogni serie
disegnata con plot() e' confrontata barra per barra con `research/reference.py`,
sul grafico giornaliero e su quello settimanale.

    cd tests/parity && npm install
    python tests/parity/check_parity.py                 # titoli di default
    python tests/parity/check_parity.py AAPL ENI.MI

Servono i prezzi in cache (python research/data.py); `pytest` esegue lo stesso
confronto su candele inventate, senza bisogno della cache. PineTS non e'
TradingView: e' una verifica indipendente della logica. Il confronto con i
valori calcolati da TradingView si fa con tests/tradingview/check_export.py.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "research"))

import data  # noqa: E402
import reference  # noqa: E402
import rule  # noqa: E402
import universe  # noqa: E402

SCRIPT = "ingressi_ritracciamento.pine"
COLUMNS = ["open", "high", "low", "close", "volume"]
DEFAULT_TICKERS = ["AAPL", "GE", "NVDA", "JPM", "ENR.DE", "ENI.MI", "ISP.MI", "MC.PA", "NESN.SW", "SHEL.L"]

# titolo del plot -> colonna del Python. Resta fuori "Indice: giorni di ritardo": con PineTS la data della
# barra dell'indice (time_tradingday) segue l'adattamento fatto in run_pine.mjs; si controlla su TradingView.
FLAGS = {
    "Grado (0 nessuno, 1 B, 2 A)": "grade",
    "Etichetta (0 nessuna, 1 B, 2 A)": "label",
    "Trend (0/1)": "trend",
    "In zona (0/1)": "zone",
    "Indice in calo (0/1)": "market_dip",
    "Indice sopra la media 200 (0/1)": "market_up",
    "Ribasso ordinato (0/1)": "orderly",
    "Trend forte (0/1)": "strong",
    "Prezzo tirato (0/1)": "extended",
    "Storico: segnali A conclusi": "a_count",
    "Storico: episodi con segnali A": "a_episodes",
    "Storico: segnali A in guadagno": "a_wins",
    "Storico: segnali A con stop toccato": "a_stops",
    "Storico: segnali B conclusi": "b_count",
    "Storico: episodi con segnali B": "b_episodes",
    "Storico: segnali B in guadagno": "b_wins",
    "Storico: segnali B con stop toccato": "b_stops",
    "Storico: barre in trend concluse": "t_count",
    "Storico: barre in trend in guadagno": "t_wins",
    "Storico: barre in trend con stop toccato": "t_stops",
}
VALUES = {
    "Media 200": "slow",
    "Media 50": "mid",
    "EMA 20": "fast",
    "Distanza dalla EMA 20 (ATR)": "distance",
    "Media 50 meno media 200 (ATR)": "strength",
    "Indice: distanza dal massimo di 20 sedute": "index_dip",
    "Indice: distanza dalla media 200": "index_trend",
    "Ribasso rispetto all'indice": "relative",
    "Stop comprando ora": "stop",
    "Storico: somma degli esiti A": "a_sum",
    "Storico: somma degli esiti B": "b_sum",
    "Storico: somma degli esiti in trend": "t_sum",
}


def run_pine(folder: Path, timeframe: str) -> dict:
    out = folder / f"pine_{timeframe}.json"
    proc = subprocess.run(["node", str(HERE / "run_pine.mjs"), SCRIPT, str(folder), timeframe, str(out)], capture_output=True, text=True, cwd=HERE)
    if proc.returncode != 0:
        raise RuntimeError(f"PineTS ha fallito:\n{proc.stdout[-2000:]}\n{proc.stderr[-4000:]}")
    return json.loads(out.read_text())["plots"]


def as_array(values: list) -> np.ndarray:
    return np.array([np.nan if v is None else v for v in values], dtype=float)


def flag_diff(pine: list, expected: pd.Series) -> int:
    """Segnali e conteggi: devono coincidere esattamente."""
    return int((np.nan_to_num(as_array(pine)) != expected.to_numpy(float)).sum())


def value_diff(pine: list, expected: pd.Series) -> int:
    """Prezzi e misure: stesse barre senza valore e differenza sotto una parte su un milione."""
    got, want = as_array(pine), expected.to_numpy(float)
    both = ~np.isnan(got) & ~np.isnan(want)
    return int((np.isnan(got) != np.isnan(want)).sum() + (np.abs(got[both] - want[both]) > 1e-6 * (1.0 + np.abs(want[both]))).sum())


def near_threshold(expected: pd.DataFrame) -> np.ndarray:
    """Barre in cui una misura dista meno di una parte su un miliardo dalla sua soglia: li' l'arrotondamento puo' decidere."""
    pairs = (("distance", -rule.ZONE_ATR), ("distance", rule.EXTENDED_ATR), ("index_dip", -rule.MARKET_DIP), ("relative", rule.ORDERLY),
             ("strength", rule.STRONG_ATR), ("index_trend", 0.0))
    close = np.zeros(len(expected), bool)
    for name, threshold in pairs:
        close |= (expected[name] - threshold).abs().to_numpy() < 1e-9
    return close


def differences(stock: pd.DataFrame, index: pd.DataFrame, timeframe: str, folder: Path) -> tuple[dict[str, int], pd.DataFrame]:
    """Numero di barre diverse per ogni serie dell'indicatore, e i valori attesi. `folder` deve gia' contenere i CSV."""
    expected = reference.compute(stock, index, timeframe)
    plots = run_pine(folder, "W" if timeframe == "1W" else "D")
    diffs = {title: flag_diff(plots[title], expected[column]) for title, column in FLAGS.items()}
    diffs |= {title: value_diff(plots[title], expected[column]) for title, column in VALUES.items()}
    trend = expected["trend"]
    shown = expected["grade"] > 0
    diffs["Zona di acquisto: bordo alto"] = value_diff(plots["Zona di acquisto: bordo alto"], expected["zone_top"].where(trend))
    diffs["Zona di acquisto: bordo basso"] = value_diff(plots["Zona di acquisto: bordo basso"], expected["zone_bottom"].where(trend))
    diffs["Stop suggerito sul segnale"] = value_diff(plots["Stop suggerito sul segnale"], expected["stop"].where(shown))
    return diffs, expected


def write_candles(stock: pd.DataFrame, index: pd.DataFrame, folder: Path) -> None:
    stock[COLUMNS].to_csv(folder / "stock_D.csv")
    reference.to_weekly(stock)[COLUMNS].to_csv(folder / "stock_W.csv")
    index[COLUMNS].to_csv(folder / "index_D.csv")


def installed() -> bool:
    return (HERE / "node_modules" / "pinets").exists()


def main() -> int:
    tickers = sys.argv[1:] or DEFAULT_TICKERS
    if not installed():
        print("PineTS non installato: esegui `npm install` in tests/parity")
        return 2
    total = 0
    for symbol in tickers:
        stock = data.load(symbol)[COLUMNS]
        index = data.load(universe.BENCHMARKS[universe.country(symbol)])[COLUMNS]
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            write_candles(stock, index, folder)
            for timeframe in ("1D", "1W"):
                diffs, expected = differences(stock, index, timeframe, folder)
                if near_threshold(expected).any():
                    print(f"   nota: {symbol} {timeframe} ha {int(near_threshold(expected).sum())} barre sul filo di una soglia")
                wrong = sum(diffs.values())
                grade = expected["grade"]
                print(f"   {'OK  ' if wrong == 0 else 'DIFF'} {symbol:9s} {timeframe} barre={len(expected):5d} A={int((grade == 2).sum()):4d} B={int((grade == 1).sum()):4d} "
                      f"in trend={int(expected['trend'].sum()):5d}" + ("" if wrong == 0 else f"  {dict((k, v) for k, v in diffs.items() if v)}"))
                total += wrong
    print("\nNessuna differenza." if total == 0 else f"\nDIFFERENZE TOTALI: {total}")
    return 0 if total == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
