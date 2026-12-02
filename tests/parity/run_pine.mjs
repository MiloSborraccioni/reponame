// Esegue pine/ingressi_ritracciamento.pine con PineTS (runtime Pine Script open source,
// indipendente da TradingView) e salva in JSON tutte le serie disegnate con plot().
//
// uso: node run_pine.mjs <script.pine> <cartella> <timeframe D|W> <output.json>
// La cartella contiene stock_D.csv, stock_W.csv e index_D.csv (date,open,high,low,close,volume).
//
// Due adattamenti rendono PineTS uguale a TradingView nei punti che l'indicatore usa:
//  - richieste annidate: PineTS, dentro una request.security, non esegue le request.security
//    interne (restituisce l'espressione calcolata sui dati sbagliati). Qui il controllo viene tolto,
//    cosi' l'indice e' letto davvero dal contesto giornaliero del titolo, come fa TradingView;
//  - date senza barra dell'indice: TradingView ripete l'ultimo valore, PineTS restituisce na.
//    Qui ogni barra dell'indice dura fino all'apertura della successiva, che da' lo stesso risultato.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [script, dataDir, timeframe, outPath] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const CHART = 'TEST:STOCK';
const DAY = 86400000;

async function loadPineTS() {
    const bundle = path.join(here, 'node_modules', 'pinets', 'dist', 'pinets.min.es.js');
    const guard = /if\((\w+)\.isSecondaryContext\)\{const (\w+)=(\w+)\((\w+)\);return Array\.isArray\(\2\)\?\[\2\]:\2\}/g;
    const source = fs.readFileSync(bundle, 'utf8');
    if ((source.match(guard) ?? []).length !== 1) throw new Error('versione di PineTS non prevista: aggiornare la modifica per le richieste annidate');
    const patched = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pinets-')), 'pinets.nested.mjs');
    fs.writeFileSync(patched, source.replace(guard, ''));
    return (await import(pathToFileURL(patched).href)).PineTS;
}

function candles(file, weekly, untilNextBar) {
    const rows = fs
        .readFileSync(path.join(dataDir, file), 'utf8')
        .trim()
        .split('\n')
        .slice(1)
        .map((row) => {
            const [date, open, high, low, close, volume] = row.split(',');
            const day = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
            // la barra settimanale e' datata all'ultima seduta: comincia il lunedi' di quella settimana
            const openTime = weekly ? day - ((new Date(day).getUTCDay() + 6) % 7) * DAY : day;
            return { open: +open, high: +high, low: +low, close: +close, volume: +volume, openTime, closeTime: openTime + (weekly ? 7 : 1) * DAY - 1 };
        });
    if (untilNextBar) rows.forEach((bar, i) => { if (i + 1 < rows.length) bar.closeTime = rows[i + 1].openTime - 1; });
    return rows;
}

// Il titolo del grafico (PineTS lo richiede anche senza prefisso) e, per ogni altro simbolo, l'indice.
const provider = {
    configure() {},
    async getMarketData(tickerId, tf) {
        const weekly = tf === 'W' || tf === '1W';
        if (tickerId.split(':').pop() === 'STOCK') return candles(weekly ? 'stock_W.csv' : 'stock_D.csv', weekly, false);
        if (weekly) throw new Error(`dati settimanali non previsti per ${tickerId}`);
        return candles('index_D.csv', false, true);
    },
    async getSymbolInfo(tickerId) {
        return { ticker: tickerId.split(':').pop(), tickerid: tickerId, prefix: tickerId.split(':')[0], root: tickerId.split(':').pop(), description: tickerId,
                 type: 'stock', country: 'US', currency: 'USD', basecurrency: '', timezone: 'Etc/UTC', session: '24x7', mintick: 0.0001, minmove: 1,
                 pricescale: 10000, pointvalue: 1, volumetype: 'base', main_tickerid: tickerId, current_contract: '', isin: '' };
    },
};

const PineTS = await loadPineTS();
const source = fs.readFileSync(path.join(here, '../../pine', script), 'utf8');
const pine = new PineTS(provider, CHART, timeframe);
const ctx = await pine.run(source);

const plots = {};
for (const [title, plot] of Object.entries(ctx.plots)) plots[title] = plot.data.map((d) => d.value);
fs.writeFileSync(outPath, JSON.stringify({ bars: Object.values(plots)[0]?.length ?? 0, plots }));
