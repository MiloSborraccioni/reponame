"""Genera backtest/REPORT_INDICATORE.md: quanto valgono i segnali dell'indicatore
`pine/liquidity_zones_indicator.pine` sulla watchlist.

    python backtest/make_indicator_report.py

L'indicatore non apre operazioni, quindi qui non c'e' un conto economico: si
misura cosa fa il prezzo dopo un segnale rispetto a una barra qualsiasi.
"""

from __future__ import annotations

import argparse
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd

import data
import engine
import per_ticker_tuning
import zones
from make_report import PERIODS, STUDY_END, pct, prices, table
from universe import SVILUPPO, TUTTI, VERIFICA
from zones import ZoneParams

HERE = Path(__file__).resolve().parent
HORIZONS = {"1D": (5, 20, 60, 120, 250), "1W": (4, 13, 26, 52)}
MID_HORIZONS = {"1D": (5, 20, 60), "1W": (4, 13, 26)}
SHORT_HORIZONS = {"1D": (5, 20), "1W": (4, 13)}
DRAWDOWN_HORIZONS = {"1D": (20, 60), "1W": (4, 13)}
BARS_PER_YEAR = {"1D": 252, "1W": 52}
COST = 0.001  # per lato, nella simulazione "investito solo in trend rialzista"
P = ZoneParams()                      # l'indicatore: soglie tarate sugli ultimi anni del titolo
WHOLE = replace(P, window_years=0)    # soglie tarate su tutta la storia del titolo
GENERIC = ZoneParams(adaptive=False)  # soglie fisse uguali per tutti i titoli
WINDOWS = (("tutta la storia", WHOLE), ("ultimi 10 anni", replace(P, window_years=10)), ("**ultimi 5 anni**", P), ("ultimi 3 anni", replace(P, window_years=3)))
RECENT_PERIODS = (None, ("2006", "2015"), ("2016", "2026"), ("2021", "2026"))
EXTRA = ("ENR.DE",)   # titoli fuori dallo studio, solo nel dettaglio per titolo
GROUPS = (("Sviluppo", SVILUPPO), ("Verifica", VERIFICA))

# soglie della taratura spostate una alla volta
SENSITIVITY = (
    ("**Default**", P),
    ("Banda al 20° percentile", replace(P, band_quantile=0.20)),
    ("Banda al 50° percentile", replace(P, band_quantile=0.50)),
    ("Ribasso profondo dal 70° percentile", replace(P, dip_rank=0.70)),
    ("Ribasso profondo dal 90° percentile", replace(P, dip_rank=0.90)),
    ("Volatilità alta dal 40° percentile", replace(P, vol_rank=0.40)),
    ("Volatilità alta dal 60° percentile", replace(P, vol_rank=0.60)),
    ("Ribasso dal massimo di 10 barre", replace(P, dip_len=10)),
    ("Ribasso dal massimo di 40 barre", replace(P, dip_len=40)),
    ("Taratura dopo 100 barre", replace(P, min_samples=100)),
    ("Taratura dopo 500 barre", replace(P, min_samples=500)),
    ("Finestra di 3 anni", replace(P, window_years=3)),
    ("Finestra di 10 anni", replace(P, window_years=10)),
)

_cache: dict[tuple[str, str, ZoneParams], dict] = {}


def series(ticker: str, timeframe: str, end: pd.Timestamp, params: ZoneParams = P) -> dict:
    """Prezzi, zone e alcune condizioni di confronto per un titolo."""
    key = (ticker, timeframe, params)
    if key in _cache:
        return _cache[key]
    df = prices(ticker, timeframe, end)
    z = zones.compute_zones(df, params)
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
        "weak_buy": z["weak_buy"].to_numpy(),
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


def clustered_t(excess: np.ndarray, months: np.ndarray) -> float:
    """Significativita' della media: i segnali dello stesso mese non sono indipendenti."""
    clusters = pd.Series(excess - excess.mean()).groupby(months).sum()
    se = float(np.sqrt((clusters ** 2).sum())) / len(excess)
    return excess.mean() / se if se > 0 else float("nan")


def compare(tickers: list[str], timeframe: str, end: pd.Timestamp, horizon: int, event: str, baseline: str,
            period: tuple[str, str] | None = None, params: ZoneParams = P) -> dict:
    """Rendimento dopo `event` contro quello di una barra qualsiasi di tipo `baseline` dello stesso titolo."""
    after, excess, months, base_pos = [], [], [], []
    bars = 0
    for t in tickers:
        s = series(t, timeframe, end, params)
        fwd = forward(s, horizon)
        ok = ~np.isnan(fwd) & s["ready"] & in_period(s, period)
        bars += int(ok.sum())
        mask = ok & s[event]
        reference = fwd[ok & s[baseline]]
        if not mask.any() or len(reference) == 0:
            continue
        after.append(fwd[mask])
        excess.append(fwd[mask] - reference.mean())
        months.append(s["months"][mask])
        base_pos.append(np.full(int(mask.sum()), (reference > 0).mean()))
    if not after:
        return {"n": 0}
    after, excess, months, base_pos = (np.concatenate(x) for x in (after, excess, months, base_pos))
    return {
        "n": len(after), "mean": after.mean(), "base": after.mean() - excess.mean(), "excess": excess.mean(),
        "t": clustered_t(excess, months), "pos": (after > 0).mean(), "base_pos": base_pos.mean(),
        # segnali per titolo e per anno
        "per_year": len(after) / (bars / BARS_PER_YEAR[timeframe]),
    }


def compare_row(label: str, r: dict) -> list[str]:
    if r["n"] == 0:
        return [label, "0"] + ["n/d"] * 6
    return [label, str(r["n"]), pct(r["mean"], 2, True), pct(r["base"], 2, True), pct(r["excess"], 2, True),
            f"{r['t']:.1f}", pct(r["pos"]), pct(r["base_pos"])]


def rule_row(label: str, r: dict) -> list[str]:
    if r["n"] == 0:
        return [label, "0"] + ["n/d"] * 4
    return [label, str(r["n"]), f"{r['per_year']:.1f}", pct(r["excess"], 2, True), f"{r['t']:.1f}", pct(r["pos"])]


def tuning_rows(tickers: list[str], timeframe: str, end: pd.Timestamp, horizon: int) -> list[list[str]]:
    result = per_ticker_tuning.evaluate({t: prices(t, timeframe, end) for t in tickers}, horizon)
    return [
        [rule, str(len(excess)), pct(float(excess.mean()), 2, True), f"{clustered_t(excess, months):.1f}"]
        for rule, (excess, months) in result.items()
    ]


def sensitivity_rows(timeframe: str, end: pd.Timestamp, horizon: int) -> list[list[str]]:
    rows = []
    for label, params in SENSITIVITY:
        row = [label]
        for _, tickers in GROUPS:
            r = compare(tickers, timeframe, end, horizon, "buy", "ready", params=params)
            row += [str(r["n"]), pct(r["excess"], 2, True), f"{r['t']:.1f}"]
        rows.append(row)
    return rows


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
RULE_HEADER = ["", "Casi", "Per titolo all'anno", "Differenza", "t", "Positivi dopo"]


def build(end: pd.Timestamp) -> str:
    out: list[str] = []
    w = out.append

    w("# Liquidity Buy Zones: quanto valgono i segnali\n")
    if data.ADJUSTED:
        w(f"Generato da `backtest/make_indicator_report.py --adjusted`. Dati Yahoo Finance fino al {end.date()}, prezzi rettificati per gli split "
          "e per i dividendi (come il grafico TradingView con ADJ attiva). I rendimenti comprendono quindi i dividendi, sia dopo i segnali sia nel confronto.\n")
    else:
        w(f"Generato da `backtest/make_indicator_report.py`. Dati Yahoo Finance fino al {end.date()}, prezzi rettificati per gli split "
          "ma non per i dividendi (come il grafico TradingView con ADJ disattivato).\n")
    w("L'indicatore non apre operazioni. Qui si misura cosa fa il prezzo dopo un segnale, comprando all'apertura della barra successiva, "
      "rispetto a una barra qualsiasi **dello stesso titolo**. La colonna Differenza è la media di questi scarti, quindi un titolo che sale molto "
      "non gonfia il risultato. `t` è la significatività della differenza (errori raggruppati per mese): sopra 2 è difficile che sia un caso.\n")
    w(f"- **Titoli di sviluppo** ({len(SVILUPPO)}): {', '.join(SVILUPPO)}.")
    w(f"- **Titoli di verifica** ({len(VERIFICA)}): {', '.join(VERIFICA)}.\n")
    w("## Come l'indicatore si adatta al titolo\n")
    w(f"Le soglie sono calcolate barra per barra sugli ultimi {P.window_years:g} anni del titolo, usando solo le barre precedenti:\n")
    w(f"- **Ampiezza della banda**: il {P.band_quantile * 100:.0f}° percentile della distanza dall'EMA {P.trend_len} (in ATR) nelle barre passate chiuse sopra l'EMA.")
    w(f"- **Volatilità alta**: ATR in percentuale del prezzo sopra il {P.vol_rank * 100:.0f}° percentile della storia del titolo.")
    w(f"- **Ribasso profondo**: discesa dal massimo delle ultime {P.dip_len} barre (in ATR) oltre l'{P.dip_rank * 100:.0f}° percentile "
      "delle discese che il titolo ha fatto sopra l'EMA.")
    w(f"- Un candidato (presa di uno swing low con chiusura sopra la banda) diventa **BUY** se la volatilità è alta o il ribasso è profondo. "
      "Altrimenti è un segnale debole e viene scartato.")
    w(f"- Finché nella finestra non ci sono {P.min_samples} barre utili valgono soglie fisse: banda {GENERIC.band_atr:g} ATR, ribasso profondo da {P.dip_atr:g} ATR. "
      f"Su 1W cinque anni sono circa 260 barre, di cui solo una parte sopra l'EMA: lì banda e ribasso restano spesso sulle soglie fisse.\n")
    w("La versione generica usata come confronto ha la banda fissa a 2 ATR per tutti i titoli e nessun filtro: ogni candidato è un BUY.\n")
    w("## Avvertenze\n")
    w("- Swing a 5 barre ed EMA 200 sono stati scelti sui titoli di sviluppo. Le regole di taratura sono state scelte guardando entrambi i gruppi, "
      "quindi i titoli di verifica non sono un controllo indipendente: contano di più la tenuta nei diversi periodi (sezione 5) e la stabilità "
      "al variare delle soglie (sezione 9).")
    w("- La finestra di 5 anni è stata scelta fra quattro (tutta la storia, 10, 5, 3 anni) guardando i risultati dal 2016 in poi (sezione 3). "
      "Scegliere il migliore fra quattro gonfia un po' il risultato di quel periodo.")
    w("- Tutti i titoli esistono ancora oggi e molti sono stati scelti perché famosi (survivorship bias). Questo gonfia soprattutto i rendimenti "
      "a 6-12 mesi e il confronto con il buy & hold.\n")

    for timeframe in ("1D", "1W"):
        short, mid = SHORT_HORIZONS[timeframe], MID_HORIZONS[timeframe]
        w(f"\n## Timeframe {timeframe}\n")

        w("### 1. Dopo un BUY il prezzo sale più del solito?\n")
        w("Confronto con una barra qualsiasi dello stesso titolo.\n")
        for name, tickers in GROUPS:
            w(f"**{name}**\n")
            rows = [compare_row(f"{h} barre", compare(tickers, timeframe, end, h, "buy", "ready")) for h in HORIZONS[timeframe]]
            w(table(["Dopo"] + COMPARE_HEADER[1:], rows) + "\n")
        w("Stesso calcolo, ma il confronto è con le barre dello stesso titolo chiuse sopra la banda: così la differenza misura il ribasso sulla liquidità, "
          "non il semplice fatto di essere in un trend forte. Sugli orizzonti lunghi le finestre di segnali vicini si sovrappongono per molti mesi, "
          "quindi lì `t` sopravvaluta la significatività.\n")
        for name, tickers in GROUPS:
            w(f"**{name}**\n")
            rows = [compare_row(f"{h} barre", compare(tickers, timeframe, end, h, "buy", "above")) for h in HORIZONS[timeframe]]
            w(table(["Dopo"] + COMPARE_HEADER[1:], rows) + "\n")

        w("### 2. Tarare le soglie sul titolo serve?\n")
        w("Regole a confronto, ciascuna contro una barra qualsiasi dello stesso titolo. I segnali deboli sono i candidati che la versione tarata scarta.\n")
        for name, tickers in GROUPS:
            w(f"**{name}**\n")
            rows = []
            for h in mid:
                rows.append(rule_row(f"{h} barre, generico (banda 2 ATR, nessun filtro)", compare(tickers, timeframe, end, h, "buy", "ready", params=GENERIC)))
                rows.append(rule_row(f"{h} barre, tarato su tutta la storia del titolo", compare(tickers, timeframe, end, h, "buy", "ready", params=WHOLE)))
                rows.append(rule_row(f"{h} barre, **tarato sugli ultimi 5 anni: BUY**", compare(tickers, timeframe, end, h, "buy", "ready")))
                rows.append(rule_row(f"{h} barre, tarato sugli ultimi 5 anni: segnali deboli scartati", compare(tickers, timeframe, end, h, "weak_buy", "ready")))
            w(table(RULE_HEADER, rows) + "\n")

        w("### 3. Quanta storia usare per la taratura\n")
        w("I mercati cambiano: le soglie possono guardare tutta la storia del titolo o solo gli ultimi anni. BUY contro una barra qualsiasi dello stesso titolo "
          "nello stesso periodo. Tutti i titoli.\n")
        rows = []
        for h in (short[1], mid[2]):
            for period in RECENT_PERIODS:
                label = "tutto il periodo" if period is None else f"{period[0]}-{period[1]}"
                rows.append(rule_row(f"{h} barre, {label}, generico", compare(TUTTI, timeframe, end, h, "buy", "ready", period, GENERIC)))
                for name, params in WINDOWS:
                    rows.append(rule_row(f"{h} barre, {label}, {name}", compare(TUTTI, timeframe, end, h, "buy", "ready", period, params)))
        w(table(RULE_HEADER, rows) + "\n")
        w("Dal 2016 in poi, divisi per gruppo:\n")
        for name, tickers in GROUPS:
            w(f"**{name}**\n")
            rows = []
            for h in mid:
                for label, params in (("tutta la storia", WHOLE), ("**ultimi 5 anni**", P)):
                    rows.append(rule_row(f"{h} barre, {label}", compare(tickers, timeframe, end, h, "buy", "ready", ("2016", "2026"), params)))
            w(table(RULE_HEADER, rows) + "\n")

        w("### 4. Perché i BUY nascono solo sopra la banda\n")
        w("La stessa presa di liquidità sotto uno swing low, divisa per posizione della chiusura rispetto alla banda tarata. Confronto con una barra qualsiasi "
          "dello stesso titolo nella stessa posizione. Tutti i titoli.\n")
        rows = []
        for h in short:
            for label, key in (("sopra la banda (candidati BUY)", "above"), ("dentro la banda", "inside"), ("sotto l'EMA", "below")):
                rows.append(compare_row(f"{h} barre, chiusura {label}", compare(TUTTI, timeframe, end, h, f"take_low_{key}", key)))
        w(table(COMPARE_HEADER, rows) + "\n")

        w("### 5. Tenuta nel tempo (tutti i titoli)\n")
        w("Contro una barra qualsiasi dello stesso titolo nello stesso periodo.\n")
        rows = []
        for h in short:
            for period in PERIODS:
                label = f"{h} barre, {period[0]}-{period[1]}"
                rows.append(rule_row(f"{label}, generico", compare(TUTTI, timeframe, end, h, "buy", "ready", period, GENERIC)))
                rows.append(rule_row(f"{label}, **tarato sugli ultimi 5 anni**", compare(TUTTI, timeframe, end, h, "buy", "ready", period)))
        w(table(RULE_HEADER, rows) + "\n")

        w("### 6. Quanto può scendere ancora dopo un BUY\n")
        w("Punto più basso toccato nelle barre successive, rispetto al prezzo d'acquisto. Tutti i titoli.\n")
        w(table(["Barre", "", "Calo tipico (mediana)", "Un caso su dieci scende oltre", "Casi oltre -5%", "Casi oltre -10%"],
                drawdown_rows(TUTTI, timeframe, end)) + "\n")

        w("### 7. Il SELL (trend rotto)\n")
        w("Rendimento dopo un SELL rispetto a una barra qualsiasi dello stesso titolo. Il SELL arriva alla prima chiusura sotto l'EMA dopo un regime rialzista.\n")
        for name, tickers in GROUPS:
            w(f"**{name}**\n")
            rows = [compare_row(f"{h} barre", compare(tickers, timeframe, end, h, "sell", "ready")) for h in HORIZONS[timeframe]]
            w(table(["Dopo"] + COMPARE_HEADER[1:], rows) + "\n")
        w(f"Cosa sarebbe successo restando investiti solo mentre il regime è rialzista (dalla barra dopo il triangolo verde alla barra dopo il SELL), "
          f"con commissioni dello {COST * 100:.1f}% per lato. Valori mediani fra i titoli.\n")
        for name, tickers in GROUPS:
            w(f"**{name}**\n")
            w(table(["", "CAGR", "Max drawdown", "Cambi all'anno", "Tempo investito", "Titoli con drawdown minore", "Titoli con CAGR maggiore"],
                    timing_rows(tickers, timeframe, end)) + "\n")

        if timeframe == "1D":
            w("### 8. Scegliere i parametri titolo per titolo (prova scartata)\n")
            w(f"L'alternativa più ovvia per adattarsi al titolo: provare {len(per_ticker_tuning.GRID)} combinazioni di swing "
              f"({', '.join(map(str, per_ticker_tuning.SWINGS))}), EMA ({', '.join(map(str, per_ticker_tuning.TRENDS))}) e banda fissa "
              f"({', '.join(f'{b:g}' for b in per_ticker_tuning.BANDS)} ATR) e usare, barra per barra, quella che sul titolo ha reso di più fino a quel momento. "
              f"Contano solo i segnali con esito già noto; servono almeno {per_ticker_tuning.MIN_SIGNALS} segnali; le prime {per_ticker_tuning.WARMUP} barre non entrano nel conto. "
              "Codice in `backtest/per_ticker_tuning.py`.\n")
            for h in short:
                for name, tickers in GROUPS:
                    w(f"**{name}, {h} barre**\n")
                    w(table(["", "Casi", "Differenza", "t"], tuning_rows(tickers, timeframe, end, h)) + "\n")
            w("L'ultima riga sceglie la combinazione conoscendo già tutta la storia: è il numero che si vede ottimizzando gli input a mano sul grafico, "
              "e non è ottenibile in anticipo.\n")
        else:
            w("### 8. Scegliere i parametri titolo per titolo\n")
            w("Prova fatta solo su 1D: su 1W i segnali per titolo sono troppo pochi per scegliere fra combinazioni.\n")

        w("### 9. Stabilità al variare delle soglie di taratura\n")
        h = short[1]
        w(f"BUY contro una barra qualsiasi dello stesso titolo, {h} barre dopo. Una soglia spostata alla volta.\n")
        w(table(["", "Sviluppo: casi", "Differenza", "t", "Verifica: casi", "Differenza", "t"], sensitivity_rows(timeframe, end, h)) + "\n")

        w("### 10. Altre idee provate e scartate\n")
        w("Tutti i titoli. Confronto con una barra qualsiasi dello stesso titolo sopra l'EMA.\n")
        rows = []
        long_ = HORIZONS[timeframe][-1]
        for label, key in (
            ("Comprare il ritorno sulla banda EMA 12/21 in uptrend", "pullback_12_21"),
            ("Vendere quando viene preso uno swing high", "take_high_up"),
            ("Vendere quando il prezzo è molto sopra l'EMA (8 ATR o più)", "extended"),
        ):
            for horizon in (short[1], long_):
                rows.append(compare_row(f"{label}, {horizon} barre", compare(TUTTI, timeframe, end, horizon, key, "uptrend")))
        w(table(COMPARE_HEADER, rows) + "\n")
        w("Una regola di vendita utile dovrebbe avere una differenza chiaramente negativa.\n")

        w("### 11. Dettaglio per titolo\n")
        rows = []
        for t in TUTTI + list(EXTRA):
            s = series(t, timeframe, end)
            years = (s["df"].index[-1] - s["df"].index[0]).days / 365.25
            r = compare([t], timeframe, end, h, "buy", "ready")
            band_k = s["z"]["band_k"].iloc[-1]
            rows.append([f"{t} (fuori dallo studio)" if t in EXTRA else t, f"{band_k:.1f}" if s["z"]["calibrated"].iloc[-1] else f"{band_k:.1f} (fissa)", str(int(s["buy"].sum())),
                         f"{s['buy'].sum() / years:.1f}", str(int(s["weak_buy"].sum())), str(int(s["sell"].sum())),
                         pct(r["mean"], 2, True) if r["n"] else "n/d", pct(r["base"], 2, True) if r["n"] else "n/d"])
        w("La colonna della banda mostra l'ampiezza che l'indicatore usa oggi su ogni titolo. I titoli fuori dallo studio non entrano in nessuna delle tabelle precedenti.\n")
        w("<details><summary>Apri la tabella</summary>\n")
        w(table(["Titolo", "Banda oggi (ATR)", "BUY", "BUY all'anno", "Deboli scartati", "SELL", f"Rendimento medio {h} barre dopo un BUY",
                 f"Rendimento medio {h} barre di una barra qualsiasi"], rows))
        w("\n</details>\n")

    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--end", default=STUDY_END, help="ultima data inclusa nello studio (AAAA-MM-GG)")
    ap.add_argument("--adjusted", action="store_true", help="usa prezzi rettificati anche per i dividendi (grafico TradingView con ADJ attiva)")
    args = ap.parse_args()
    data.ADJUSTED = args.adjusted
    path = HERE / ("REPORT_INDICATORE_ADJ.md" if args.adjusted else "REPORT_INDICATORE.md")
    path.write_text(build(pd.Timestamp(args.end)) + "\n")
    print(f"Scritto {path}")


if __name__ == "__main__":
    main()
