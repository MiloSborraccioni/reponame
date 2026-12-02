"""Titoli usati nello studio e loro suddivisione.

Stati Uniti: tutti i titoli che hanno fatto parte dell'S&P 500 dal 1996, con le
date di ingresso e di uscita dall'indice. Un titolo entra nello studio solo nei
giorni in cui era davvero nell'indice: cosi' non si guarda la storia di un
titolo "sapendo gia'" che un giorno sarebbe diventato grande.

Europa: i componenti attuali dei principali indici (elenco preso da Wikipedia il
2 dicembre 2026). Qui la composizione storica non e' disponibile, quindi resta il
survivorship bias: il gruppo e' tenuto separato nei risultati.

Fonte della composizione storica dell'S&P 500:
https://github.com/fja05680/sp500 (MIT License, Copyright (c) 2019-2020
Farrell J. Aultman). Il file `universe/sp500_membership.csv` ne e' un riassunto
(titolo, ingresso, uscita).
"""

from __future__ import annotations

import io
import zlib
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
UNIVERSE_DIR = HERE / "universe"
SP500_FILE = UNIVERSE_DIR / "sp500_membership.csv"
EUROPE_FILE = UNIVERSE_DIR / "europe.csv"

SP500_SOURCE = (
    "https://raw.githubusercontent.com/fja05680/sp500/master/"
    "S%26P%20500%20Historical%20Components%20%26%20Changes%20(Updated).csv"
)

# Seconda classe di azioni della stessa societa': si tiene una sola classe.
DUPLICATE_CLASSES = {"GOOG", "FOX", "NWS", "UA", "DISCK", "DISCB", "CMCSK", "VIA", "BRK.A", "LEN.B"}

# Stessa societa' quotata su due borse europee: si tiene una sola quotazione.
DUPLICATE_LISTINGS = {"SHELL.AS", "UNA.AS", "REN.AS", "ABB.ST", "AZN.ST", "STLAP.PA", "STMPA.PA", "AIR.DE", "NDA-FI.HE"}

BENCHMARKS = {
    "US": "^GSPC",
    "DE": "^GDAXI",
    "FR": "^FCHI",
    "IT": "FTSEMIB.MI",
    "ES": "^IBEX",
    "NL": "^AEX",
    "CH": "^SSMI",
    "GB": "^FTSE",
    "SE": "^OMX",
}
SUFFIX_COUNTRY = {
    ".DE": "DE", ".PA": "FR", ".MI": "IT", ".MC": "ES", ".AS": "NL", ".SW": "CH", ".L": "GB", ".ST": "SE",
    ".BR": "FR", ".HE": "SE", ".IR": "GB", ".VI": "DE", ".LS": "ES", ".CO": "SE", ".OL": "SE",
}

GROUPS = ("progetto", "validazione", "test")


def build_sp500_membership(source: str = SP500_SOURCE) -> pd.DataFrame:
    """Scarica la composizione storica e la riassume in intervalli [ingresso, uscita)."""
    import requests

    text = requests.get(source, timeout=60).text
    table = pd.read_csv(io.StringIO(text), parse_dates=["date"]).sort_values("date")
    dates = table["date"].tolist()
    members = [set(row.split(",")) for row in table["tickers"]]
    open_since: dict[str, pd.Timestamp] = {}
    rows = []
    for date, current in zip(dates, members):
        for ticker in list(open_since):
            if ticker not in current:
                rows.append((ticker, open_since.pop(ticker), date))
        for ticker in current:
            open_since.setdefault(ticker, date)
    for ticker, start in open_since.items():
        rows.append((ticker, start, pd.NaT))
    out = pd.DataFrame(rows, columns=["ticker", "start", "end"]).sort_values(["ticker", "start"])
    return out.reset_index(drop=True)


def sp500_membership() -> pd.DataFrame:
    return pd.read_csv(SP500_FILE, parse_dates=["start", "end"], comment="#")


def europe() -> pd.DataFrame:
    return pd.read_csv(EUROPE_FILE, comment="#")


def yahoo_symbol(ticker: str) -> str:
    """Simbolo Yahoo di un titolo dell'S&P 500 (BRK.B -> BRK-B)."""
    return ticker.replace(".", "-")


def country(symbol: str) -> str:
    for suffix, code in SUFFIX_COUNTRY.items():
        if symbol.endswith(suffix):
            return code
    return "US"


def group(symbol: str) -> str:
    """Gruppo del titolo: meta' progetto, un quarto validazione, un quarto test."""
    bucket = zlib.crc32(symbol.encode()) % 4
    return GROUPS[max(bucket - 1, 0)]


def us_symbols() -> list[str]:
    tickers = sorted(set(sp500_membership()["ticker"]) - DUPLICATE_CLASSES)
    return [yahoo_symbol(t) for t in tickers]


def europe_symbols() -> list[str]:
    return sorted(set(europe()["symbol"]) - DUPLICATE_LISTINGS)


def all_symbols() -> list[str]:
    return us_symbols() + europe_symbols()


if __name__ == "__main__":
    UNIVERSE_DIR.mkdir(exist_ok=True)
    membership = build_sp500_membership()
    header = (
        "# Composizione storica dell'S&P 500: titolo, data d'ingresso, data d'uscita (vuota = ancora nell'indice).\n"
        "# Riassunto di https://github.com/fja05680/sp500 - MIT License, Copyright (c) 2019-2020 Farrell J. Aultman\n"
    )
    SP500_FILE.write_text(header + membership.to_csv(index=False, date_format="%Y-%m-%d"))
    print(f"{SP500_FILE}: {len(membership)} intervalli, {membership['ticker'].nunique()} titoli")
