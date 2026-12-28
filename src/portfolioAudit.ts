import { marketDate, validCode, type Report } from './market.ts'
import { marketData, MarketError } from './marketData.ts'
import { conflict as discrepancy, reconcile } from './reconciliation.ts'
import { preferEuler, reportGap } from './sourcePriority.ts'
import { validIsin } from './isin.ts'

export type Instrument = { code: string; name: string; isin?: string; currency: string }
type Check = { source: string; issue?: string; report?: Report; conflict?: boolean }

// Compare both originals. A provider's missing field is not permission to
// stitch together a synthetic statement or replace a different share class.
export async function auditInstrument(item: Instrument, signal: AbortSignal) {
  const { code, isin, currency } = item
  if (!validCode(code) || currency !== (code.endsWith('.US') ? 'USD' : 'EUR'))
    throw Error('Verifica listino e valuta.')
  const day = marketDate(code, Date.now())
  const checks: Check[] = []
  let stop = false
  for (const euler of [preferEuler(code), !preferEuler(code)]) {
    signal.throwIfAborted()
    const source = euler ? 'Eulerpool' : 'EODHD'
    try {
      const r = await marketData<Report>({ action: euler ? 'eulerReport' : 'report', code }, signal)
      signal.throwIfAborted()
      if (!r?.code || !Array.isArray(r.yearly) || !Array.isArray(r.quarterly)) throw Error()
      const conflict =
        r.code !== code ||
        (!!r.exchange && r.exchange !== code.split('.')[1]) ||
        (euler ? r.source !== 'Eulerpool' : r.source !== undefined) ||
        (!!isin && !!r.isin && isin !== r.isin)
      if (conflict) {
        checks.push({ source, conflict: true, issue: 'Codice, ISIN, sede o fonte discordanti' })
        break
      }
      checks.push({ source, report: r, issue: reportGap(r, day) })
    } catch (error) {
      signal.throwIfAborted()
      checks.push({
        source,
        issue: error instanceof MarketError ? error.message : 'Fonte non raggiungibile o risposta non valida',
      })
      if (error instanceof MarketError && [401, 402, 403, 429].includes(error.status)) {
        stop = true
        break
      }
    }
  }
  const [a, b] = checks.map((c) => c.report)
  const comparison = a && b ? reconcile(a, b, day) : undefined
  const divergence = a && b && !comparison?.reason ? discrepancy(a, { base: a, other: b }, day) : undefined
  const conflict = checks.some((c) => c.conflict) || !!(a?.isin && b?.isin && a.isin !== b.isin)
  const identity = !!isin && validIsin(isin) && checks.some((c) => c.report?.isin === isin)
  const latest = (c: Check) => [c.report?.yearly[0]?.date ?? '', c.report?.quarterly[0]?.date ?? ''].sort()[1]
  const preferred = checks
    .filter((c) => !c.issue && c.report?.isin === isin)
    .sort((a, b) => latest(b).localeCompare(latest(a)))[0]
  const verdict = conflict
    ? 'Identità discordante'
    : !a && !b
      ? 'Nessun bilancio'
      : !identity
        ? 'Verifica ISIN nel dossier'
        : divergence
          ? `Divergenza oltre il 2% · ${divergence}`
          : !preferred
            ? 'Analisi parziale'
            : `${preferred.source} · ${comparison?.latest ? 'riscontro su ' + comparison.comparable + '/5 voci' : 'senza riscontro completo'}`
  return { checks, comparison, conflict, stop, verdict, at: Date.now() }
}
