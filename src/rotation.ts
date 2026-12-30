import { regularTime } from './marketHours.ts'
import { lastSession, validPrice } from './session.ts'
import type { Bar } from './priceHistory.ts'

type Sector = { name: string; eu: Record<string, string>; us: Record<string, string> }
export const rotationSectors: Sector[] = [
  {
    name: 'Tecnologia',
    eu: { SAP: 'SAP', NOK: 'Nokia', ERIC: 'Ericsson' },
    us: { ORCL: 'Oracle', CSCO: 'Cisco', MSI: 'Motorola Solutions' },
  },
  {
    name: 'Salute',
    eu: { NVO: 'Novo Nordisk', NVS: 'Novartis', SNY: 'Sanofi' },
    us: { LLY: 'Eli Lilly', MRK: 'Merck & Co.', PFE: 'Pfizer' },
  },
  {
    name: 'Energia',
    eu: { SHEL: 'Shell', BP: 'BP', EQNR: 'Equinor' },
    us: { XOM: 'Exxon Mobil', CVX: 'Chevron', COP: 'ConocoPhillips' },
  },
  {
    name: 'Finanza',
    eu: { SAN: 'Banco Santander', BCS: 'Barclays', ING: 'ING' },
    us: { JPM: 'JPMorgan Chase', BAC: 'Bank of America', C: 'Citigroup' },
  },
  {
    name: 'Consumi',
    eu: { UL: 'Unilever', DEO: 'Diageo', BUD: 'AB InBev' },
    us: { PG: 'Procter & Gamble', STZ: 'Constellation Brands', TAP: 'Molson Coors' },
  },
  {
    name: 'Industria e servizi',
    eu: { RYAAY: 'Ryanair', RTO: 'Rentokil Initial', TS: 'Tenaris' },
    us: { LUV: 'Southwest Airlines', ROL: 'Rollins', CMC: 'Commercial Metals' },
  },
]
export const rotationSymbols = rotationSectors.flatMap(({ eu, us }) => [
  ...Object.keys(eu),
  ...Object.keys(us),
])
export const minimumSectors = 4
export type WindowSize = 5 | 21 | 63
type Returns = Record<WindowSize | 'prior', number>
export type Comparison = { eu: Returns; us: Returns; gap: Returns }
export type Observation = Returns | 'incompleto' | 'in ritardo' | 'non disponibile' | 'anomalo'

// Offset zero is the last *completed* US session, never the latest row a vendor
// happened to send. 15:00 UTC falls inside both regular and early US sessions.
export function rotationCalendar(now: number) {
  const dates: string[] = []
  const end = Date.parse(lastSession('.US', now))
  for (let day = end; dates.length < 64 && day >= end - 120 * 86400000; day -= 86400000) {
    if (regularTime('.US', day + 15 * 3600000)) dates.push(new Date(day).toISOString().slice(0, 10))
  }
  if (dates.length !== 64) throw Error('Calendario USA non disponibile.')
  return dates
}

export function rotationReturns(bars: Pick<Bar, 'date' | 'adjusted'>[], dates: string[]): Observation {
  if (!Array.isArray(bars) || !bars.length) return 'non disponibile'
  const prices = new Map<string, number>()
  for (const bar of bars) {
    if (!bar || typeof bar.date !== 'string' || bar.date < dates[63] || bar.date > dates[0]) continue
    if (prices.has(bar.date) || !validPrice(bar.adjusted)) return 'anomalo'
    prices.set(bar.date, bar.adjusted)
  }
  if (!prices.has(dates[0])) return 'in ritardo'
  if (!dates.every((date) => prices.has(date))) return 'incompleto'
  const levels = dates.map((date) => prices.get(date)!)
  for (let i = 1; i < levels.length; i++) {
    const ratio = levels[i - 1] / levels[i]
    if (ratio < 0.5 || ratio > 2) return 'anomalo'
  }
  const change = (start: number, end = 0) => (levels[end] / levels[start] - 1) * 100
  const result = { 5: change(5), 21: change(21), 63: change(63), prior: change(42, 21) }
  if (Object.values(result).some((n) => !Number.isFinite(n) || n > 900)) return 'anomalo'
  return result
}

function periods(read: (key: keyof Returns) => number): Returns {
  return { 5: read(5), 21: read(21), 63: read(63), prior: read('prior') }
}
function mean(rows: Returns[]) {
  return periods((key) => rows.reduce((sum, row) => sum + row[key], 0) / rows.length)
}
function difference(a: Returns, b: Returns) {
  return periods((key) => a[key] - b[key])
}
function comparison(eu: Returns[], us: Returns[]): Comparison {
  const europe = mean(eu)
  const america = mean(us)
  return { eu: europe, us: america, gap: difference(europe, america) }
}

// A crossover through a ±1 pp neutral band is descriptive, not a significance test.
export function reversal({ prior, 21: current }: Returns) {
  if (prior <= -1 && current >= 1) return 1
  if (prior >= 1 && current <= -1) return -1
  return 0
}

export function rotationReport(dates: string[], observations: Map<string, Observation>, demo = false) {
  function basket(names: Sector['eu']) {
    return Object.keys(names).flatMap((symbol) => {
      const data = observations.get(symbol)
      return typeof data === 'object' ? [data] : []
    })
  }
  // No backfilling, reweighting around a missing stock or changing peers between windows.
  const pairs = rotationSectors.flatMap((sector) => {
    const eu = basket(sector.eu)
    const us = basket(sector.us)
    if (eu.length !== 3 || us.length !== 3) return []
    const pair = comparison(eu, us)
    // A single large price move can carry a three-stock basket.
    const above = (stocks: Returns[], benchmark: Returns) =>
      periods((key) => stocks.filter((r) => r[key] > benchmark[key] + 1e-9).length)
    const breadth = { eu: above(eu, pair.us), us: above(us, pair.eu) }
    return [{ sector, ...pair, breadth }]
  })
  const regional =
    pairs.length >= minimumSectors
      ? comparison(
          pairs.map((pair) => pair.eu),
          pairs.map((pair) => pair.us),
        )
      : null
  const rows = pairs.map((pair) => ({
    ...pair,
    relative: regional
      ? { eu: difference(pair.eu, regional.eu), us: difference(pair.us, regional.us) }
      : null,
  }))
  const missing = rotationSymbols.filter((symbol) => typeof observations.get(symbol) !== 'object')
  return { dates, demo, rows, regional, missing, observations: new Map(observations) }
}
export type RotationReport = ReturnType<typeof rotationReport>

// Only fixed labels, exchange dates, constituent symbols and derived numbers.
// No stock names from search results, prices, provider errors or account context.
export function rotationEvidence(report: RotationReport, now = Date.now()): string | null {
  const { regional, rows, dates } = report
  if (report.demo || !regional || rows.length < minimumSectors) return null
  if (rotationCalendar(now).some((date, i) => dates[i] !== date)) return null
  const n = (value: number) => value.toFixed(2).replace('.', ',')
  const list = (r: Returns) => [r[5], r[21], r[63], r.prior].map(n).join(' / ')
  const flip = (r: Returns) =>
    reversal(r) === 1 ? 'a favore Europa' : reversal(r) === -1 ? 'a favore USA' : 'no'
  const line = (p: Comparison) =>
    `Europa % ${list(p.eu)}; USA % ${list(p.us)}; Europa meno USA pp ${list(p.gap)}; inversione: ${flip(p.gap)}.`
  const relative = (r: Returns) =>
    `${n(r.prior)} → ${n(r[21])} pp` +
    (reversal(r) === 1 ? ' (passa sopra)' : reversal(r) === -1 ? ' (passa sotto)' : '')
  const evidence = [
    `EODHD. Chiusure USA rettificate in USD. Ordine: 5, 21, 63 sedute (dal ${dates[5]}, ${dates[21]}, ${dates[63]} al ${dates[0]}); poi 21 precedenti (${dates[42]} → ${dates[21]}).`,
    `Campione fisso: ${rows.length}/${rotationSectors.length} settori completi, 3 titoli per lato, 64 chiusure nelle stesse date. Peso uguale dei titoli a inizio periodo e dei settori nella propria area. Inversione solo tra le due finestre di 21, da almeno 1 pp da un lato ad almeno 1 pp dall’altro. Scarti settoriali rispetto al proprio paniere regionale.`,
    `Aree nel campione. ${line(regional)}`,
    ...rows.map(
      ({ sector, relative: rel, breadth, ...pair }) =>
        `${sector.name} (${Object.keys(sector.eu).join(',')} vs ${Object.keys(sector.us).join(',')}). ${line(pair)} Scarto precedente → attuale: Europa ${relative(rel!.eu)}; USA ${relative(rel!.us)}. Titoli sopra la media del settore opposto a 21 sedute: Europa ${breadth.eu[21]}/3, USA ${breadth.us[21]}/3.`,
    ),
    'Europa = ADR europei quotati negli USA, cambio incluso; USA = azioni statunitensi. Campione ristretto, non indici: imprese globali, attività non identiche, industria include anche tubi per energia. Nessuna conclusione sui settori esclusi, sui flussi di capitale, sulle cause o sulle prospettive.',
  ].join('\n')
  return evidence.length < 5200 ? evidence : null
}
