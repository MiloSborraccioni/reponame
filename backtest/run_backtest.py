"""Backtest della strategia su uno o piu' titoli.

Esempi:
    python backtest/run_backtest.py AAPL ENI.MI
    python backtest/run_backtest.py SPY --timeframe 1W --start 2005-01-01
    python backtest/run_backtest.py NVDA --stop-atr 0 --trades
"""

from __future__ import annotations

import argparse
from dataclasses import replace

import pandas as pd

import data
import engine


def parse_args() -> argparse.Namespace:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tickers", nargs="+", help="simboli Yahoo Finance (es. AAPL, ENI.MI, SAP.DE)")
    ap.add_argument("--timeframe", default="1D", choices=["1D", "1W"])
    ap.add_argument("--start", help="opera solo da questa data (AAAA-MM-GG)")
    ap.add_argument("--end", help="opera solo fino a questa data (AAAA-MM-GG)")
    ap.add_argument("--refresh", action="store_true", help="riscarica i dati invece di usare la cache")
    ap.add_argument("--trades", action="store_true", help="stampa l'elenco delle operazioni")
    ap.add_argument("--swing-len", type=int)
    ap.add_argument("--trend-len", type=int)
    ap.add_argument("--stop-atr", type=float)
    ap.add_argument("--trail-atr", type=float)
    ap.add_argument("--rr", type=float)
    ap.add_argument("--max-bars", type=int)
    ap.add_argument("--commission", type=float, help="commissione per lato, es. 0.001 = 0.1%%")
    ap.add_argument("--no-trend", action="store_true", help="disattiva il filtro di trend")
    ap.add_argument("--reclaim", action="store_true", help="richiedi la chiusura di nuovo oltre il livello")
    ap.add_argument("--volume", action="store_true", help="attiva il filtro volume")
    ap.add_argument("--exit-trend", action="store_true", help="esci quando la chiusura torna sotto l'EMA")
    ap.add_argument("--no-exit-liquidity", action="store_true", help="non uscire sulla liquidita' opposta")
    ap.add_argument("--short", action="store_true", help="abilita anche gli short")
    return ap.parse_args()


def build_params(args: argparse.Namespace) -> engine.Params:
    p = engine.default_params(args.timeframe)
    numeric = {
        "swing_len": args.swing_len,
        "trend_len": args.trend_len,
        "stop_atr": args.stop_atr,
        "trail_atr": args.trail_atr,
        "rr": args.rr,
        "max_bars": args.max_bars,
        "commission": args.commission,
    }
    p = replace(p, **{k: v for k, v in numeric.items() if v is not None})
    return replace(
        p,
        use_trend=not args.no_trend,
        require_reclaim=args.reclaim,
        use_volume=args.volume,
        exit_on_trend=args.exit_trend,
        exit_on_liquidity=not args.no_exit_liquidity,
        allow_short=args.short,
    )


def pct(x: float) -> str:
    return "n/d" if x != x else f"{x * 100:.1f}%"


def main() -> None:
    args = parse_args()
    p = build_params(args)
    start = pd.Timestamp(args.start) if args.start else None
    end = pd.Timestamp(args.end) if args.end else None

    print(f"Timeframe {args.timeframe} | {p}\n")
    header = f"{'Titolo':10s} {'Trade':>5s} {'Vinc.':>6s} {'PF':>5s} {'Media':>7s} {'CAGR':>7s} {'MaxDD':>7s} {'Esposto':>8s} | {'B&H CAGR':>8s} {'B&H DD':>7s}"
    print(header)
    print("-" * len(header))
    for ticker in args.tickers:
        df = data.load(ticker, args.timeframe, refresh=args.refresh)
        res = engine.backtest(df, p, start=start, end=end)
        s = engine.summarize(res, df, start=start, end=end)
        print(
            f"{ticker:10s} {s['trades']:5d} {pct(s['win_rate']):>6s} {s['profit_factor']:5.2f} {pct(s['avg_trade']):>7s} "
            f"{pct(s['cagr']):>7s} {pct(s['max_dd']):>7s} {pct(s['exposure']):>8s} | {pct(s['bh_cagr']):>8s} {pct(s['bh_max_dd']):>7s}"
        )
        if args.trades:
            for t in res.trades:
                side = "LONG " if t.side > 0 else "SHORT"
                print(f"    {side} {t.entry_date.date()} @ {t.entry:.4f} -> {t.exit_date.date()} @ {t.exit:.4f}  {t.ret * 100:+6.2f}%  {t.bars:3d} barre  ({t.reason})")

        last = res.signals.iloc[-1]
        if res.open_trade is not None:
            t = res.open_trade
            print(f"    -> posizione {'LONG' if t.side > 0 else 'SHORT'} aperta dal {t.entry_date.date()} @ {t.entry:.4f}")
        if last["long_sig"] and p.allow_long:
            print(f"    -> {df.index[-1].date()}: segnale BUY sull'ultima barra")
        elif last["short_sig"] and p.allow_short:
            print(f"    -> {df.index[-1].date()}: segnale SHORT sull'ultima barra")

    print("\nVinc. = operazioni in utile | PF = profit factor | Media = rendimento medio netto per operazione")
    print("Esposto = quota di tempo a mercato | B&H = buy & hold dello stesso titolo nello stesso periodo")


if __name__ == "__main__":
    main()
