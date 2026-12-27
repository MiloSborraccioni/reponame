import { validIsin } from '../src/isin.ts'
import { factset, ProviderError } from './factset.ts'

const day = 86_400_000
const permanentId = /^[0-9B-DF-HJ-NP-TV-Z]{6}-[RLS]$/
const marketTicker = /^(?=.{1,16}-[A-Z]{2,4}$)[A-Z0-9]+(?:[.-][A-Z0-9]+)*-[A-Z]{2,4}$/

export function validLiquidityId(id: string) {
  return permanentId.test(id) || marketTicker.test(id) || validIsin(id)
}

type Session = { date: string; price: number | null; volume: number | null }
const mean = (values: number[]) => values.reduce((sum, x) => sum + x, 0) / values.length

function metrics(series: Session[], size: 20 | 60) {
  if (series.length < size) return null
  const rows = series.slice(-size)
  const prices = rows.map((row) => row.price)
  const volumes = rows.map((row) => row.volume)
  let volatilityPct = null,
    maxDrawdownPct = null
  if (prices.every((price) => price !== null)) {
    const returns = prices.slice(1).map((price, i) => Math.log(price) - Math.log(prices[i]))
    const average = mean(returns)
    const variance = returns.reduce((sum, r) => sum + (r - average) ** 2, 0) / (returns.length - 1)
    volatilityPct = 100 * Math.sqrt(252 * variance)
    let peak = prices[0],
      drawdown = 0
    for (const price of prices) {
      peak = Math.max(peak, price)
      drawdown = Math.min(drawdown, price / peak - 1)
    }
    maxDrawdownPct = drawdown * 100
  }

  // Keep zero-volume sessions. Never close a gap by borrowing an older observation.
  let adv = null,
    medianVolume = null,
    dailyValue = null
  if (volumes.every((volume) => volume !== null)) {
    adv = mean(volumes)
    const sorted = volumes.toSorted((a, b) => a - b)
    medianVolume = (sorted[size / 2 - 1] + sorted[size / 2]) / 2
    if (prices.every((price) => price !== null)) {
      dailyValue = mean(volumes.map((volume, i) => volume * prices[i]))
    }
  }
  return { adv, medianVolume, dailyValue, volatilityPct, maxDrawdownPct }
}

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10)
function isDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    isoDate(Date.parse(value)) === value
  )
}

export async function liquidity(id: string) {
  const ids = id.trim().toUpperCase()
  if (!validLiquidityId(ids))
    throw new ProviderError('Usa un ticker con mercato FactSet, un ID permanente o un ISIN valido.')
  const now = Date.now()
  const startDate = isoDate(now - 130 * day)
  const today = isoDate(now)
  // Prices v1 defaults endDate to the previous regional close and currency to local.
  const response = await factset('/content/factset-prices/v1/prices', {
    ids,
    startDate,
    frequency: 'D',
    calendar: 'LOCAL',
    adjust: 'SPLIT',
  })
  if (
    !response ||
    typeof response !== 'object' ||
    !('data' in response) ||
    !Array.isArray(response.data) ||
    !response.data.length
  ) {
    throw new ProviderError('Storico FactSet non disponibile per questo identificativo.')
  }

  const byDate = new Map<string, Session>()
  let currency = '',
    fsymId = '',
    adjDate: string | null = null
  for (const row of response.data) {
    if (
      !row ||
      row.requestId !== ids ||
      typeof row.fsymId !== 'string' ||
      !permanentId.test(row.fsymId) ||
      !row.fsymId.endsWith('-R') ||
      (fsymId && row.fsymId !== fsymId) ||
      (ids.endsWith('-R') && row.fsymId !== ids)
    ) {
      throw new ProviderError('La risposta FactSet non identifica un’unica serie regionale.')
    }
    fsymId = row.fsymId
    if (
      typeof row.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(row.currency) ||
      (currency && currency !== row.currency)
    ) {
      throw new ProviderError('Valuta assente o non uniforme nello storico FactSet.')
    }
    currency = row.currency
    const { date, price, volume } = row
    if (!isDate(date) || date < startDate || date > today || byDate.has(date)) {
      throw new ProviderError('Data di seduta non valida o duplicata nello storico FactSet.')
    }
    if (row.adjDate != null) {
      if (!isDate(row.adjDate) || row.adjDate > today)
        throw new ProviderError('Data di rettifica non valida.')
      if (!adjDate || row.adjDate > adjDate) adjDate = row.adjDate
    }
    // Price.volume is in thousands, already split-adjusted with Price.price.
    if (
      (price != null && !(Number.isFinite(price) && price > 0 && price <= 1e12)) ||
      (volume != null &&
        !(Number.isFinite(volume) && volume >= 0 && volume * 1000 <= Number.MAX_SAFE_INTEGER))
    ) {
      throw new ProviderError('Prezzo o volume non valido nello storico FactSet.')
    }
    byDate.set(date, { date, price: price ?? null, volume: volume == null ? null : volume * 1000 })
  }
  const series = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-60)
  const lastClose = series.findLast((s): s is Session & { price: number } => s.price !== null)
  if (!lastClose) throw new ProviderError('Nessuna chiusura disponibile nello storico FactSet.')
  const ageDays = Math.floor((now - Date.parse(lastClose.date)) / day)
  return {
    id: ids,
    fsymId,
    currency,
    adjDate,
    asOf: series.at(-1)!.date,
    lastClose,
    ageDays,
    stale: ageDays > 5,
    series,
    d20: metrics(series, 20),
    d60: metrics(series, 60),
  }
}
