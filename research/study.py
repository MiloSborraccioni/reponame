"""Misura la regola di ingresso sui vari campioni e scrive le tabelle del report.

    python research/study.py            # stampa le tabelle (markdown)
    python research/study.py --write    # le scrive in research/RISULTATI.md

Richiede il pannello (python research/panel.py) e, per la sezione sulla
robustezza, quello a prezzi non rettificati (python research/panel.py --unadjusted).
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

import panel as panel_module
import rule
from stats import DESIGN, EU, TEST, US, VALIDATION, Panel, excess, pct

OUTPUT = Path(__file__).resolve().parent / "RISULTATI.md"
EPISODE_PAUSE = 10  # un nuovo episodio comincia dopo almeno 10 barre senza segnali
MIN_PAST_SIGNALS = 10  # segnali precedenti sullo stesso titolo richiesti per parlare di "storico"
KNOWN_AFTER_DAYS = 30  # giorni di calendario dopo i quali l'esito a 20 barre di un segnale e' noto


def it(text: str) -> str:
    """Numero scritto all'italiana: virgola per i decimali."""
    return text.replace(".", ",")


def count(n: int) -> str:
    return f"{int(n):,}".replace(",", ".")


def per(x: float) -> str:
    return it(pct(x))


def share(x: float) -> str:
    return "n/d" if not np.isfinite(x) else f"{x * 100:.0f}%"


class Study:
    def __init__(self, panel: Panel):
        self.p = p = panel
        self.c = rule.conditions(p)
        self.a, self.b = rule.grades(p)
        self.trend = self.c["trend"]
        self.all = np.ones(p.size, bool)
        early, late = p.period(2000, 2019), p.period(2020, 2026)
        self.cells = {
            "Progetto (2000-2019)": (p.group == DESIGN) & early,
            "Validazione (2000-2019)": (p.group == VALIDATION) & early,
            "Test, titoli mai visti (2000-2019)": (p.group == TEST) & early,
            "Anni mai visti, tutti i titoli (2020-2026)": late,
            "Anni e titoli mai visti (2020-2026)": (p.group == TEST) & late,
        }
        self.design = self.cells["Progetto (2000-2019)"]

    # ── misure ──
    def flag(self, name: str, threshold: float | None = None) -> np.ndarray:
        """Esito si/no (1/0), mancante dove l'esito non e' noto."""
        values = np.asarray(self.p[name], dtype=np.float64)
        if threshold is None:
            hit = values > 0.0
        else:
            hit = values <= -threshold * np.asarray(self.p["atrp"], dtype=np.float64)
        return np.where(np.isfinite(values), hit.astype(float), np.nan)

    def measure(self, signal: np.ndarray, cell: np.ndarray, base: np.ndarray | None = None) -> dict:
        p = self.p
        base = (self.trend if base is None else base) & cell
        signal = signal & cell
        fwd20 = excess(p, np.asarray(p["fwd20"], dtype=np.float64), signal, base, 20)
        fwd60 = excess(p, np.asarray(p["fwd60"], dtype=np.float64), signal, base, 60)
        win = excess(p, self.flag("fwd20"), signal, base, 20)
        stop = excess(p, self.flag("mae20", rule.STOP_ATR), signal, base, 20)
        trade = excess(p, np.asarray(p["fix3_20_ret"], dtype=np.float64), signal, base, 20)
        r_multiple = excess(p, np.asarray(p["fix3_20_r"], dtype=np.float64), signal, base, 20)
        return {"n": int(signal.sum()), "per_year": float(signal.sum() / max(cell.sum(), 1) * 252),
                "fwd20": fwd20, "fwd60": fwd60, "win": win, "stop": stop, "trade": trade, "r": r_multiple}

    def first_bars(self, signal: np.ndarray) -> np.ndarray:
        """Prima barra di ogni episodio: nessun segnale sullo stesso titolo nelle barre precedenti."""
        p = self.p
        position = np.arange(p.size)
        last = np.maximum.accumulate(np.where(signal, position, -1))
        previous = np.concatenate(([-1], last[:-1]))
        gap = np.full(p.size, np.inf)
        known = previous >= 0
        same = np.zeros(p.size, bool)
        same[known] = p.ticker[previous[known]] == p.ticker[known]
        gap[same] = position[same] - previous[same]
        return signal & (gap > EPISODE_PAUSE)

    # ── tabelle ──
    @staticmethod
    def header(first: str) -> list[str]:
        return [
            f"| {first} | Segnali | Per titolo e anno | Dopo 20 barre | Barra qualsiasi in trend | Differenza (t) | In guadagno dopo 20 barre | Tocca lo stop entro 20 barre | Con stop: rendimento medio | Con stop: R medio |",
            "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
        ]

    @staticmethod
    def row(label: str, m: dict) -> str:
        t = m["fwd20"]["t"]
        return (f"| {label} | {count(m['n'])} | {it(format(m['per_year'], '.1f'))} | {per(m['fwd20']['after'])} | {per(m['fwd20']['typical'])} "
                f"| {per(m['fwd20']['diff'])} ({it(format(t, '.1f'))}) | {share(m['win']['after'])} (contro {share(m['win']['typical'])}) "
                f"| {share(m['stop']['after'])} (contro {share(m['stop']['typical'])}) "
                f"| {per(m['trade']['after'])} (contro {per(m['trade']['typical'])}) "
                f"| {it(format(m['r']['after'], '+.2f'))} (contro {it(format(m['r']['typical'], '+.2f'))}) |")

    def table(self, rows: list[tuple[str, np.ndarray, np.ndarray]], first: str = "Campione", base: np.ndarray | None = None) -> list[str]:
        return self.header(first) + [self.row(label, self.measure(signal, cell, base)) for label, signal, cell in rows]

    def samples(self) -> list[str]:
        out = ["### Grado A", ""] + self.table([(name, self.a, cell) for name, cell in self.cells.items()])
        out += ["", "### Grado B", ""] + self.table([(name, self.b, cell) for name, cell in self.cells.items()])
        return out

    def classes(self) -> list[str]:
        c, lines = self.c, []
        zone = self.trend & c["zone"]
        rows = [
            ("Grado A", self.a),
            ("Grado B", self.b),
            ("Zona, indice in calo, meno di due conferme", zone & c["market_dip"] & ~self.a & ~self.b),
            ("Zona, ma l'indice non e' in calo", zone & ~c["market_dip"]),
            ("Trend, fuori dalla zona", self.trend & ~c["zone"]),
            ("Prezzo tirato (oltre 2 ATR sopra la EMA 20)", self.trend & c["extended"]),
        ]
        for title, cell in (("2000-2019, tutti i titoli", self.p.period(2000, 2019)), ("2020-2026, tutti i titoli", self.p.period(2020, 2026))):
            lines += [f"### {title}", ""] + self.table([(label, signal, cell) for label, signal in rows], "Situazione") + [""]
        return lines[:-1]

    def families(self) -> list[str]:
        """Le famiglie di ingresso confrontate sul campione di progetto. Riferimento: una barra qualsiasi del titolo."""
        p, c = self.p, self.c
        col = lambda name: np.asarray(p[name], dtype=np.float64)
        zone = self.trend & c["zone"]
        down = (col("p200") <= 0) & (col("slope200") <= 0)
        rows = [
            ("Titolo in trend (sopra la media 200 che sale): tutte le barre", self.trend),
            ("Ritracciamento in trend: chiusura oltre 1 ATR sotto la EMA 20", zone),
            ("Stesso ritracciamento, ma sotto una media 200 che scende", down & c["zone"]),
            ("Nuovo massimo a 252 barre", col("nh252") > 0),
            ("Nuovo massimo a 55 barre con volume oltre 1,5 volte la media", (col("nh55") > 0) & (col("vrel") > 1.5)),
            ("Prezzo tirato in trend (oltre 2 ATR sopra la EMA 20)", self.trend & c["extended"]),
            ("Ritracciamento + presa di liquidita' con recupero (minimo precedente violato e chiusura sopra)", zone & (col("reclaimed") > 0)),
            ("Ritracciamento + chiusura sopra il massimo del giorno prima (conferma)", zone & (col("up_prev_high") > 0)),
            ("Ritracciamento + volume oltre 2 volte la media", zone & (col("vrel") > 2.0)),
            ("Ritracciamento + indice in calo di almeno il 3%", zone & c["market_dip"]),
            ("Ritracciamento senza calo dell'indice", zone & ~c["market_dip"]),
        ]
        return self.table([(label, signal, self.design) for label, signal in rows], "Famiglia (campione di progetto)", base=self.all)

    def yearly(self) -> list[str]:
        p = self.p
        fwd, win, stop = np.asarray(p["fwd20"], dtype=np.float64), self.flag("fwd20"), self.flag("mae20", rule.STOP_ATR)
        trade = np.asarray(p["fix3_20_ret"], dtype=np.float64)
        lines = ["| Anno | Segnali A | Dopo 20 barre | In guadagno | Tocca lo stop | Con stop | Barra qualsiasi in trend: dopo 20 barre | Segnali B | B: dopo 20 barre | B: in guadagno |",
                 "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
        for year in range(2000, 2027):
            cell = p.period(year, year)
            a, b, t = self.a & cell, self.b & cell, self.trend & cell
            if not a.sum() and not b.sum():
                continue
            mean = lambda values, where: np.nanmean(values[where]) if where.sum() else np.nan
            lines.append(f"| {year} | {count(a.sum())} | {per(mean(fwd, a))} | {share(mean(win, a))} | {share(mean(stop, a))} | {per(mean(trade, a))} "
                         f"| {per(mean(fwd, t))} | {count(b.sum())} | {per(mean(fwd, b))} | {share(mean(win, b))} |")
        return lines

    def risk(self) -> list[str]:
        p = self.p
        atrp = np.asarray(p["atrp"], dtype=np.float64)
        whole = p.period(2000, 2026)
        lines = ["| Barre | Stop a 2 ATR entro 20 barre | 3 ATR entro 20 | 4 ATR entro 20 | 3 ATR entro 60 | 4 ATR entro 60 | Calo oltre il 10% entro 60 barre | Calo massimo tipico entro 20 barre (mediana, in ATR) | Un caso su dieci scende oltre (ATR) |",
                 "|---|---:|---:|---:|---:|---:|---:|---:|---:|"]
        for label, signal in (("Grado A", self.a), ("Grado B", self.b), ("Barra qualsiasi in trend", self.trend), ("Barra qualsiasi", self.all)):
            s = signal & whole
            cells = []
            for stop_atr, bars in ((2, 20), (3, 20), (4, 20), (3, 60), (4, 60)):
                cells.append(share(np.nanmean(self.flag(f"mae{bars}", stop_atr)[s])))
            mae60 = np.asarray(p["mae60"], dtype=np.float64)[s]
            cells.append(share(np.nanmean(np.where(np.isfinite(mae60), mae60 <= -0.10, np.nan))))
            depth = (np.asarray(p["mae20"], dtype=np.float64) / atrp)[s]
            depth = depth[np.isfinite(depth)]
            cells += [it(f"{np.quantile(depth, 0.5):.1f}"), it(f"{np.quantile(depth, 0.1):.1f}")]
            lines.append(f"| {label} | " + " | ".join(cells) + " |")
        return lines

    def exits(self) -> list[str]:
        p = self.p
        whole = p.period(2000, 2026)
        schemes = (("fix2_20", "Stop 2 ATR, uscita dopo 20 barre"), ("fix3_20", "Stop 3 ATR, uscita dopo 20 barre"),
                   ("fix3_60", "Stop 3 ATR, uscita dopo 60 barre"), ("fix4_60", "Stop 4 ATR, uscita dopo 60 barre"),
                   ("trail3", "Stop che sale, 3 ATR sotto la chiusura piu' alta"), ("trail4", "Stop che sale, 4 ATR sotto la chiusura piu' alta"))
        lines = ["| Uscita | A: rendimento medio | A: in guadagno | A: R medio | A: barre in posizione | Barra qualsiasi in trend: rendimento medio | In guadagno | R medio |",
                 "|---|---:|---:|---:|---:|---:|---:|---:|"]
        for name, label in schemes:
            ret = np.asarray(p[f"{name}_ret"], dtype=np.float64)
            r_multiple = np.asarray(p[f"{name}_r"], dtype=np.float64)
            bars = np.asarray(p[f"{name}_bars"], dtype=np.float64)
            a, t = self.a & whole, self.trend & whole
            won = lambda where: share(np.nanmean(np.where(np.isfinite(ret[where]), ret[where] > 0, np.nan)))
            lines.append(f"| {label} | {per(np.nanmean(ret[a]))} | {won(a)} | {it(format(np.nanmean(r_multiple[a]), '+.2f'))} "
                         f"| {np.nanmean(bars[a]):.0f} | {per(np.nanmean(ret[t]))} | {won(t)} | {it(format(np.nanmean(r_multiple[t]), '+.2f'))} |")
        return lines

    def episodes(self) -> list[str]:
        p = self.p
        both = self.a | self.b
        first = self.first_bars(both)
        whole = p.period(2000, 2026)
        years = whole.sum() / 252
        rate = lambda signal, digits=1: it(format((signal & whole).sum() / years, f".{digits}f"))
        length = it(format((both & whole).sum() / max((first & whole).sum(), 1), ".1f"))
        lines = [f"- Barre con segnale A o B per titolo e per anno: {rate(both)} (A: {rate(self.a)}, B: {rate(self.b)}).",
                 f"- Episodi (un episodio comincia dopo almeno {EPISODE_PAUSE} barre senza segnali) per titolo e per anno: {rate(first, 2)}; barre con segnale per episodio: {length}.",
                 ""]
        rows = [("Prima barra dell'episodio, grado A", first & self.a, p.period(2000, 2019)), ("Prima barra dell'episodio, grado B", first & self.b, p.period(2000, 2019)),
                ("Barre successive dell'episodio (A o B)", both & ~first, p.period(2000, 2019)),
                ("Prima barra dell'episodio, grado A", first & self.a, p.period(2020, 2026)), ("Prima barra dell'episodio, grado B", first & self.b, p.period(2020, 2026)),
                ("Barre successive dell'episodio (A o B)", both & ~first, p.period(2020, 2026))]
        labels = ["2000-2019: " + r[0] for r in rows[:3]] + ["2020-2026: " + r[0] for r in rows[3:]]
        return lines + self.table([(label, signal, cell) for label, (_, signal, cell) in zip(labels, rows)], "Barre")

    def own_history(self) -> list[str]:
        """I segnali passati di un titolo dicono qualcosa sui segnali successivi dello stesso titolo?

        Per ogni segnale si calcola l'esito medio dei segnali precedenti sullo stesso
        titolo (solo quelli gia' conclusi), poi i segnali si dividono in tre gruppi
        uguali: storico peggiore, di mezzo, migliore.
        """
        p = self.p
        fwd = np.asarray(p["fwd20"], dtype=np.float64)
        day = p.day.astype(np.int64)
        lines = [f"| Segnali | Periodo | Con almeno {MIN_PAST_SIGNALS} segnali precedenti | Terzo con lo storico peggiore | Terzo di mezzo | Terzo con lo storico migliore | Migliore meno peggiore (t) |",
                 "|---|---|---:|---:|---:|---:|---:|"]
        for label, signal in (("Grado A", self.a), ("Grado A o B", self.a | self.b)):
            rows = np.flatnonzero(signal & np.isfinite(fwd))
            past = np.full(len(rows), np.nan)
            for chunk in np.split(np.arange(len(rows)), np.flatnonzero(np.diff(p.ticker[rows])) + 1):
                d, f = day[rows[chunk]], fwd[rows[chunk]]
                known = np.searchsorted(d, d - KNOWN_AFTER_DAYS, side="right")
                total = np.concatenate(([0.0], np.cumsum(f)))
                enough = known >= MIN_PAST_SIGNALS
                past[chunk[enough]] = total[known[enough]] / known[enough]
            for period, cell in (("2000-2019", p.period(2000, 2019)), ("2020-2026", p.period(2020, 2026))):
                use = np.isfinite(past) & cell[rows]
                history, outcome, month = past[use], fwd[rows[use]], p.month[rows[use]]
                low, high = np.quantile(history, [1 / 3, 2 / 3])
                groups = (history <= low, (history > low) & (history <= high), history > high)
                cells = [f"{per(outcome[g].mean())} ({share((outcome[g] > 0).mean())} in guadagno)" for g in groups]
                ends = groups[0] | groups[2]
                x = groups[2][ends] - groups[2][ends].mean()
                y = outcome[ends] - outcome[ends].mean()
                slope = (x * y).sum() / (x * x).sum()
                by_month = np.bincount(np.unique(month[ends], return_inverse=True)[1], x * (y - slope * x))
                t = slope / (np.sqrt((by_month ** 2).sum()) / (x * x).sum())
                lines.append(f"| {label} | {period} | {count(use.sum())} | " + " | ".join(cells) + f" | {per(slope)} ({it(format(t, '.1f'))}) |")
        return lines

    def regions(self) -> list[str]:
        p = self.p
        rows = []
        for period, cell in (("2000-2019", p.period(2000, 2019)), ("2020-2026", p.period(2020, 2026))):
            for name, region in (("USA", US), ("Europa", EU)):
                rows.append((f"A, {name}, {period}", self.a, cell & (p.region == region)))
                rows.append((f"B, {name}, {period}", self.b, cell & (p.region == region)))
        return self.table(rows)

    def sensitivity(self) -> list[str]:
        """Grado A sul campione di progetto cambiando una soglia alla volta."""
        names = {"ZONE_ATR": "Zona (ATR sotto la EMA 20)", "MARKET_DIP": "Calo dell'indice", "ORDERLY": "Ribasso ordinato",
                 "STRONG_ATR": "Trend forte (ATR)"}
        variants = {"ZONE_ATR": (0.5, 0.75, 1.0, 1.25, 1.5), "MARKET_DIP": (0.02, 0.025, 0.03, 0.035, 0.04, 0.05),
                    "ORDERLY": (-1.25, -1.0, -0.75, -0.5, -0.25), "STRONG_ATR": (2.5, 3.0, 3.5, 4.0, 4.5)}
        rows = []
        for key, values in variants.items():
            original = getattr(rule, key)
            for value in values:
                setattr(rule, key, value)
                a, _ = rule.grades(self.p)
                mark = " (scelta)" if value == original else ""
                rows.append((f"{names[key]}: {it(format(value, 'g'))}{mark}", a, self.design))
            setattr(rule, key, original)
        return self.table(rows, "Soglia")


def sections(study: Study, unadjusted: Study | None) -> list[str]:
    out = ["# Risultati (tabelle generate da `research/study.py`)", "",
           "Legenda. *Dopo 20 barre*: rendimento medio comprando all'apertura della barra successiva al segnale e tenendo 20 barre. "
           "*Barra qualsiasi in trend*: lo stesso rendimento per una barra qualunque dello stesso titolo quando e' in trend, nello stesso campione. "
           "*t*: quanto la differenza e' distinguibile dal caso (sopra 2 e' un buon segno; segnali dello stesso mese contano come un gruppo solo). "
           "*Con stop*: stop a 3 ATR sotto l'ingresso, uscita comunque dopo 20 barre. *R*: guadagno o perdita in multipli del rischio iniziale.", ""]
    out += ["## 1. La regola sui diversi campioni", ""] + study.samples() + [""]
    out += ["## 2. Che cosa distingue un segnale dal resto", ""] + study.classes() + [""]
    out += ["## 3. Anno per anno (tutti i titoli)", ""] + study.yearly() + [""]
    out += ["## 4. Rischio (2000-2026, tutti i titoli)", ""] + study.risk() + [""]
    out += ["## 5. Uscite (2000-2026, tutti i titoli)", ""] + study.exits() + [""]
    out += ["## 6. Frequenza ed episodi", ""] + study.episodes() + [""]
    out += ["## 7. USA ed Europa", ""] + study.regions() + [""]
    out += ["## 8. Le famiglie di ingresso confrontate all'inizio", "",
            "Qui il riferimento e' una barra qualsiasi del titolo (non solo in trend).", ""] + study.families() + [""]
    out += ["## 9. Sensibilita' alle soglie (grado A, campione di progetto)", ""] + study.sensitivity() + [""]
    if unadjusted is not None:
        out += ["## 10. Prezzi non rettificati per i dividendi", ""] + unadjusted.samples() + [""]
    out += ["## 11. Lo storico dei segnali su un titolo non dice come andranno i successivi", "",
            f"Segnali con almeno {MIN_PAST_SIGNALS} segnali precedenti gia' conclusi sullo stesso titolo, divisi in tre gruppi uguali secondo l'esito medio "
            "di quei segnali precedenti. In ogni cella: rendimento medio dopo 20 barre e quota in guadagno.", ""] + study.own_history() + [""]
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    study = Study(Panel())
    other = panel_module.panel_dir(adjusted=False)
    unadjusted = Study(Panel(other)) if (other / "meta.json").exists() else None
    text = "\n".join(sections(study, unadjusted)) + "\n"
    if args.write:
        OUTPUT.write_text(text, encoding="utf-8")
        print(f"scritto {OUTPUT}")
    else:
        print(text)


if __name__ == "__main__":
    main()
