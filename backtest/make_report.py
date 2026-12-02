"""Genera backtest/REPORT.md: lo studio completo della strategia sulla watchlist.

    python backtest/make_report.py

Richiede qualche minuto. I dati vengono scaricati da Yahoo Finance alla prima
esecuzione e poi letti dalla cache in backtest/.cache.
"""

from __future__ import annotations

import argparse
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd

import data
import engine
import portfolio
from engine import Params
from universe import SVILUPPO, TUTTI, VERIFICA

HERE = Path(__file__).resolve().parent
STUDY_END = "2026-11-30"
HORIZONS = (5, 10, 20)
PERIODS = (("1962", "1989"), ("1990", "1999"), ("2000", "2009"), ("2010", "2019"), ("2020", "2026"))

_prices: dict[tuple[str, str], pd.DataFrame] = {}


def prices(ticker: str, timeframe: str, end: pd.Timestamp) -> pd.DataFrame:
    key = (ticker, timeframe)
    if key not in _prices:
        df = data.load(ticker, timeframe)
        _prices[key] = df[df.index <= end]
    return _prices[key]


def variants(timeframe: str) -> list[tuple[str, Params]]:
    base = engine.default_params(timeframe)
    return [
        ("**Default**", base),
        ("Senza stop", replace(base, stop_atr=0.0)),
        ("Stop stretto (3 ATR)", replace(base, stop_atr=3.0)),
        ("+ sweep classico (chiusura oltre il livello)", replace(base, require_reclaim=True)),
        ("+ filtro volume", replace(base, use_volume=True)),
        ("Senza filtro di trend", replace(base, use_trend=False)),
        ("Uscita su rottura del trend invece che sulla liquidità", replace(base, exit_on_liquidity=False, exit_on_trend=True)),
        ("Long e short", replace(base, allow_short=True)),
        ("Solo short", replace(base, allow_long=False, allow_short=True)),
    ]


# --------------------------------------------------------------------------
# Tabelle
# --------------------------------------------------------------------------

def pct(x: float, digits: int = 1, sign: bool = False) -> str:
    if x != x:
        return "n/d"
    return f"{x * 100:+.{digits}f}%" if sign else f"{x * 100:.{digits}f}%"


def table(header: list[str], rows: list[list[str]]) -> str:
    out = ["| " + " | ".join(header) + " |", "|" + "|".join("---" if i == 0 else "---:" for i in range(len(header))) + "|"]
    out += ["| " + " | ".join(r) + " |" for r in rows]
    return "\n".join(out)


def pooled(tickers: list[str], p: Params, timeframe: str, end: pd.Timestamp, start: pd.Timestamp | None = None, stop: pd.Timestamp | None = None) -> dict:
    """Statistiche sulle operazioni di tutti i titoli messe insieme + mediane per titolo."""
    rets, bars, per_ticker = [], [], []
    for t in tickers:
        df = prices(t, timeframe, end)
        window = df[(df.index >= (start or df.index[0])) & (df.index <= (stop or df.index[-1]))]
        if len(window) < (52 if timeframe == "1W" else 250):
            continue   # titolo non ancora quotato (o quasi) nel periodo
        res = engine.backtest(df, p, start=start, end=stop)
        rets += [x.ret for x in res.trades]
        bars += [x.bars for x in res.trades]
        s = engine.summarize(res, df, start=start, end=stop)
        s["ticker"] = t
        per_ticker.append(s)
    r = np.array(rets)
    d = pd.DataFrame(per_ticker).set_index("ticker")
    loss = -r[r <= 0].sum()
    return {
        "tickers": len(d),
        "trades": len(r),
        "win_rate": float((r > 0).mean()) if len(r) else float("nan"),
        "profit_factor": float(r[r > 0].sum() / loss) if loss > 0 else float("nan"),
        "avg_trade": float(r.mean()) if len(r) else float("nan"),
        "avg_bars": float(np.mean(bars)) if bars else float("nan"),
        "cagr": float(d["cagr"].median()),
        "max_dd": float(d["max_dd"].median()),
        "exposure": float(d["exposure"].mean()),
        "bh_cagr": float(d["bh_cagr"].median()),
        "bh_max_dd": float(d["bh_max_dd"].median()),
        "profitable": float((d["total_return"] > 0).mean()),
        "per_ticker": d,
    }


POOLED_HEADER = ["Variante", "Operazioni", "In utile", "Profit factor", "Media/op.", "Barre/op.", "CAGR mediano", "Max DD mediano", "Tempo a mercato", "Titoli in utile"]


def pooled_row(label: str, s: dict) -> list[str]:
    return [
        label, str(s["trades"]), pct(s["win_rate"]), f"{s['profit_factor']:.2f}", pct(s["avg_trade"], 2, True),
        f"{s['avg_bars']:.0f}", pct(s["cagr"], 2), pct(s["max_dd"], 0), pct(s["exposure"], 0), pct(s["profitable"], 0),
    ]


# --------------------------------------------------------------------------
# Event study: cosa succede dopo un segnale, rispetto a un giorno qualsiasi
# --------------------------------------------------------------------------

def event_study(tickers: list[str], p: Params, timeframe: str, end: pd.Timestamp) -> list[list[str]]:
    rows = []
    for h in HORIZONS:
        ev, ev_month, base = [], [], []
        for t in tickers:
            df = prices(t, timeframe, end)
            sig = engine.compute_signals(df, p)
            o, c = df["open"].to_numpy(), df["close"].to_numpy()
            n = len(df)
            fwd = np.full(n, np.nan)
            # ingresso all'apertura successiva, uscita alla chiusura h barre dopo
            fwd[: n - h - 1] = c[h + 1:] / o[1: n - h] - 1
            ok = ~np.isnan(fwd) & ~np.isnan(sig["trend"].to_numpy())
            uptrend = ok & (c > sig["trend"].to_numpy())
            mask = ok & sig["long_sig"].to_numpy()
            ev += list(fwd[mask])
            ev_month += list(df.index[mask].to_period("M").astype(str))
            base += list(fwd[uptrend])
        ev, base = np.array(ev), np.array(base)
        excess = ev - base.mean()
        # errore standard robusto: i segnali dello stesso mese non sono indipendenti
        clusters = pd.Series(excess - excess.mean()).groupby(ev_month).sum()
        se = float(np.sqrt((clusters ** 2).sum())) / len(ev)
        rows.append([
            str(h), str(len(ev)), pct(ev.mean(), 2, True), pct(base.mean(), 2, True), pct(excess.mean(), 2, True),
            f"{excess.mean() / se:.1f}", pct((ev > 0).mean()), pct((base > 0).mean()),
        ])
    return rows


EVENT_HEADER = ["Barre dopo l'ingresso", "Segnali", "Rendimento medio dopo il segnale", "Rendimento medio di una barra qualsiasi in uptrend", "Differenza", "t", "Positivi dopo il segnale", "Positivi in generale"]


# --------------------------------------------------------------------------
# Report
# --------------------------------------------------------------------------

def build(end: pd.Timestamp) -> str:
    out: list[str] = []
    w = out.append

    w("# Liquidity Dip Buyer: risultati dei backtest\n")
    w(f"Generato da `backtest/make_report.py`. Dati Yahoo Finance fino al {end.date()}, prezzi rettificati per gli split ma non per i dividendi "
      "(come il grafico TradingView con ADJ disattivato). Commissioni 0,1% per lato, nessuno slippage, 100% del capitale per operazione, nessuna leva.\n")
    w(f"- **Titoli di sviluppo** ({len(SVILUPPO)}): {', '.join(SVILUPPO)}. Regole e parametri sono stati scelti guardando solo questi.")
    w(f"- **Titoli di verifica** ({len(VERIFICA)}): {', '.join(VERIFICA)}. Usati solo per controllare che i risultati reggano su titoli mai visti.\n")
    w("Tutti i titoli esistono ancora oggi e molti sono stati scelti perché famosi: è un campione favorevole (survivorship bias). "
      "I confronti con il buy & hold vanno letti sapendo che su titoli falliti o delistati il quadro sarebbe peggiore per entrambi.\n")

    for timeframe in ("1D", "1W"):
        p = engine.default_params(timeframe)
        w(f"\n## Timeframe {timeframe}\n")
        w(f"Parametri di default: swing {p.swing_len} barre, EMA {p.trend_len}, stop {p.stop_atr:g} ATR, uscita sulla liquidità opposta, solo long.\n")

        w("### 1. Il segnale d'acquisto ha un vantaggio statistico?\n")
        w("Rendimento ottenuto comprando all'apertura successiva al segnale e tenendo per N barre, confrontato con quello di una barra qualsiasi "
          "in cui il titolo è sopra l'EMA di trend. `t` è la significatività della differenza (errori raggruppati per mese; sopra 2 è difficile che sia un caso).\n")
        for name, tick in (("Sviluppo", SVILUPPO), ("Verifica", VERIFICA)):
            w(f"**{name}**\n")
            w(table(EVENT_HEADER, event_study(tick, p, timeframe, end)) + "\n")

        w("### 2. Strategia completa e varianti\n")
        w("Statistiche su tutte le operazioni di tutti i titoli. CAGR e drawdown sono la mediana fra i titoli, ognuno operato da solo con tutto il capitale. "
          "`Titoli in utile` è la quota di titoli su cui la strategia chiude in guadagno.\n")
        for name, tick in (("Sviluppo", SVILUPPO), ("Verifica", VERIFICA)):
            rows = []
            for label, vp in variants(timeframe):
                s = pooled(tick, vp, timeframe, end)
                rows.append(pooled_row(label, s))
                if label == "**Default**":
                    bh = (s["bh_cagr"], s["bh_max_dd"])
            w(f"**{name}** (buy & hold degli stessi titoli: CAGR mediano {pct(bh[0], 2)}, max drawdown mediano {pct(bh[1], 0)})\n")
            w(table(POOLED_HEADER, rows) + "\n")

        w("### 3. Stabilità nel tempo (default, tutti i titoli)\n")
        rows = []
        for a, b in PERIODS:
            s = pooled(TUTTI, p, timeframe, end, start=pd.Timestamp(f"{a}-01-01"), stop=min(pd.Timestamp(f"{b}-12-31"), end))
            rows.append([f"{a}-{b}", str(s["tickers"]), str(s["trades"]), pct(s["win_rate"]), f"{s['profit_factor']:.2f}", pct(s["avg_trade"], 2, True),
                         pct(s["cagr"], 2), pct(s["max_dd"], 0), pct(s["bh_cagr"], 2), pct(s["bh_max_dd"], 0)])
        w(table(["Periodo", "Titoli", "Operazioni", "In utile", "Profit factor", "Media/op.", "CAGR mediano", "Max DD mediano", "B&H CAGR mediano", "B&H max DD mediano"], rows) + "\n")

        w("### 4. Portafoglio: seguire i segnali su tutta la watchlist\n")
        start = pd.Timestamp("1995-01-01")
        w(f"Dal {start.date()} al {end.date()}, capitale diviso in N posizioni di pari peso; ogni segnale occupa uno slot libero, altrimenti viene saltato. "
          "La liquidità non investita rende zero.\n")
        px = {t: prices(t, timeframe, end) for t in TUTTI}
        results = {t: engine.backtest(px[t], p) for t in TUTTI}
        rows = []
        for slots in (5, 10, 20):
            s = portfolio.stats(portfolio.simulate(results, px, slots, start, end))
            rows.append([f"Strategia, {slots} posizioni", pct(s["cagr"], 2), pct(s["max_dd"], 0), pct(s["vol"], 0), f"{s['sharpe']:.2f}"])
        s = portfolio.stats(portfolio.equal_weight_benchmark(px, start, end))
        rows.append(["Buy & hold equipesato della watchlist", pct(s["cagr"], 2), pct(s["max_dd"], 0), pct(s["vol"], 0), f"{s['sharpe']:.2f}"])
        spy = px["SPY"]["close"]
        spy = spy[spy.index >= start]
        s = portfolio.stats(spy / spy.iloc[0])
        rows.append(["Buy & hold SPY", pct(s["cagr"], 2), pct(s["max_dd"], 0), pct(s["vol"], 0), f"{s['sharpe']:.2f}"])
        w(table(["", "CAGR", "Max drawdown", "Volatilità annua", "Sharpe (tasso 0)"], rows) + "\n")
        w("Il buy & hold equipesato è gonfiato dal senno di poi: la watchlist contiene i grandi vincitori degli ultimi trent'anni.\n")

        w("### 5. Dettaglio per titolo (default, tutta la storia disponibile)\n")
        d = pooled(TUTTI, p, timeframe, end)["per_ticker"]
        d.round(4).to_csv(HERE / "results" / f"per_ticker_{timeframe}.csv")
        rows = [[t, str(int(r.trades)), pct(r.win_rate), f"{r.profit_factor:.2f}", pct(r.avg_trade, 2, True), pct(r.cagr, 2), pct(r.max_dd, 0),
                 pct(r.exposure, 0), pct(r.bh_cagr, 2), pct(r.bh_max_dd, 0)] for t, r in d.iterrows()]
        w("<details><summary>Apri la tabella</summary>\n")
        w(table(["Titolo", "Operazioni", "In utile", "Profit factor", "Media/op.", "CAGR", "Max DD", "Tempo a mercato", "B&H CAGR", "B&H max DD"], rows))
        w("\n</details>\n")

    return "\n".join(out) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--end", default=STUDY_END, help="ultima data considerata (AAAA-MM-GG)")
    args = ap.parse_args()
    (HERE / "results").mkdir(exist_ok=True)
    report = build(pd.Timestamp(args.end))
    (HERE / "REPORT.md").write_text(report, encoding="utf-8")
    print(f"Scritto {HERE / 'REPORT.md'}")


if __name__ == "__main__":
    main()
