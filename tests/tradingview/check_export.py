"""Confronto fra l'indicatore su TradingView e il Python, sui dati di TradingView.

Su TradingView, con l'indicatore sul grafico: menu del layout -> "Download chart
data..." (formato ISO). Il file contiene le candele e tutti i valori calcolati
dall'indicatore, anche quelli visibili solo nella finestra dati. Servono:

  - il grafico giornaliero del titolo (con l'indicatore);
  - il grafico giornaliero dell'indice usato dall'indicatore;
  - facoltativo, il grafico settimanale del titolo (con l'indicatore).

    python tests/tradingview/check_export.py "XETR_ENR, 1D.csv" "XETR_DAX, 1D.csv" --weekly "XETR_ENR, 1W.csv"

Il Python ricalcola la regola dalle candele esportate (`research/reference.py`)
e confronta barra per barra ogni colonna. Se il file non parte dall'inizio della
storia del titolo, le prime barre servono ad avviare le medie e non vengono
confrontate, e dei contatori dello storico si confrontano gli incrementi.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "research"))

import reference  # noqa: E402

WARMUP = 450   # barre lasciate all'avvio quando il file non contiene tutta la storia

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
    "Indice: giorni di ritardo": "index_lag",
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
}
COUNTERS = {
    "Storico: segnali A conclusi": "a_count",
    "Storico: episodi con segnali A": "a_episodes",
    "Storico: segnali A in guadagno": "a_wins",
    "Storico: segnali A con stop toccato": "a_stops",
    "Storico: somma degli esiti A": "a_sum",
    "Storico: segnali B conclusi": "b_count",
    "Storico: episodi con segnali B": "b_episodes",
    "Storico: segnali B in guadagno": "b_wins",
    "Storico: segnali B con stop toccato": "b_stops",
    "Storico: somma degli esiti B": "b_sum",
    "Storico: barre in trend concluse": "t_count",
    "Storico: barre in trend in guadagno": "t_wins",
    "Storico: barre in trend con stop toccato": "t_stops",
    "Storico: somma degli esiti in trend": "t_sum",
}


def read_export(path: str) -> pd.DataFrame:
    df = pd.read_csv(path)
    df.index = pd.DatetimeIndex(pd.to_datetime(df.pop("time").str.slice(0, 10)), name="date")
    df["volume"] = df["Volume"] if "Volume" in df else 0.0
    return df


def close_enough(got: np.ndarray, want: np.ndarray, tolerance: float) -> np.ndarray:
    both = ~np.isnan(got) & ~np.isnan(want)
    ok = np.isnan(got) & np.isnan(want)
    ok[both] = np.abs(got[both] - want[both]) <= tolerance * (1.0 + np.abs(want[both]))
    return ok


def compare(name: str, export: pd.DataFrame, expected: pd.DataFrame, full_history: bool, warmup: int = WARMUP) -> int:
    start = 0 if full_history else warmup
    if len(expected) <= start:
        print(f"DIFF {name}: solo {len(expected)} barre, troppo poche per un confronto")
        return 1
    rows = slice(start, None)
    problems = {}
    for title, column in FLAGS.items():
        got, want = export[title].to_numpy(float)[rows], expected[column].to_numpy(float)[rows]
        problems[title] = int((np.nan_to_num(got) != np.nan_to_num(want)).sum())
    for title, column in VALUES.items():
        got, want = export[title].to_numpy(float)[rows], expected[column].to_numpy(float)[rows]
        problems[title] = int((~close_enough(got, want, 1e-6)).sum())
    for title, column in COUNTERS.items():
        got, want = export[title].to_numpy(float)[rows], expected[column].to_numpy(float)[rows]
        if not full_history:
            got, want = got - got[0], want - want[0]
        problems[title] = int((~close_enough(got, want, 1e-6)).sum())
    trend = expected["trend"]
    for title, column in (("Zona di acquisto: bordo alto", "zone_top"), ("Zona di acquisto: bordo basso", "zone_bottom")):
        problems[title] = int((~close_enough(export[title].to_numpy(float)[rows], expected[column].where(trend).to_numpy(float)[rows], 1e-6)).sum())
    signal = expected["grade"] > 0
    problems["Stop suggerito sul segnale"] = int((~close_enough(export["Stop suggerito sul segnale"].to_numpy(float)[rows], expected["stop"].where(signal).to_numpy(float)[rows], 1e-6)).sum())

    total = sum(problems.values())
    grade = expected["grade"].to_numpy()[rows]
    lag = expected["index_lag"].to_numpy(float)[rows]
    print(f"{'OK  ' if total == 0 else 'DIFF'} {name}: {len(grade)} barre confrontate ({expected.index[rows][0].date()} - {expected.index[-1].date()}), "
          f"A={int((grade == 2).sum())} B={int((grade == 1).sum())} in trend={int(trend.to_numpy()[rows].sum())}, "
          f"indice dello stesso giorno su {int((lag == 0).sum())} barre, piu' vecchio su {int((lag > 0).sum())}")
    for title, n in problems.items():
        if n:
            print(f"     {n:6d} differenze in: {title}")
    return total


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("stock", help="grafico giornaliero del titolo esportato da TradingView")
    parser.add_argument("index", help="grafico giornaliero dell'indice esportato da TradingView")
    parser.add_argument("--weekly", help="grafico settimanale del titolo esportato da TradingView")
    args = parser.parse_args()

    columns = ["open", "high", "low", "close", "volume"]
    daily_export, index = read_export(args.stock), read_export(args.index)[columns]
    stock = daily_export[columns]
    full_history = bool(daily_export["Media 200"].head(reference.SLOW_LEN - 1).isna().all())
    if index.index[0] > stock.index[0] - pd.Timedelta(days=330):
        print(f"attenzione: l'indice parte dal {index.index[0].date()}, servono circa 200 sedute prima del {stock.index[0].date()}")
    print(f"titolo: {len(stock)} barre dal {stock.index[0].date()} ({'storia completa' if full_history else 'storia parziale'}); indice: {len(index)} barre dal {index.index[0].date()}")

    total = compare("giornaliero", daily_export, reference.compute(stock, index, "1D"), full_history)
    if args.weekly:
        weekly_export = read_export(args.weekly)
        expected = reference.compute(stock, index, "1W")
        week = lambda dates: dates.to_period("W-SUN")  # noqa: E731
        common = week(weekly_export.index).intersection(week(expected.index))
        if not full_history:
            common = common[1:]   # la prima settimana del file giornaliero puo' essere incompleta
        weekly_export = weekly_export[week(weekly_export.index).isin(common)]
        expected = expected[week(expected.index).isin(common)]
        built = reference.to_weekly(stock)
        built = built[week(built.index).isin(common)]
        same_candles = np.allclose(built[["open", "high", "low", "close"]].to_numpy(), weekly_export[["open", "high", "low", "close"]].to_numpy(), rtol=1e-9)
        print(f"candele settimanali ricostruite dalle giornaliere: {'uguali' if same_candles else 'DIVERSE'} a quelle di TradingView")
        total += compare("settimanale", weekly_export, expected, full_history, WARMUP // 5) + (0 if same_candles else 1)
    print("\nNessuna differenza." if total == 0 else f"\nDIFFERENZE TOTALI: {total}")
    return 0 if total == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
