"""Motore di segnali + backtest, replica barra-per-barra dello script Pine.

Ogni regola qui dentro ha un corrispettivo 1:1 in
`pine/liquidity_dip_strategy.pine`. Le convenzioni dell'emulatore di
TradingView sono rispettate:

* i segnali si calcolano sulla chiusura della barra e l'ordine a mercato viene
  eseguito all'apertura della barra successiva;
* stop e target possono essere colpiti gia' sulla barra d'ingresso;
* se in una stessa barra vengono toccati sia stop sia target, vale il percorso
  intrabar di TradingView (open -> estremo piu' vicino -> estremo opposto -> close).
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class Params:
    # Struttura / liquidita'
    swing_len: int = 5            # barre a sinistra e a destra per confermare uno swing
    max_pools: int = 40           # livelli di liquidita' attivi per lato
    # Filtri d'ingresso
    trend_len: int = 200          # EMA di trend
    use_trend: bool = True        # long solo sopra l'EMA, short solo sotto
    require_reclaim: bool = False  # True = serve la chiusura di nuovo oltre il livello (sweep "classico")
    use_volume: bool = False
    vol_len: int = 20
    vol_mult: float = 1.0         # volume >= vol_mult * media
    # Uscite
    atr_len: int = 14
    stop_atr: float = 6.0         # stop iniziale = close del segnale -/+ stop_atr * ATR (0 = nessuno stop)
    trail_atr: float = 0.0        # trailing: massimo dall'ingresso - trail_atr * ATR (0 = disattivo)
    rr: float = 0.0               # target a rr * rischio (0 = nessun target; richiede stop_atr > 0)
    exit_on_liquidity: bool = True  # esci quando viene presa la liquidita' opposta (swing high per i long)
    exit_on_trend: bool = False   # esci se la chiusura torna dal lato sbagliato dell'EMA
    max_bars: int = 0             # uscita a tempo (0 = disattiva)
    # Operativita'
    allow_long: bool = True
    allow_short: bool = False
    commission: float = 0.001     # per lato (0.1%)


@dataclass
class Trade:
    side: int
    entry_i: int
    entry_date: pd.Timestamp
    entry: float
    stop0: float
    exit_i: int = -1
    exit_date: pd.Timestamp | None = None
    exit: float = float("nan")
    reason: str = ""
    ret: float = float("nan")     # rendimento netto (commissioni incluse)

    @property
    def bars(self) -> int:
        return self.exit_i - self.entry_i


@dataclass
class Result:
    trades: list[Trade]
    equity: pd.Series             # curva mark-to-market, parte da 1.0
    in_market: pd.Series
    signals: pd.DataFrame
    params: Params = field(default_factory=Params)
    open_trade: Trade | None = None   # posizione ancora aperta sull'ultima barra


def default_params(timeframe: str) -> Params:
    """Valori di default dello script Pine: lo stop e' 6 ATR su 1D e 4 ATR su 1W."""
    return Params(stop_atr=4.0) if timeframe.upper() == "1W" else Params()


# --------------------------------------------------------------------------
# Indicatori (stesse definizioni di ta.sma / ta.ema / ta.rma / ta.atr di Pine)
# --------------------------------------------------------------------------

def sma(x: np.ndarray, n: int) -> np.ndarray:
    out = np.full(len(x), np.nan)
    if len(x) >= n:
        c = np.cumsum(np.insert(x, 0, 0.0))
        out[n - 1:] = (c[n:] - c[:-n]) / n
    return out


def _recursive(x: np.ndarray, n: int, alpha: float) -> np.ndarray:
    out = np.full(len(x), np.nan)
    if len(x) < n:
        return out
    out[n - 1] = x[:n].mean()
    for i in range(n, len(x)):
        out[i] = alpha * x[i] + (1 - alpha) * out[i - 1]
    return out


def ema(x: np.ndarray, n: int) -> np.ndarray:
    return _recursive(x, n, 2.0 / (n + 1))


def rma(x: np.ndarray, n: int) -> np.ndarray:
    return _recursive(x, n, 1.0 / n)


def atr(high: np.ndarray, low: np.ndarray, close: np.ndarray, n: int) -> np.ndarray:
    prev = np.roll(close, 1)
    tr = np.maximum(high - low, np.maximum(np.abs(high - prev), np.abs(low - prev)))
    tr[0] = high[0] - low[0]
    return rma(tr, n)


def pivots(high: np.ndarray, low: np.ndarray, n: int) -> tuple[np.ndarray, np.ndarray]:
    """Swing confermati alla barra i (lo swing vero e' alla barra i - n).

    Swing low: low[i-n] < minimo delle n barre successive  (stretto)
               low[i-n] <= minimo delle n barre precedenti
    Swing high: speculare.
    """
    size = len(high)
    ph = np.full(size, np.nan)
    pl = np.full(size, np.nan)
    for i in range(2 * n, size):
        c = i - n
        if low[c] < low[c + 1:i + 1].min() and low[c] <= low[c - n:c].min():
            pl[i] = low[c]
        if high[c] > high[c + 1:i + 1].max() and high[c] >= high[c - n:c].max():
            ph[i] = high[c]
    return ph, pl


# --------------------------------------------------------------------------
# Segnali
# --------------------------------------------------------------------------

def compute_signals(df: pd.DataFrame, p: Params) -> pd.DataFrame:
    h = df["high"].to_numpy(float)
    l = df["low"].to_numpy(float)
    c = df["close"].to_numpy(float)
    v = df["volume"].to_numpy(float)
    size = len(df)

    trend = ema(c, p.trend_len)
    a = atr(h, l, c, p.atr_len)
    vol_avg = sma(v, p.vol_len)
    ph, pl = pivots(h, l, p.swing_len)

    take_low = np.zeros(size, bool)     # la barra scende sotto almeno uno swing low attivo
    take_high = np.zeros(size, bool)    # la barra sale sopra almeno uno swing high attivo
    bull_sweep = np.zeros(size, bool)   # take_low + chiusura di nuovo sopra tutti i livelli presi
    bear_sweep = np.zeros(size, bool)
    long_sig = np.zeros(size, bool)
    short_sig = np.zeros(size, bool)
    n_ssl = np.zeros(size, int)
    n_bsl = np.zeros(size, int)
    ssl_top = np.full(size, np.nan)     # swing low attivo piu' vicino (sta sempre sotto il minimo della barra)
    bsl_bottom = np.full(size, np.nan)  # swing high attivo piu' vicino (sta sempre sopra il massimo della barra)

    ssl: list[float] = []   # sell-side liquidity: swing low non ancora violati
    bsl: list[float] = []   # buy-side liquidity: swing high non ancora violati

    for i in range(size):
        if not np.isnan(pl[i]):
            ssl.append(pl[i])
            if len(ssl) > p.max_pools:
                ssl.pop(0)
        if not np.isnan(ph[i]):
            bsl.append(ph[i])
            if len(bsl) > p.max_pools:
                bsl.pop(0)

        hit_low = [x for x in ssl if l[i] < x]
        hit_high = [x for x in bsl if h[i] > x]
        if hit_low:
            ssl = [x for x in ssl if not l[i] < x]
            take_low[i] = True
            bull_sweep[i] = c[i] > max(hit_low)
        if hit_high:
            bsl = [x for x in bsl if not h[i] > x]
            take_high[i] = True
            bear_sweep[i] = c[i] < min(hit_high)

        ready = not (np.isnan(trend[i]) or np.isnan(a[i]))
        vol_ok = (not p.use_volume) or np.isnan(vol_avg[i]) or vol_avg[i] <= 0 or v[i] >= p.vol_mult * vol_avg[i]
        if ready and vol_ok:
            if take_low[i] and (bull_sweep[i] or not p.require_reclaim):
                long_sig[i] = (not p.use_trend) or c[i] > trend[i]
            if take_high[i] and (bear_sweep[i] or not p.require_reclaim):
                short_sig[i] = (not p.use_trend) or c[i] < trend[i]

        n_ssl[i] = len(ssl)
        n_bsl[i] = len(bsl)
        if ssl:
            ssl_top[i] = max(ssl)
        if bsl:
            bsl_bottom[i] = min(bsl)

    return pd.DataFrame(
        {
            "trend": trend,
            "atr": a,
            "vol_avg": vol_avg,
            "pivot_high": ph,
            "pivot_low": pl,
            "take_low": take_low,
            "take_high": take_high,
            "bull_sweep": bull_sweep,
            "bear_sweep": bear_sweep,
            "long_sig": long_sig,
            "short_sig": short_sig,
            "n_ssl": n_ssl,
            "n_bsl": n_bsl,
            "ssl_top": ssl_top,
            "bsl_bottom": bsl_bottom,
        },
        index=df.index,
    )


# --------------------------------------------------------------------------
# Simulazione
# --------------------------------------------------------------------------

def _exit_fill(side: int, o: float, h: float, l: float, stop: float, limit: float) -> tuple[float, str] | None:
    """Prezzo e motivo d'uscita su una barra, secondo l'emulatore di TradingView."""
    has_stop = not np.isnan(stop)
    has_limit = not np.isnan(limit)
    if side > 0:
        if has_stop and o <= stop:
            return o, "stop"
        if has_limit and o >= limit:
            return o, "target"
        hit_stop = has_stop and l <= stop
        hit_limit = has_limit and h >= limit
    else:
        if has_stop and o >= stop:
            return o, "stop"
        if has_limit and o <= limit:
            return o, "target"
        hit_stop = has_stop and h >= stop
        hit_limit = has_limit and l <= limit
    if hit_stop and hit_limit:
        high_first = (h - o) < (o - l)
        limit_first = high_first if side > 0 else not high_first
        return (limit, "target") if limit_first else (stop, "stop")
    if hit_stop:
        return stop, "stop"
    if hit_limit:
        return limit, "target"
    return None


def backtest(df: pd.DataFrame, p: Params, start: pd.Timestamp | None = None, end: pd.Timestamp | None = None) -> Result:
    """Esegue la strategia. `start`/`end` limitano la finestra in cui si puo' entrare
    (gli indicatori vengono comunque calcolati su tutta la storia, come su TradingView)."""
    sig = compute_signals(df, p)
    o = df["open"].to_numpy(float)
    h = df["high"].to_numpy(float)
    l = df["low"].to_numpy(float)
    c = df["close"].to_numpy(float)
    idx = df.index
    size = len(df)

    long_sig = sig["long_sig"].to_numpy()
    short_sig = sig["short_sig"].to_numpy()
    take_low = sig["take_low"].to_numpy()
    take_high = sig["take_high"].to_numpy()
    trend = sig["trend"].to_numpy()
    a = sig["atr"].to_numpy()

    tradable = np.ones(size, bool)
    if start is not None:
        tradable &= idx >= start
    if end is not None:
        tradable &= idx <= end

    trades: list[Trade] = []
    equity = np.ones(size)
    in_market = np.zeros(size, bool)
    cash = 1.0            # equity realizzata
    side = 0
    cur: Trade | None = None
    stop = limit = np.nan
    extreme = np.nan      # massimo (long) / minimo (short) dall'ingresso
    pend_side = 0         # ordine d'ingresso da eseguire all'apertura di questa barra
    pend_stop = pend_limit = np.nan
    pend_close = False    # chiusura a mercato da eseguire all'apertura di questa barra

    def close_trade(i: int, price: float, reason: str) -> None:
        nonlocal cash, side, cur, stop, limit, extreme
        if cur.side > 0:
            net = (price / cur.entry) * (1 - p.commission) / (1 + p.commission)
        else:
            net = 2 - price / cur.entry - 2 * p.commission
        cur.exit_i, cur.exit_date, cur.exit, cur.reason = i, idx[i], price, reason
        cur.ret = net - 1
        cash *= net
        trades.append(cur)
        side, cur = 0, None
        stop = limit = extreme = np.nan

    for i in range(size):
        # 1) ordini a mercato all'apertura
        if pend_close and side != 0:
            close_trade(i, o[i], cur.reason)
        pend_close = False
        if pend_side != 0 and side == 0:
            side = pend_side
            cur = Trade(side=side, entry_i=i, entry_date=idx[i], entry=o[i], stop0=pend_stop)
            stop, limit = pend_stop, pend_limit
            extreme = o[i]
        pend_side = 0

        # 2) stop / target intrabar
        if side != 0:
            fill = _exit_fill(side, o[i], h[i], l[i], stop, limit)
            if fill is not None:
                close_trade(i, fill[0], fill[1])

        # 3) logica a chiusura barra
        if side != 0:
            in_market[i] = True
            extreme = max(extreme, h[i]) if side > 0 else min(extreme, l[i])
            if p.trail_atr > 0:
                t = extreme - side * p.trail_atr * a[i]
                stop = t if np.isnan(stop) else (max(stop, t) if side > 0 else min(stop, t))
            reason = ""
            if p.exit_on_liquidity and (take_high[i] if side > 0 else take_low[i]):
                reason = "liquidita' opposta"
            elif p.exit_on_trend and (c[i] < trend[i] if side > 0 else c[i] > trend[i]):
                reason = "trend"
            elif p.max_bars > 0 and (i - cur.entry_i + 1) >= p.max_bars:
                reason = "tempo"
            if reason:
                pend_close = True
                cur.reason = reason
        if tradable[i] and i + 1 < size:
            new_side = 1 if (p.allow_long and long_sig[i]) else -1 if (p.allow_short and short_sig[i]) else 0
            # si entra da flat, oppure si inverte se l'uscita e' gia' programmata
            if new_side != 0 and (side == 0 or (pend_close and new_side == -side)):
                pend_side = new_side
                pend_stop = c[i] - new_side * p.stop_atr * a[i] if p.stop_atr > 0 else np.nan
                pend_limit = c[i] + new_side * p.rr * p.stop_atr * a[i] if (p.rr > 0 and p.stop_atr > 0) else np.nan

        if side != 0:
            gross = c[i] / cur.entry if side > 0 else 2 - c[i] / cur.entry
            equity[i] = cash * gross / (1 + p.commission)
        else:
            equity[i] = cash

    return Result(
        trades=trades,
        equity=pd.Series(equity, index=idx),
        in_market=pd.Series(in_market, index=idx),
        signals=sig,
        params=p,
        open_trade=cur,
    )


# --------------------------------------------------------------------------
# Metriche
# --------------------------------------------------------------------------

def max_drawdown(equity: pd.Series) -> float:
    peak = equity.cummax()
    return float((equity / peak - 1).min()) if len(equity) else 0.0


def cagr(equity: pd.Series) -> float:
    if len(equity) < 2 or equity.iloc[0] <= 0:
        return 0.0
    if equity.iloc[-1] <= 0:
        return -1.0
    years = (equity.index[-1] - equity.index[0]).days / 365.25
    if years <= 0:
        return 0.0
    return float((equity.iloc[-1] / equity.iloc[0]) ** (1 / years) - 1)


def summarize(res: Result, df: pd.DataFrame, start: pd.Timestamp | None = None, end: pd.Timestamp | None = None) -> dict:
    eq = res.equity
    price = df["close"]
    if start is not None:
        eq, price = eq[eq.index >= start], price[price.index >= start]
    if end is not None:
        eq, price = eq[eq.index <= end], price[price.index <= end]
    rets = np.array([t.ret for t in res.trades])
    wins, losses = rets[rets > 0], rets[rets <= 0]
    gross_loss = -losses.sum()
    if gross_loss > 0:
        pf = float(wins.sum() / gross_loss)
    else:
        pf = float("inf") if len(wins) else float("nan")
    return {
        "trades": len(rets),
        "win_rate": float((rets > 0).mean()) if len(rets) else float("nan"),
        "profit_factor": pf,
        "avg_trade": float(rets.mean()) if len(rets) else float("nan"),
        "avg_win": float(wins.mean()) if len(wins) else float("nan"),
        "avg_loss": float(losses.mean()) if len(losses) else float("nan"),
        "avg_bars": float(np.mean([t.bars for t in res.trades])) if len(rets) else float("nan"),
        "total_return": float(eq.iloc[-1] / eq.iloc[0] - 1) if len(eq) else 0.0,
        "cagr": cagr(eq),
        "max_dd": max_drawdown(eq),
        "exposure": float(res.in_market.reindex(eq.index).mean()) if len(eq) else 0.0,
        "bh_return": float(price.iloc[-1] / price.iloc[0] - 1) if len(price) else 0.0,
        "bh_cagr": cagr(price),
        "bh_max_dd": max_drawdown(price),
    }
