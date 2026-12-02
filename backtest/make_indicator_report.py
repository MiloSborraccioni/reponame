"""Genera backtest/REPORT_INDICATORE.md: quanto valgono i segnali dell'indicatore
`pine/liquidity_zones_indicator.pine` sulla watchlist.

    python backtest/make_indicator_report.py

L'indicatore non apre operazioni, quindi qui non c'e' un conto economico: si
misura cosa fa il prezzo dopo un segnale rispetto a una barra qualsiasi.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd

import engine
import zones
from make_report import PERIODS, STUDY_END, pct, prices, table
from universe import SVILUPPO, TUTTI, VERIFICA
from zones import ZoneParams

HERE = Path(__file__).resolve().parent
HORIZONS = {"1D": (5, 20, 60, 120, 250), "1W": (4, 13, 26, 52)}
SHORT_HORIZONS = {"1D": (5, 20), "1W": (4, 13)}
DRAWDOWN_HORIZONS = {"1D": (20, 60), "1W": (4, 13)}
COST = 0.001  # per lato, nella simulazione "investito solo in trend rialzista"
P = ZoneParams()

_cache: dict[tuple[str, str], dict] = {}


def series(ticker: str, timeframe: str, end: pd.Timestamp) -> dict:
    """Prezzi, zone e alcune condizioni di confronto per un titolo."""
    key = (ticker, timeframe)
    if key in _cache:
        return _cache[key]
    df = prices(ticker, timeframe, end)
    z = zones.compute_zones(df, P)
    o, l, c = (df[k].to_numpy(float) for k in ("open", "low", "close"))
    band_lo, band_hi, atr = z["band_lo"].to_numpy(), z["band_hi"].to_numpy(), z["atr"].to_numpy()
    ready = ~np.isnan(band_hi)
    zone = z["zone"].to_numpy()
    fast, slow = engine.ema(c, 12), engine.ema(c, 21)
    take_low, take_high = z["take_low"].to_numpy(), z["take_high"].to_numpy()
    above, inside, below = ready & (zone == 1), ready & (zone == 0), ready & (zone == -1)
    uptrend = ready & (c > band_lo)
    out = {
        "df": df, "z": z, "o": o, "l": l, "c": c, "ready": ready,
        "months": df.index.to_period("M").astype(str).to_numpy(),
        "above": above, "inside": inside, "below": below, "uptrend": uptrend,
        "buy": z["buy"].to_numpy(),
        "sell": z["sell"].to_numpy(),
        # la stessa presa di liquidita' nelle tre posizioni rispetto alla banda
        "take_low_above": take_low & above,
        "take_low_inside": take_low & inside,
        "take_low_below": take_low & below,
        # condizioni provate e scartate
        "pullback_12_21": uptrend & (l <= np.maximum(fast, slow)),
        "take_high_up": take_high & uptrend,
        "extended": ready & ((c - band_lo) / atr >= 8),
    }
    _cache[key] = out
    return out


def forward(s: dict, horizon: int) -> np.ndarray:
    """Rendimento comprando all'apertura successiva e tenendo `horizon` barre."""
    n = len(s["c"])
    out = np.full(n, np.nan)
    if n > horizon + 1:
        out[: n - horizon - 1] = s["c"][horizon + 1:] / s["o"][1: n - horizon] - 1
    return out


def worst_drop(s: dict, horizon: int) -> np.ndarray:
    """Minimo toccato nelle `horizon` barre dopo l'ingresso, rispetto al prezzo d'ingresso."""
    n = len(s["c"])
    out = np.full(n, np.nan)
    if n > horizon + 1:
        lows = pd.Series(s["l"]).rolling(horizon).min().to_numpy()   # minimo delle barre [i-horizon+1, i]
        out[: n - horizon - 1] = lows[horizon: n - 1] / s["o"][1: n - horizon] - 1
    return out


def in_period(s: dict, period: tuple[str, str] | None) -> np.ndarray:
    if period is None:
        return np.ones(len(s["c"]), bool)
    idx = s["df"].index
    return (idx >= period[0]) & (idx <= period[1] + "-12-31")


def compare(tickers: list[str], timeframe: str, end: pd.Timestamp, horizon: int, event: str, baseline: str,
            period: tuple[str, str] | None = None) -> dict:
    """Rendimento dopo `event` contro quello dopo una barra qualsiasi di tipo `baseline`."""
    ev, months, base, everything = [], [], [], []
    for t in tickers:
        s = series(t, timeframe, end)
        fwd = forward(s, horizon)
        ok = ~np.isnan(fwd) & s["ready"] & in_period(s, period)
        mask = ok & s[event]
        ev.append(fwd[mask])
        months.append(s["months"][mask])
        base.append(fwd[ok & s[baseline]])
        everything.append(fwd[ok])
    ev, months, base, everything = (np.concatenate(x) for x in (ev, months, base, everything))
    if len(ev) == 0:
        return {"n": 0}
    excess = ev - base.mean()
    # errore standard robusto: i segnali dello stesso mese non sono indipendenti
    clusters = pd.Series(excess - excess.mean()).groupby(months).sum()
    se = float(np.sqrt((clusters ** 2).sum())) / len(ev)
    return {
        "n": len(ev), "mean": ev.mean(), "base": base.mean(), "all": everything.mean(), "excess": excess.mean(),
        "t": excess.mean() / se if se > 0 else float("nan"), "pos": (ev > 0).mean(), "base_pos": (base > 0).mean(),
    }


def compare_row(label: str, r: dict) -> list[str]:
    if r["n"] == 0:
        return [label, "0"] + ["n/d"] * 6
    return [label, str(r["n"]), pct(r["mean"], 2, True), pct(r["base"], 2, True), pct(r["excess"], 2, True),
            f"{r['t']:.1f}", pct(r["pos"]), pct(r["base_pos"])]


def drawdown_rows(tickers: list[str], timeframe: str, end: pd.Timestamp) -> list[list[str]]:
    rows = []
    for horizon in DRAWDOWN_HORIZONS[timeframe]:
        for label, key in (("dopo un BUY", "buy"), ("dopo una barra qualsiasi sopra la banda", "above")):
            drops = []
            for t in tickers:
                s = series(t, timeframe, end)
                d = worst_drop(s, horizon)
                drops.append(d[~np.isnan(d) & s[key]])
            d = np.concatenate(drops)
            rows.append([str(horizon), label, pct(float(np.median(d)), 1, True), pct(float(np.quantile(d, 0.1)), 1, True),
                         pct(float((d < -0.05).mean())), pct(float((d < -0.10).mean()))])
    return rows


def timing_rows(tickers: list[str], timeframe: str, end: pd.Timestamp) -> list[list[str]]:
    """Buy & hold contro restare investiti solo mentre il regime e' rialzista."""
    hold, timed = [], []
    for t in tickers:
        s = series(t, timeframe, end)
        o, c = s["o"], s["c"]
        start = int(np.argmax(s["ready"]))
        if not s["ready"].any() or len(c) - start < 60:
            continue
        years = (s["df"].index[-1] - s["df"].index[start]).days / 365.25
        # il regime si conosce alla chiusura: si entra o si esce all'apertura successiva
        bullish = s["z"]["regime"].to_numpy() == 1
        pos = np.r_[False, bullish[:-1]]
        equity = np.ones(len(c))
        value, switches = 1.0, 0
        for i in range(start + 1, len(c)):
            if pos[i] and pos[i - 1]:
                value *= c[i] / c[i - 1]
            elif pos[i]:
                value *= c[i] / o[i] * (1 - COST)
                switches += 1
            elif pos[i - 1]:
                value *= o[i] / c[i - 1] * (1 - COST)
                switches += 1
            equity[i] = value

        def stats(eq: np.ndarray) -> tuple[float, float]:
            eq = eq[start:]
            return (eq[-1] / eq[0]) ** (1 / years) - 1, float((eq / np.maximum.accumulate(eq) - 1).min())

        hold.append((*stats(c / c[start]), 0.0, 1.0))
        timed.append((*stats(equity), switches / years, float(pos[start:].mean())))
    hold, timed = np.array(hold), np.array(timed)
    rows = []
    for label, v in (("Buy & hold", hold), ("Investito solo in regime rialzista", timed)):
        rows.append([
            label, pct(float(np.median(v[:, 0])), 2), pct(float(np.median(v[:, 1])), 0), f"{np.median(v[:, 2]):.1f}", pct(float(np.median(v[:, 3])), 0),
            "" if v is hold else pct(float((timed[:, 1] > hold[:, 1]).mean()), 0),
            "" if v is hold else pct(float((timed[:, 0] > hold[:, 0]).mean()), 0),
        ])
    return rows


COMPARE_HEADER = ["", "Casi", "Rendimento medio dopo", "Rendimento medio di confronto", "Differenza", "t", "Positivi dopo", "Positivi di confronto"]


def build(end: pd.Timestamp) -> str:
    out: list[str] = []
    w = out.append

    w("# Liquidity Buy Zones: quanto valgono i segnali\n")
    w(f"Generato da `backtest/make_indicator_report.py`. Dati Yahoo Finance fino al {end.date()}, prezzi rettificati per gli split "
      "ma non per i dividendi (come il grafico TradingView con ADJ disattivato).\n")
    w("L'indicatore non apre operazioni. Qui si misura cosa fa il prezzo dopo un segnale, comprando all'apertura della barra successiva, "
      "rispetto a una barra qualsiasi. `t` è la significatività della differenza (errori raggruppati per mese): sopra 2 è difficile che sia un caso.\n")
    w(f"- **Titoli di sviluppo** ({len(SVILUPPO)}): {', '.join(SVILUPPO)}.")
    w(f"- **Titoli di verifica** ({len(VERIFICA)}): {', '.join(VERIFICA)}.\n")
    w("Le regole di base (swing a 5 barre, EMA 200) sono state scelte sui titoli di sviluppo. L'ampiezza della banda (2 ATR) è stata scelta "
      "guardando entrambi i gruppi, quindi per quel parametro i titoli di verifica non sono un controllo indipendente: conta di più la tenuta nei diversi periodi.\n")
    w("Tutti i titoli esistono ancora oggi e molti sono stati scelti perché famosi (survivorship bias). Questo gonfia soprattutto i rendimenti a 6-12 mesi "
      "e il confronto con il buy & hold.\n")

    for timeframe in ("1D", "1W"):
        w(f"\n## Timeframe {timeframe}\n")
        w(f"Parametri di default: swing {P.swing_len} barre, EMA {P.trend_len}, banda da EMA a EMA + {P.band_atr:g} ATR.\n")

        w("### 1. Dopo un BUY il prezzo sale più del solito?\n")
        w("Confronto con una barra qualsiasi in cui il prezzo chiude sopra la banda: così la differenza misura il ribasso sulla liquidità, "
          "non il semplice fatto di essere in un trend forte.\n")
        for name, tickers in (("Sviluppo", SVILUPPO), ("Verifica", VERIFICA)):
            w(f"**{name}**\n")
            rows = [compare_row(f"{h} barre", compare(tickers, timeframe, end, h, "buy", "above")) for h in HORIZONS[timeframe]]
            w(table(["Dopo"] + COMPARE_HEADER[1:], rows) + "\n")

        w("### 2. Perché i BUY nascono solo sopra la banda\n")
        w("La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda. Confronto con una barra qualsiasi "
          "nella stessa posizione. Tutti i titoli.\n")
        rows = []
        for h in SHORT_HORIZONS[timeframe]:
            for label, key in (("sopra la banda (BUY)", "above"), ("dentro la banda", "inside"), ("sotto l'EMA", "below")):
                rows.append(compare_row(f"{h} barre, chiusura {label}", compare(TUTTI, timeframe, end, h, f"take_low_{key}", key)))
        w(table(COMPARE_HEADER, rows) + "\n")

        w("### 3. Tenuta nel tempo dei BUY (tutti i titoli)\n")
        rows = []
        for h in SHORT_HORIZONS[timeframe]:
            for period in PERIODS:
                rows.append(compare_row(f"{h} barre, {period[0]}-{period[1]}", compare(TUTTI, timeframe, end, h, "buy", "above", period)))
        w(table(COMPARE_HEADER, rows) + "\n")

        w("### 4. Quanto può scendere ancora dopo un BUY\n")
        w("Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.\n")
        w(table(["Barre", "", "Calo tipico (mediana)", "Un caso su dieci scende oltre", "Casi oltre -5%", "Casi oltre -10%"],
                drawdown_rows(TUTTI, timeframe, end)) + "\n")

        w("### 5. Il SELL (trend rotto)\n")
        w("Rendimento dopo un SELL rispetto a una barra qualsiasi. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.\n")
        for name, tickers in (("Sviluppo", SVILUPPO), ("Verifica", VERIFICA)):
            w(f"**{name}**\n")
            rows = [compare_row(f"{h} barre", compare(tickers, timeframe, end, h, "sell", "ready")) for h in HORIZONS[timeframe]]
            w(table(["Dopo"] + COMPARE_HEADER[1:], rows) + "\n")
        w(f"Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), "
          f"con commissioni dello {COST * 100:.1f}% per lato. Valori mediani fra i titoli.\n")
        for name, tickers in (("Sviluppo", SVILUPPO), ("Verifica", VERIFICA)):
            w(f"**{name}**\n")
            w(table(["", "CAGR", "Max drawdown", "Cambi all'anno", "Tempo investito", "Titoli con drawdown minore", "Titoli con CAGR maggiore"],
                    timing_rows(tickers, timeframe, end)) + "\n")

        w("### 6. Idee provate e scartate\n")
        w("Tutti i titoli. Confronto con una barra qualsiasi sopra l'EMA.\n")
        rows = []
        short, long_ = SHORT_HORIZONS[timeframe][1], HORIZONS[timeframe][-1]
        for label, key in (
            ("Comprare il ritorno sulla banda EMA 12/21 in uptrend", "pullback_12_21"),
            ("Vendere quando viene preso uno swing high", "take_high_up"),
            ("Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più)", "extended"),
        ):
            for h in (short, long_):
                rows.append(compare_row(f"{label}, {h} barre", compare(TUTTI, timeframe, end, h, key, "uptrend")))
        w(table(COMPARE_HEADER, rows) + "\n")
        w("Per le due regole di vendita un segnale utile dovrebbe avere una differenza negativa: non ce l'ha.\n")

        w("### 7. Dettaglio per titolo\n")
        h = SHORT_HORIZONS[timeframe][1]
        rows = []
        for t in TUTTI:
            s = series(t, timeframe, end)
            years = (s["df"].index[-1] - s["df"].index[0]).days / 365.25
            r = compare([t], timeframe, end, h, "buy", "above")
            rows.append([t, str(int(s["buy"].sum())), f"{s['buy'].sum() / years:.1f}", str(int(s["sell"].sum())),
                         pct(r["mean"], 2, True) if r["n"] else "n/d", pct(r["base"], 2, True) if r["n"] else "n/d"])
        w("<details><summary>Apri la tabella</summary>\n")
        w(table(["Titolo", "BUY", "BUY all'anno", "SELL", f"Rendimento medio {h} barre dopo un BUY", f"Rendimento medio {h} barre sopra la banda"], rows))
        w("\n</details>\n")

    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--end", default=STUDY_END, help="ultima data inclusa nello studio (AAAA-MM-GG)")
    args = ap.parse_args()
    path = HERE / "REPORT_INDICATORE.md"
    path.write_text(build(pd.Timestamp(args.end)) + "\n")
    print(f"Scritto {path}")


if __name__ == "__main__":
    main()
