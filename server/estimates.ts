import { factset, ProviderError } from './factset.ts'

const metrics = ['EPS', 'SALES', 'EBITDA'] as const
const lag = 7 // Allow weekends and holidays, never look forward or carry older snapshots.

function daysBefore(date: string, days: number) {
  return new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10)
}

function isDay(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    daysBefore(value, 0) === value
  )
}

const finite = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

function observation(raw: unknown, id: string) {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const metric = metrics.find((m) => m === r.metric)
  const { requestId, fsymId, periodicity, relativePeriod, estimateDate, fiscalEndDate } = r
  if (
    requestId !== id ||
    typeof fsymId !== 'string' ||
    !/^[A-Z0-9]{6}-R$/.test(fsymId) ||
    periodicity !== 'ANN' ||
    !metric ||
    !isDay(estimateDate) ||
    !isDay(fiscalEndDate) ||
    (relativePeriod !== 1 && relativePeriod !== 2 && relativePeriod !== 3)
  )
    return null

  // ESTIMATE requests native values. A conflicting adjustment currency is not comparable.
  const code = r.currency === 'ESTIMATE' || r.currency == null ? r.estimateCurrency : r.currency
  const currency =
    typeof code === 'string' &&
    /^[A-Z]{3}$/.test(code) &&
    (r.estimateCurrency == null || r.estimateCurrency === code)
      ? code
      : null
  const count = finite(r.estimateCount)
  const statistic = (value: unknown) => (count === 0 ? null : finite(value))
  const deviation = statistic(r.standardDeviation)
  return {
    fsymId,
    metric,
    relativePeriod,
    estimateDate,
    fiscalEndDate,
    currency,
    mean: statistic(r.mean),
    median: statistic(r.median),
    low: statistic(r.low),
    high: statistic(r.high),
    standardDeviation: deviation !== null && deviation >= 0 ? deviation : null,
    estimateCount: count !== null && Number.isSafeInteger(count) && count >= 0 ? count : null,
  }
}

type Observation = NonNullable<ReturnType<typeof observation>>

function revision(current: Observation, history: Observation[], days: number) {
  if (!current.currency || current.mean === null) return null
  const cutoff = daysBefore(current.estimateDate, days)
  const earliest = daysBefore(cutoff, lag)
  // Across a fiscal roll, today's FY2 may have been FY3. Match actual ends, not labels.
  const matches = history.filter(
    (old) =>
      old.estimateDate <= cutoff &&
      old.estimateDate >= earliest &&
      old.fsymId === current.fsymId &&
      old.metric === current.metric &&
      old.fiscalEndDate === current.fiscalEndDate,
  )
  const [base, next] = matches
  if (
    !base ||
    next?.estimateDate === base.estimateDate ||
    base.currency !== current.currency ||
    base.mean === null ||
    base.mean === 0
  )
    return null
  const changePct = ((current.mean - base.mean) / Math.abs(base.mean)) * 100
  return Number.isFinite(changePct) ? { estimateDate: base.estimateDate, mean: base.mean, changePct } : null
}

export async function estimates(id: string) {
  const endDate = new Date().toISOString().slice(0, 10)
  const startDate = daysBefore(endDate, 90 + 2 * lag)
  const response = await factset('/content/factset-estimates/v2/rolling-consensus', {
    ids: id,
    metrics: metrics.join(','),
    startDate,
    endDate,
    frequency: 'D',
    periodicity: 'ANN',
    relativeFiscalStart: '1',
    relativeFiscalEnd: '3',
    currency: 'ESTIMATE',
  })
  if (!response || typeof response !== 'object' || !('data' in response) || !Array.isArray(response.data)) {
    throw new ProviderError('Risposta FactSet Estimates non valida.')
  }
  const history = response.data
    .map((r: unknown) => observation(r, id))
    .filter((r): r is Observation => !!r && r.estimateDate >= startDate && r.estimateDate <= endDate)
    .sort((a, b) => b.estimateDate.localeCompare(a.estimateDate))
  const earliest = daysBefore(endDate, lag)
  const asOf = history.find((r) => r.relativePeriod <= 2 && r.estimateDate >= earliest)?.estimateDate ?? null
  // Never fill holes in today's snapshot with yesterday's (possibly pre-roll) values.
  const current = history.filter((r) => r.estimateDate === asOf)
  const ids = new Set(current.map((r) => r.fsymId))
  if (ids.size > 1 || (ids.size === 1 && id.endsWith('-R') && !ids.has(id))) {
    throw new ProviderError('Titolo non univoco o diverso da quello richiesto in FactSet Estimates.')
  }
  const rows = [1, 2].flatMap((relativePeriod) =>
    metrics.flatMap((metric) => {
      const candidates = current.filter((r) => r.relativePeriod === relativePeriod && r.metric === metric)
      if (candidates.length !== 1) return []
      const row = candidates[0]
      return [{ ...row, revision30: revision(row, history, 30), revision90: revision(row, history, 90) }]
    }),
  )
  return { id, asOf, rows }
}
