"""La regola di ingresso.

Scelta sul campione di progetto (meta' dei titoli, anni 2000-2019) e bloccata
prima di guardare i titoli di validazione, i titoli di test e gli anni dal 2020.

Funziona su qualunque oggetto che restituisca le colonne di `features.compute`
con `oggetto["nome"]`: il pannello (`stats.Panel`) o la tabella di un titolo.
"""

from __future__ import annotations

import numpy as np

SLOPE_BARS = 20       # la media a 200 barre deve essere piu' alta di 20 barre prima
ZONE_ATR = 1.0        # zona: chiusura almeno 1 ATR sotto la EMA 20
MARKET_DIP = 0.03     # l'indice ha chiuso almeno il 3% sotto la sua chiusura piu' alta di 20 barre
ORDERLY = -0.75       # il titolo non ha perso, in 5 barre, oltre 0,75 "passi" piu' dell'indice
STRONG_ATR = 3.5      # media 50 sopra la media 200 di almeno 3,5 ATR
STOP_ATR = 3.0        # stop suggerito: 3 ATR sotto il prezzo di ingresso
EXTENDED_ATR = 2.0    # prezzo "tirato": oltre 2 ATR sopra la EMA 20


def column(source, name: str) -> np.ndarray:
    return np.asarray(source[name], dtype=np.float64)


def relative_drop(source) -> np.ndarray:
    """Variazione del titolo in 5 barre meno quella dell'indice, in passi da 5 barre (ATR% x radice di 5)."""
    stock = np.log1p(column(source, "ret5"))
    market = np.log1p(column(source, "m_ret5"))
    with np.errstate(divide="ignore", invalid="ignore"):
        return (stock - market) / (column(source, "atrp") * np.sqrt(5.0))


def conditions(source) -> dict[str, np.ndarray]:
    return {
        "trend": (column(source, "p200") > 0.0) & (column(source, "slope200") > 0.0),
        "zone": column(source, "d20") < -ZONE_ATR,
        "market_dip": column(source, "m_dipp20") < -MARKET_DIP,
        "orderly": relative_drop(source) > ORDERLY,
        "strong": (column(source, "d200") - column(source, "d50")) > STRONG_ATR,
        "market_up": column(source, "m_p200") > 0.0,
        "extended": column(source, "d20") > EXTENDED_ATR,
    }


def grades(source) -> tuple[np.ndarray, np.ndarray]:
    """Barre con ingresso di grado A e di grado B."""
    c = conditions(source)
    setup = c["trend"] & c["zone"] & c["market_dip"]
    checks = c["orderly"].astype(int) + c["strong"].astype(int) + c["market_up"].astype(int)
    return setup & (checks == 3), setup & (checks == 2)
