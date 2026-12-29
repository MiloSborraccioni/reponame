import { total, type Position } from './book.ts'
import { validIsin } from './isin.ts'
import { listing, type ListingMatch } from './market.ts'
import { marketData, MarketError } from './marketData.ts'
import { HistoryUnavailable, researchHistory, type HistorySeries } from './researchHistory.ts'
import { align, basketLimit, percentiles, risk, simulate } from './riskLabModel.ts'
import { preferEuler } from './sourcePriority.ts'
import { lastSession } from './session.ts'

type Feeds = { market: boolean; eulerpool: boolean }
type Series = Parameters<typeof align>[0][number]
type Sample = ReturnType<typeof align>

function scenarios({ returns, dates }: Sample, values: number[]) {
  const { daily, volatility, drawdown, varLoss, es } = risk(returns, values, 95)
  const median = percentiles.indexOf(50)
  const fan = simulate(volatility, daily).map((p) => ({
    low: p[0],
    mid: p[median],
    high: p.at(-1)!,
  }))
  return {
    from: dates[0],
    to: dates.at(-1)!,
    sessions: daily.length,
    volatility,
    drawdown,
    varLoss,
    es,
    fan,
  }
}

export type AssistedRisk = {
  summary: string
  coverage: number
  included: number
  covered: number[]
  delayed: boolean
  count: number
  largest: number
  stress: number
  stopped: boolean
  sources: string[]
  simulation: ReturnType<typeof scenarios> | null
}

// Never round partial coverage up to 100%, even for a tiny excluded holding.
export function coverageLabel(share: number, partial: boolean) {
  if (partial && share >= 0.99995) return '>99,99% (parziale)'
  if (partial && share < 0.00005) return '<0,01%'
  return percent(share)
}

function percent(value: number) {
  const n = value * 100
  return (Math.abs(n) > 99999 ? n.toExponential(2) : n.toFixed(2)).replace('.', ',') + '%'
}

// Only derived percentages, validated dates and fixed methodology text leave this module for AI.
function describe(data: Omit<AssistedRisk, 'summary'>) {
  const { coverage, included, count, largest, stress, simulation: s } = data
  const partial = included > 0 && included < count
  const scope = [
    `Paniere selezionato: peso massimo ${percent(largest)}; stress deterministico −10% sulla sola posizione maggiore: ${percent(stress)} sul paniere.`,
    `Copertura storica: ${coverageLabel(coverage, partial)} del valore, ${percent(included / count)} delle posizioni.`,
    'Cambi costanti, rischio valutario escluso.',
  ].join(' ')
  if (!s) return `${scope} Storico rettificato comune insufficiente o non verificabile: nessuna simulazione.`
  const { low, mid, high } = s.fan.at(-1)!
  return [
    scope,
    `Solo quota coperta, pesi rinormalizzati costanti, chiusure rettificate comuni ${s.from}–${s.to} (${s.sessions} intervalli).`,
    `Volatilità annua ${percent(s.volatility)}, calo massimo ${percent(s.drawdown)}, perdite per seduta al 95%: VaR ${percent(s.varLoss)}, ES ${percent(s.es)}.`,
    `Monte Carlo a 126 sedute: 5° percentile ${percent(low)}, mediana ${percent(mid)}, 95° percentile ${percent(high)}.`,
    'Ricampionamento indipendente delle sedute storiche, media inclusa; ignora cambi di regime. Scenari, non previsioni.',
  ].join(' ')
}

function adjusted(series: HistorySeries): Series | undefined {
  if (series.basis !== 'adjusted') return
  const prices = series.history
    .slice(-1800)
    .flatMap(({ date, adjusted }) => (adjusted === undefined ? [] : [{ date, adjusted }]))
  if (prices.length >= 41) return prices
}

function denied(error: unknown) {
  return error instanceof MarketError && [401, 402, 403, 429].includes(error.status)
}
async function load(
  row: Position,
  code: string,
  feeds: Feeds,
  signal: AbortSignal,
  included: Series[],
): Promise<{ prices: Series; source: string; stopped?: boolean } | undefined> {
  if (!row.isin || !validIsin(row.isin)) return
  let fallback: Series | undefined
  let verified = false
  // Request one source at a time: a denial on the second call must not be
  // hidden by the first source's usable but unadjusted series.
  if (feeds.eulerpool && preferEuler(code)) {
    const first = await researchHistory(code, { market: false, eulerpool: true }, signal, row.isin).catch(
      (error) => {
        if (error instanceof HistoryUnavailable && feeds.market) return null
        throw error
      },
    )
    signal.throwIfAborted()
    if (first) {
      // Even a raw series authenticates the exact ISIN, listing and currency.
      verified = true
      fallback = adjusted(first)
      if (fallback && (!feeds.market || fallback.at(-1)!.date === lastSession(code, Date.now())))
        return { prices: fallback, source: 'Eulerpool' }
    }
  }
  if (!feeds.market) return
  if (!verified) {
    // EODHD bars have no identity of their own. Only send the ticker and
    // require one exact local match before requesting the adjusted series.
    const matches = await marketData<ListingMatch[]>({ action: 'lookup', query: code.split('.')[0] }, signal)
    signal.throwIfAborted()
    const exact = matches.filter((item) => item.code === code)
    if (exact.length !== 1 || exact[0].isin !== row.isin || exact[0].currency !== row.currency) return
  }
  try {
    const series = await researchHistory(code, { market: true, eulerpool: false }, signal, row.isin)
    signal.throwIfAborted()
    const prices = adjusted(series)
    // Compare intact series: never splice adjustment conventions or lose
    // most of the sample to gain a single observation.
    if (
      prices &&
      (!fallback ||
        (prices.at(-1)!.date > fallback.at(-1)!.date &&
          prices.length >= Math.min(253, fallback.length) * 0.95))
    ) {
      if (fallback) {
        const candidate = [...included, prices]
        align(
          candidate,
          candidate.map(() => false),
          null,
          252,
        )
      }
      return { prices, source: 'EODHD' }
    }
  } catch (error) {
    signal.throwIfAborted()
    if (!fallback) throw error
    return { prices: fallback, source: 'Eulerpool', stopped: denied(error) }
  }
  if (fallback) return { prices: fallback, source: 'Eulerpool' }
}

export async function assistedRisk(
  rows: Position[],
  feeds: Feeds,
  signal: AbortSignal,
  progress: (text: string) => void,
): Promise<AssistedRisk> {
  signal.throwIfAborted()
  const nav = total(rows.map((r) => r.value))
  if (!rows.length || rows.length > basketLimit || !Number.isFinite(nav) || rows.some((r) => !(r.value > 0)))
    throw Error('Seleziona da una a quindici posizioni con valore positivo.')

  const codes = rows.map((r) => listing(r))
  const series: Series[] = []
  const values: number[] = []
  const covered: number[] = []
  const sources = new Set<string>()
  let sample: Sample | undefined
  let stopped = false
  for (const [i, row] of rows.entries()) {
    const code = codes[i]
    if (stopped || (!feeds.market && !feeds.eulerpool)) break
    if (!code || codes.indexOf(code) !== codes.lastIndexOf(code)) continue
    progress(`Verifica storico · ${i + 1}/${rows.length}`)
    signal.throwIfAborted()
    try {
      const result = await load(row, code, feeds, signal, series)
      signal.throwIfAborted()
      if (!result) continue
      if (result.stopped) stopped = true
      // Rows arrive in weight order. A short or incompatible history should
      // not invalidate the larger positions already retained.
      const candidate = [...series, result.prices]
      sample = align(
        candidate,
        candidate.map(() => false),
        null,
        252,
      )
      series.push(result.prices)
      values.push(row.value)
      covered.push(i)
      sources.add(result.source)
    } catch (error) {
      signal.throwIfAborted()
      if (denied(error)) {
        stopped = true
        break
      }
    }
  }
  signal.throwIfAborted()
  const largest = Math.max(...rows.map((r) => r.value)) / nav
  const data = {
    coverage: total(values) / nav,
    included: values.length,
    covered,
    delayed: covered.some((index, i) => series[i].at(-1)!.date < lastSession(codes[index], Date.now())),
    count: rows.length,
    largest,
    stress: -0.1 * largest,
    stopped,
    sources: [...sources],
    simulation: sample ? scenarios(sample, values) : null,
  }
  return { ...data, summary: describe(data) + (data.delayed ? ' Manca almeno una chiusura recente.' : '') }
}
