// Esegue uno script Pine della cartella pine/ su un CSV di candele con PineTS
// (runtime Pine Script open source, indipendente da TradingView) e salva in
// JSON tutte le serie disegnate con plot() e, per le strategie, le operazioni.
//
// uso: node run_pine.mjs <script.pine> <candele.csv> <timeframe D|W> <output.json> [overrides.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PineTS } from 'pinets';

const [script, csvPath, timeframe, outPath, overridesJson] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const barMs = (timeframe === 'W' ? 7 : 1) * 86400000;

const candles = fs
    .readFileSync(csvPath, 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((row) => {
        const [date, open, high, low, close, volume] = row.split(',');
        const openTime = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
        return { open: +open, high: +high, low: +low, close: +close, volume: +volume, openTime, closeTime: openTime + barMs - 1 };
    });

// Gli override sostituiscono i valori di default degli input nel sorgente.
let source = fs.readFileSync(path.join(here, '../../pine', script), 'utf8');
for (const [from, to] of Object.entries(JSON.parse(overridesJson || '{}'))) {
    if (!source.includes(from)) throw new Error(`override non trovato nello script: ${from}`);
    source = source.replace(from, to);
}

const pine = new PineTS(candles, 'PARITY', timeframe);
pine.setFillsOnTickGrid(false); // il motore Python usa i prezzi grezzi
const ctx = await pine.run(source);

const plots = {};
for (const [title, plot] of Object.entries(ctx.plots)) plots[title] = plot.data.map((d) => d.value);

const strategy = ctx.strategy;
const trades = (strategy?.closedtrades ?? []).map((t) => ({
    side: Math.sign(t.size),
    entry_i: t.entry_bar_index,
    entry: t.entry_price,
    exit_i: t.exit_bar_index,
    exit: t.exit_price,
    comment: t.exit_comment ?? '',
}));

fs.writeFileSync(
    outPath,
    JSON.stringify({
        bars: candles.length,
        plots,
        trades,
        net_profit_pct: strategy ? (strategy.netprofit / strategy.initial_capital) * 100 : null,
    })
);
