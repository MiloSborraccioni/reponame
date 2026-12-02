"""Simulazione di portafoglio: cosa succede seguendo i segnali su una watchlist.

Il capitale e' diviso in `slots` posizioni di pari peso. Ogni nuovo segnale occupa
uno slot libero (se non ce ne sono, il segnale viene saltato). Il capitale non
investito resta liquido a rendimento zero.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from engine import Params, Result, cagr, max_drawdown


def simulate(
    results: dict[str, Result],
    prices: dict[str, pd.DataFrame],
    slots: int,
    start: pd.Timestamp,
    end: pd.Timestamp,
) -> pd.Series:
    calendar = sorted({d for df in prices.values() for d in df.index if start <= d <= end})
    close = pd.DataFrame({t: df["close"] for t, df in prices.items()}).reindex(calendar).ffill()

    entries: dict[pd.Timestamp, list] = {}
    for ticker in sorted(results):
        for tr in results[ticker].trades:
            if start <= tr.entry_date <= end:
                entries.setdefault(tr.entry_date, []).append((ticker, tr))

    commission = next(iter(results.values())).params.commission
    cash = 1.0
    open_pos: dict[str, tuple] = {}   # ticker -> (trade, quantita')
    equity = np.empty(len(calendar))

    for k, day in enumerate(calendar):
        for ticker in [t for t, (tr, _) in open_pos.items() if tr.exit_date == day]:
            tr, qty = open_pos.pop(ticker)
            if tr.side > 0:
                cash += qty * tr.exit * (1 - commission)
            else:
                cash += qty * (2 * tr.entry - tr.exit) - qty * tr.exit * commission

        if day in entries:
            held = sum(_value(tr, qty, close.at[day, t]) for t, (tr, qty) in open_pos.items())
            total = cash + held
            for ticker, tr in entries[day]:
                if len(open_pos) >= slots or ticker in open_pos:
                    continue
                budget = min(total / slots, cash)
                if budget <= 0:
                    continue
                qty = budget / (tr.entry * (1 + commission))
                cash -= budget
                if tr.exit_date == day:
                    cash += qty * tr.exit * (1 - commission) if tr.side > 0 else qty * (2 * tr.entry - tr.exit) - qty * tr.exit * commission
                else:
                    open_pos[ticker] = (tr, qty)

        equity[k] = cash + sum(_value(tr, qty, close.at[day, t]) for t, (tr, qty) in open_pos.items())

    return pd.Series(equity, index=pd.DatetimeIndex(calendar))


def _value(tr, qty: float, price: float) -> float:
    return qty * price if tr.side > 0 else qty * (2 * tr.entry - price)


def equal_weight_benchmark(prices: dict[str, pd.DataFrame], start: pd.Timestamp, end: pd.Timestamp) -> pd.Series:
    """Buy & hold equipesato della stessa watchlist (ribilanciato a ogni barra)."""
    close = pd.DataFrame({t: df["close"] for t, df in prices.items()})
    close = close[(close.index >= start) & (close.index <= end)].ffill()
    rets = close.pct_change(fill_method=None).mean(axis=1, skipna=True).fillna(0.0)
    return (1 + rets).cumprod()


def stats(equity: pd.Series) -> dict:
    rets = equity.pct_change().dropna()
    per_year = len(rets) / max((equity.index[-1] - equity.index[0]).days / 365.25, 1e-9)
    vol = float(rets.std() * np.sqrt(per_year)) if len(rets) > 1 else float("nan")
    growth = cagr(equity)
    return {
        "cagr": growth,
        "max_dd": max_drawdown(equity),
        "vol": vol,
        "sharpe": float(rets.mean() * per_year / vol) if vol and vol > 0 else float("nan"),
        "total_return": float(equity.iloc[-1] / equity.iloc[0] - 1),
    }
