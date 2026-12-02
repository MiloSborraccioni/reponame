"""Controlla che l'indicatore applichi proprio la regola dello studio.

Lo studio misura la regola sulle colonne di `features.py` (`rule.grades`);
l'indicatore la ricalcola dai prezzi con le convenzioni di Pine (`reference.py`).
Qui i due calcoli vengono confrontati su ogni barra di ogni titolo in cache:
il grado (A, B o nessuno) deve essere lo stesso.

    python research/check_reference.py
"""

from __future__ import annotations

from concurrent.futures import ProcessPoolExecutor

import numpy as np

import data
import features
import reference
import rule
import universe

COLUMNS = ["open", "high", "low", "close", "volume"]


def compare(symbol: str) -> tuple[int, int, int] | None:
    """Barre, barre con segnale e barre con grado diverso; None se il titolo non e' in cache."""
    benchmark = universe.BENCHMARKS[universe.country(symbol)]
    if not data.available(symbol) or not data.available(benchmark):
        return None
    stock, index = data.load(symbol)[COLUMNS], data.load(benchmark)[COLUMNS]
    if len(stock) < 300:
        return None
    indicator = reference.compute(stock, index, "1D")["grade"].to_numpy()
    a, b = rule.grades(features.compute(stock, market=features.benchmark_features(index), outcomes=False))
    studied = np.where(a, 2, np.where(b, 1, 0))
    return len(indicator), int((indicator > 0).sum()), int((indicator != studied).sum())


def main() -> int:
    with ProcessPoolExecutor(4) as pool:
        results = [r for r in pool.map(compare, universe.all_symbols(), chunksize=8) if r is not None]
    bars, signals, different = (sum(r[i] for r in results) for i in range(3))
    print(f"{len(results)} titoli, {bars} barre, {signals} barre con segnale, {different} barre con grado diverso")
    return 0 if different == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
