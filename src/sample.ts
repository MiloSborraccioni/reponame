import { makeBook, readCSV, today } from './book.ts'
import ecb from './ecb.json'
export const exchange = ecb[0].points.at(-1)!

export function sample() {
  const book = makeBook(
    readCSV(`symbol;name;exchange;sector;currency;quantity;cost;price;change;dayEUR
ASML;ASML Holding;AMS;Tecnologia;EUR;95;662;915.40;2.41;2046.52
MSFT;Microsoft;NASDAQ;Tecnologia;USD;182;362;448.20;1.27;956.49
RMS;Hermès;EPA;Consumi;EUR;30;2260;2061;-0.86;-536.36
SU;Schneider Electric;EPA;Industria;EUR;247;182.85;225.10;1.65;902.51
NVDA;NVIDIA;NASDAQ;Tecnologia;USD;315;121;165.70;-1.12;-552.79
ALV;Allianz;ETR;Finanza;EUR;125;295;365;0.81;366.59
GE;GE Aerospace;NYSE;Industria;USD;130;253;319.85;1.58;604.75
MC;LVMH;EPA;Consumi;EUR;60;638;567.70;-0.45;-153.97
SAN;Sanofi;EPA;Salute;EUR;360;86.4;90.40;0.98;315.83
JPM;JPMorgan Chase;NYSE;Finanza;USD;100;235;288.6;0.31;83.39
LIN;Linde;NASDAQ;Industria;USD;40;420;488.40;0.68;123.37
LLY;Eli Lilly;NYSE;Salute;USD;20;728;853.20;0.51;80.96`),
    exchange.value,
    exchange.date,
    today(),
    true,
  )
  book.theses['AMS:ASML'] = {
    strategy: 'Growth',
    idea: 'Leadership nella litografia EUV e crescita della domanda di chip avanzati.',
    watch: 'Nuovi ordini, margine lordo, consegne High-NA.',
    invalid: 'Perdita strutturale di quota o calo durevole degli ordini.',
    state: 'Valida',
    review: today(),
    target: '1050',
    floor: '740',
  }
  return book
}

// Synthetic paths never enter the imported portfolio or the accounting engine.
export function pathFor(seed: number, n: number, drift: number) {
  let state = seed,
    v = 0
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const noise = Array.from({ length: n }, () => (v += random() - 0.49))
  return noise.map((x, i) => {
    const t = i / (n - 1)
    return drift * t + (x - noise[0] - (noise[n - 1] - noise[0]) * t) * 0.023
  })
}
