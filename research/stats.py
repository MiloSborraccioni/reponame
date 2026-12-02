"""Misure sullo studio degli eventi.

Per ogni segnale si confronta l'esito (rendimento, calo massimo, ...) con quello
tipico dello stesso titolo, e con quello medio di tutti i titoli nello stesso giorno.
La significatività `t` usa errori raggruppati per periodo: segnali dello stesso mese
(o dello stesso trimestre, per gli orizzonti lunghi) non contano come indipendenti.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

import panel as panel_module

DESIGN, VALIDATION, TEST = 0, 1, 2
US, EU = 0, 1


class Panel:
    def __init__(self, path: Path | None = None):
        self.path = path or panel_module.panel_dir()
        self.meta = json.loads((self.path / "meta.json").read_text())
        self._columns: dict[str, np.ndarray] = {}
        self.ticker = self["ticker"].astype(np.int64)
        self.day = self["day"].astype("datetime64[D]")
        self.year = self.day.astype("datetime64[Y]").astype(int) + 1970
        self.month = self.day.astype("datetime64[M]").astype(int)
        self.group = np.asarray(self.meta["group"])[self.ticker]
        self.region = np.asarray(self.meta["region"])[self.ticker]
        self.n_tickers = len(self.meta["symbols"])
        self.size = len(self.ticker)
        self._market: dict[str, np.ndarray] = {}

    def __getitem__(self, name: str) -> np.ndarray:
        if name not in self._columns:
            self._columns[name] = np.load(self.path / f"{name}.npy")
        return self._columns[name]

    def period(self, first: int, last: int) -> np.ndarray:
        return (self.year >= first) & (self.year <= last)

    def market_mean(self, name: str) -> np.ndarray:
        """Media dell'esito fra tutti i titoli della stessa area nello stesso giorno."""
        if name not in self._market:
            values = self[name].astype(np.float64)
            ok = np.isfinite(values)
            key = self.region * 100000 + (self["day"].astype(np.int64) - 10000)
            _, inverse = np.unique(key, return_inverse=True)
            total = np.bincount(inverse[ok], values[ok], minlength=inverse.max() + 1)
            count = np.bincount(inverse[ok], minlength=inverse.max() + 1)
            mean = np.where(count > 0, total / np.maximum(count, 1), np.nan)
            self._market[name] = mean[inverse]
        return self._market[name]


def clustered(values: np.ndarray, clusters: np.ndarray) -> tuple[float, float]:
    """Media e t con errori raggruppati."""
    n = len(values)
    if n < 2:
        return (float(values.mean()) if n else np.nan), np.nan
    mean = values.mean()
    _, inverse = np.unique(clusters, return_inverse=True)
    sums = np.bincount(inverse, values - mean)
    groups = len(sums)
    if groups < 2:
        return float(mean), np.nan
    variance = (sums ** 2).sum() / n ** 2 * groups / (groups - 1)
    return float(mean), float(mean / np.sqrt(variance)) if variance > 0 else np.nan


def horizon_of(name: str) -> int:
    digits = "".join(ch for ch in name.split("_")[0] if ch.isdigit())
    return int(digits) if digits else 20


def excess(p: Panel, outcome: np.ndarray, signal: np.ndarray, base: np.ndarray, horizon: int = 20) -> dict:
    """Esito dopo i segnali meno l'esito tipico dello stesso titolo sulle barre `base`."""
    ok = np.isfinite(outcome)
    sig = signal & ok
    bas = base & ok
    values = outcome.astype(np.float64)
    base_sum = np.bincount(p.ticker[bas], values[bas], minlength=p.n_tickers)
    base_count = np.bincount(p.ticker[bas], minlength=p.n_tickers)
    base_mean = np.where(base_count > 0, base_sum / np.maximum(base_count, 1), np.nan)
    after = values[sig]
    typical = base_mean[p.ticker[sig]]
    keep = np.isfinite(typical)
    after, typical = after[keep], typical[keep]
    clusters = (p.month[sig][keep]) // max(1, int(np.ceil(horizon / 21)))
    mean, t = clustered(after - typical, clusters)
    return {"n": int(len(after)), "after": float(after.mean()) if len(after) else np.nan,
            "typical": float(typical.mean()) if len(after) else np.nan, "diff": mean, "t": t}


def versus_market(p: Panel, name: str, signal: np.ndarray) -> dict:
    """Esito dopo i segnali meno la media di tutti i titoli nello stesso giorno."""
    outcome = p[name].astype(np.float64) - p.market_mean(name)
    sig = signal & np.isfinite(outcome)
    horizon = horizon_of(name)
    clusters = p.month[sig] // max(1, int(np.ceil(horizon / 21)))
    mean, t = clustered(outcome[sig], clusters)
    return {"n": int(sig.sum()), "diff": mean, "t": t}


def frequency(p: Panel, signal: np.ndarray, where: np.ndarray) -> float:
    """Segnali per titolo e per anno sulle righe `where`."""
    bars = where.sum()
    return float(signal.sum() / bars * 252) if bars else np.nan


def pct(x: float, digits: int = 2) -> str:
    return "n/d" if x is None or not np.isfinite(x) else f"{x * 100:+.{digits}f}%"


def num(x: float, digits: int = 1) -> str:
    return "n/d" if x is None or not np.isfinite(x) else f"{x:.{digits}f}"
