import { calendarDate, fmt } from './book.ts'
import { averageReturn, marketDetails, metric, statementDetails, type Datum } from './companyEvidence.ts'
import { annualGrowth, financialSeries, hasQuarterlyCadence, priorYear } from './financialMetrics.ts'
import { validIsin } from './isin.ts'
import {
  marketDate,
  reportingCurrency,
  statementIssuer,
  validCode,
  type ListingMatch,
  type Period,
  type Report,
} from './market.ts'
import { marketData, MarketError, paceAnalysis } from './marketData.ts'
import { reportIdentity, sectorModel, validPeriodDates } from './opportunityReview.ts'
import { conflict, counterpart } from './reconciliation.ts'
import { HistoryConflict, researchHistory, type HistorySeries } from './researchHistory.ts'
import { align, risk } from './riskLabModel.ts'
import { lastSession, validPrice } from './session.ts'
import { prioritizedReport } from './sourcePriority.ts'
import { statementFacts, tolerance } from './statementFacts.ts'
import { askOnline } from './askOnline.ts'
import {
  batchSize,
  parseResearch,
  validResearch,
  type CompanyView,
  type Research,
} from './investmentProtocol.ts'

export type Target = { code: string; isin?: string; accounts?: Accounts; series?: HistorySeries }
type Accounts = Awaited<ReturnType<typeof prioritizedReport>>
type Services = { market: boolean; eulerpool: boolean }
export type Finding = {
  code: string
  profile: string
  observations: Datum[]
  details?: Datum[]
  sources: string[]
  limits: string[]
  tests: string[]
  view?: CompanyView
}
export type Investigation = {
  findings: Finding[]
  summaries: { codes: string[]; text: string }[]
  issue?: string
}
export const questionDefault =
  'Quale opportunità è sostenuta dai conti? Verifica vantaggio competitivo, fossato, valutazione, catalizzatori e rischi.'
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86400000
const denied = (e: unknown) => e instanceof MarketError && [401, 402, 403, 429].includes(e.status)

function observe(f: Finding, label: string, n: number | null, unit = '%') {
  if (n !== null && Number.isFinite(n) && Math.abs(n) < 1e7)
    f.observations.push({ label, value: `${fmt(n, 2)}${unit}` })
}
// Stop at the first missing or ambiguous fiscal year. Never infer durability
// from a hand-picked series of profitable observations.
function years(report: Report, today: string) {
  const rows: Period[] = []
  let p: Period | undefined = report.yearly[0]
  if (
    !p ||
    days(p.date, today) > 550 ||
    report.yearly.slice(1).some((row) => !calendarDate(row.date) || row.date >= report.yearly[0].date)
  )
    return rows
  while (
    p &&
    rows.length < 5 &&
    p.currency === reportingCurrency(report) &&
    validPeriodDates(p, report.asOf)
  ) {
    rows.push(p)
    const prior = priorYear(p.date, report.yearly)
    p = prior.length === 1 ? prior[0] : undefined
  }
  return rows
}

function quarters(report: Report, today: string) {
  const rows = report.quarterly
  const pairs: [Period, Period][] = []
  const valid = (p: Period) => p.currency === reportingCurrency(report) && validPeriodDates(p, report.asOf)
  if (
    !hasQuarterlyCadence(rows) ||
    !valid(rows[1]) ||
    days(rows[0].date, today) > 210 ||
    rows.slice(1).some((row) => !calendarDate(row.date) || row.date >= rows[0].date)
  )
    return pairs
  for (const q of rows.slice(0, 4)) {
    const prior = priorYear(q.date, rows)
    const last = pairs.at(-1)
    if (
      !valid(q) ||
      rows.filter((p) => p.date === q.date).length !== 1 ||
      prior.length !== 1 ||
      !valid(prior[0]) ||
      (last && (!hasQuarterlyCadence([last[0], q]) || !hasQuarterlyCadence([last[1], prior[0]])))
    )
      break
    pairs.push([q, prior[0]])
  }
  return pairs
}

function fundamentals(f: Finding, accounts: Accounts, today: string) {
  const { report: r, pair } = accounts
  if (!calendarDate(r.asOf) || r.asOf > today || conflict(r, pair, today)) {
    f.limits.push('Bilanci non confrontabili o data della fonte non valida.')
    return
  }
  const periods = years(r, today)
  const interim = quarters(r, today)
  // Reconciliation checks the latest reports. Historical trends also depend
  // on older dates; compare only like-for-like items, never fill vendor gaps.
  const other = counterpart(r, pair)
  const disputed = (rows: Period[], frequency: 'yearly' | 'quarterly') =>
    other &&
    rows.some(({ date }) => {
      if (!other[frequency].some((p) => p.date === date)) return false
      const result = statementFacts([r, other], frequency, date, today)
      return result.facts?.some((v) => v.gap !== null && v.gap > tolerance)
    })
  if (disputed(periods, 'yearly') || disputed(interim.flat(), 'quarterly')) {
    f.limits.push('Bilanci discordanti nei periodi di confronto: trend e rapporti esclusi.')
    return
  }
  f.profile = [r.name, r.sector, r.industry].filter(Boolean).join(' · ').slice(0, 210)
  const specialist = sectorModel(`${r.industry ?? ''} ${r.sector ?? ''}`)
  const source = r.source ?? 'EODHD'
  const a = periods[0]
  f.sources.push(`${source} · ${r.statementCode ?? r.code} · fonte ${r.asOf} · ${reportingCurrency(r)}`)
  if (r.warnings?.length || accounts.note) f.limits.push('Copertura parziale segnalata dalla fonte.')
  if ([...periods, ...interim.flat()].some((p) => !p.filed))
    f.limits.push('Non tutte le date di deposito sono disponibili.')
  if (specialist) {
    const missing = {
      bank: 'CET1 e crediti deteriorati',
      insurance: 'Solvency II e combined ratio',
      property: 'LTV, occupazione e FFO per azione',
      financial: 'Requisiti patrimoniali del comparto',
    }
    f.limits.push(
      `Modello specialistico: niente test su cassa o leva industriale. ${missing[specialist]} non verificati.`,
    )
  }
  if (!a) f.limits.push('Esercizio recente univoco non verificato.')
  else {
    f.sources.push(`Esercizi consecutivi ${periods.at(-1)!.date} → ${a.date}`)
    const sales = metric(periods, 'revenue').change
    const income = metric(periods, 'income')
    const equity = metric(periods, 'equity').value
    const margin = metric(periods, 'operatingMargin')
    observe(f, 'Ricavi a/a', sales)
    observe(f, 'Utile a/a', income.change)
    observe(f, 'Ricavi CAGR 3 anni', annualGrowth(periods, 'revenue', 3))
    observe(f, 'Utile CAGR 3 anni', annualGrowth(periods, 'income', 3))
    if (income.value !== null && income.value <= 0) f.limits.push('Ultimo esercizio senza utile positivo.')
    if (equity !== null && equity <= 0) f.limits.push('Patrimonio non positivo: ROE non significativo.')
    observe(f, 'ROE su capitale medio', averageReturn(periods, 'equity'))
    if (specialist) {
      observe(f, 'Patrimonio / attivo', metric(periods, 'equityRatio').value)
      f.tests.push(
        specialist === 'insurance'
          ? 'Verifica solvibilità e costo dei sinistri nel tempo.'
          : specialist === 'property'
            ? 'Verifica occupazione, FFO per azione e costo del debito.'
            : 'Verifica la tenuta del ROE, il costo del rischio e i requisiti di capitale.',
      )
    } else {
      observe(f, 'Margine operativo', margin.value)
      observe(f, 'Margine a/a', margin.change, ' pp')
      observe(f, 'FCF / ricavi', metric(periods, 'fcfMargin').value)
      observe(f, 'FCF / utile', metric(periods, 'conversion').value)
      observe(f, 'Debito netto / patrimonio', metric(periods, 'leverage').value)
      const margins = financialSeries(periods, 'operatingMargin').points.map((p) => p.value)
      if (
        periods.length >= 3 &&
        margins.every((v): v is number => v !== null) &&
        periods.every((p) => Number.isFinite(p.fcf))
      ) {
        const positive = periods.filter((p) => p.fcf! > 0).length
        const low = Math.min(...margins)
        observe(f, 'Margine minimo', low)
        observe(f, 'Escursione margine', Math.max(...margins) - low, ' pp')
        f.observations.push({ label: 'Esercizi con FCF positivo', value: `${positive}/${periods.length}` })
        f.tests.push(
          positive === periods.length && low > 0
            ? 'Margini e cassa positivi in tutti gli esercizi osservati. Per distinguere vantaggio e ciclo confronta prezzi, volumi e margini dei concorrenti.'
            : 'La continuità di margini e cassa non è confermata. Separa investimenti, capitale circolante ed erosione competitiva.',
        )
      } else f.limits.push('Per la persistenza servono almeno tre esercizi consecutivi con margini e cassa.')
      if (sales != null && sales > 0 && margin.change != null && margin.change < 0)
        f.tests.push(
          'Ricavi in crescita ma margine in calo: verifica se la crescita richiede sconti o maggiori costi.',
        )
      const cash = metric(periods, 'operatingCash').value
      if (income.value !== null && income.value > 0 && cash !== null && cash <= 0)
        f.tests.push(
          'Utile positivo ma cassa operativa non positiva: verifica incassi e capitale circolante.',
        )
    }
  }
  const latest = interim[0]
  if (latest) {
    const income = metric(latest, 'income')
    f.sources.push(`Trimestre ${latest[0].date} vs ${latest[1].date}`)
    observe(f, 'Ricavi trim. a/a', metric(latest, 'revenue').change)
    observe(f, 'Utile trim. a/a', income.change)
    if (!specialist) observe(f, 'Margine trim. a/a', metric(latest, 'operatingMargin').change, ' pp')
    if (income.value !== null && income.value <= 0) f.limits.push('Ultimo trimestre senza utile positivo.')
  } else f.limits.push('Trimestre recente con confronto a/a non verificato.')
  f.details = statementDetails(periods, interim, specialist)
  if (
    !r.statementCode &&
    r.pe !== null &&
    Number.isFinite(r.pe) &&
    r.pe > 0 &&
    r.pe < 1e5 &&
    days(r.asOf, today) <= 14
  ) {
    observe(f, 'P/E della fonte', r.pe, '×')
    f.tests.push(
      'Stress ipotetico: se il P/E si comprime del 20%, a prezzo invariato servirebbe un aumento dell’utile per azione del 25%.',
    )
  } else f.limits.push('P/E recente del listino non disponibile.')
}

function market(f: Finding, series: HistorySeries, now: number) {
  if (series.code !== f.code || series.basis !== 'adjusted') {
    f.limits.push('Rettifiche non verificate: niente rendimento o rischio storico.')
    return
  }
  const last = lastSession(f.code, now)
  const rows = series.history.slice(-253)
  if (
    rows.some(
      (r, i) =>
        !calendarDate(r.date) ||
        r.date > last ||
        (i > 0 && rows[i - 1].date >= r.date) ||
        !validPrice(r.adjusted),
    )
  )
    throw Error()
  const { dates, returns } = align(
    [rows.map((r) => ({ date: r.date, adjusted: r.adjusted! }))],
    [false],
    null,
    252,
  )
  const stats = risk(returns, [1], 95)
  f.sources.push(
    `${series.source ?? 'Fonte non indicata'} · ${f.code} · rettificate in ${f.code.endsWith('.US') ? 'USD' : 'EUR'} · ${dates[0]} → ${dates.at(-1)}`,
  )
  if (dates.at(-1) !== last) f.limits.push(`Storico non aggiornato alla chiusura del ${last}.`)
  for (const n of [21, 63, 252])
    if (rows.length > n)
      observe(f, `${n} intervalli`, 100 * (rows.at(-1)!.adjusted! / rows.at(-1 - n)!.adjusted! - 1))
  observe(f, 'Volatilità annua', 100 * stats.volatility)
  observe(f, 'Calo massimo', 100 * stats.drawdown)
  f.details = [
    ...marketDetails(
      dates,
      rows.map((r) => r.adjusted!),
      stats,
    ),
    ...(f.details ?? []),
  ]
}

export async function investigateCompany(target: Target, services: Services, signal: AbortSignal) {
  const { code, isin } = target
  const f: Finding = { code, profile: '', observations: [], sources: [], limits: [], tests: [] }
  const reject = (): { finding: Finding; stop: boolean } => ({
    finding: {
      code,
      profile: '',
      observations: [],
      tests: [],
      sources: [],
      limits: ['Sede o ISIN non confermati. Analisi sospesa.'],
    },
    stop: false,
  })
  signal.throwIfAborted()
  const issuer = statementIssuer(code)
  if (!validCode(code) || (isin && (!validIsin(isin) || (issuer && issuer.isin !== isin)))) return reject()
  let stop = false
  let verifiedIsin: string | undefined
  try {
    const accounts = target.accounts ?? (await prioritizedReport(code, services, signal))
    signal.throwIfAborted()
    stop = !!accounts.stop
    const { report: r } = accounts
    const other = counterpart(r, accounts.pair)
    if (
      r.code !== code ||
      !reportIdentity(r) ||
      (isin && r.isin !== isin) ||
      (issuer && issuer.isin !== r.isin) ||
      (r.statementCode && issuer?.code !== r.statementCode) ||
      (other &&
        (other.code !== code || other.exchange !== r.exchange || (other.isin && other.isin !== r.isin)))
    )
      return { ...reject(), stop }
    verifiedIsin = r.isin ?? undefined
    // A missing identifier cannot disprove a separately identified report,
    // but no figure from the unidentified source can corroborate or fill it.
    const unverified = other && !other.isin
    if (unverified) f.limits.push(`${other.source ?? 'EODHD'}: bilancio senza ISIN escluso dal confronto.`)
    fundamentals(f, unverified ? { report: r } : accounts, marketDate(code, Date.now()))
  } catch (e) {
    signal.throwIfAborted()
    stop ||= denied(e)
    f.limits.push('Bilanci non disponibili: vantaggio e valutazione non verificabili.')
  }
  if (!stop)
    try {
      const identity = verifiedIsin ?? isin ?? issuer?.isin
      const series = target.series ?? (await researchHistory(code, services, signal, identity))
      signal.throwIfAborted()
      stop = !!series.stopped
      if (
        series.code !== code ||
        (series.isin && (!validIsin(series.isin) || (identity && series.isin !== identity)))
      )
        return { ...reject(), stop }
      if (isin && !verifiedIsin && !series.isin) {
        // An EODHD price series alone cannot establish a position's identity.
        if (stop || !services.market) return { ...reject(), stop }
        const matches = await marketData<ListingMatch[]>(
          { action: 'lookup', query: code.split('.')[0] },
          signal,
        )
        signal.throwIfAborted()
        const exact = matches.filter((m) => m.code === code)
        if (
          exact.length !== 1 ||
          exact[0].isin !== isin ||
          exact[0].currency !== (code.endsWith('.US') ? 'USD' : 'EUR')
        )
          return reject()
      }
      market(f, series, Date.now())
    } catch (e) {
      signal.throwIfAborted()
      if (e instanceof HistoryConflict) return reject()
      stop ||= denied(e)
      f.limits.push('Storico rettificato assente o troppo discontinuo.')
    }
  if (!f.observations.length) {
    delete f.details
    f.limits.push('Dati insufficienti per la lettura AI.')
  }
  return { finding: f, stop }
}

export function evidenceOf(f: Finding) {
  // Keep caveats and provenance ahead of optional history. Never cut a
  // number, unit or qualification in half to fit the research protocol.
  const line = (d: Datum) => `${d.label}: ${d.value}`
  const parts = [
    ...f.limits,
    ...f.sources,
    f.profile,
    ...f.observations.map(line),
    ...f.tests,
    ...(f.details ?? []).map(line),
  ]
  let facts = ''
  for (const part of parts) {
    if (!part.trim()) continue
    const next = facts ? `${facts} | ${part}` : part
    if (next.length <= 3000) facts = next
  }
  return { code: f.code, facts: facts || 'Dati insufficienti per la lettura AI.' }
}
export async function interpretResearch(research: Research, question: string, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!validResearch(research)) throw Error('Dati di ricerca non validi.')
  const reply = await askOnline(question.trim() || questionDefault, research, signal, 'research')
  signal.throwIfAborted()
  return parseResearch(reply, research)
}

export async function investigate(
  targets: Target[],
  services: Services,
  question: string,
  ai: boolean,
  signal: AbortSignal,
  progress: (s: string) => void,
  display: (result: Investigation) => void,
  rotation?: () => string | undefined,
) {
  if (!targets.length || targets.length > 15 || new Set(targets.map((t) => t.code)).size !== targets.length)
    throw Error('Seleziona da 1 a 15 titoli distinti.')
  paceAnalysis(signal, progress)
  const findings: Finding[] = []
  for (const [i, target] of targets.entries()) {
    progress(`${i + 1}/${targets.length} · ${target.code} · bilanci e storico`)
    const { finding, stop } = await investigateCompany(target, services, signal)
    signal.throwIfAborted()
    findings.push(finding)
    display({
      findings: [...findings],
      summaries: [],
      issue: stop ? 'Limite o accesso della fonte: recupero sospeso. Restano i dati già letti.' : undefined,
    })
    if (stop) return
  }
  if (ai) await interpretFindings(findings, question, signal, progress, display, rotation)
}

// A follow-up uses only the dated observations, never the previous model's claims.
export async function interpretFindings(
  snapshot: Finding[],
  question: string,
  signal: AbortSignal,
  progress: (s: string) => void,
  display: (result: Investigation) => void,
  rotation?: () => string | undefined,
) {
  const findings = snapshot.map((f): Finding => ({ ...f, view: undefined }))
  const summaries: Investigation['summaries'] = []
  let issue = ''
  const usable = findings.filter((f) => f.observations.length)
  for (let i = 0; i < usable.length; i += batchSize) {
    const group = usable.slice(i, i + batchSize)
    progress(`OpenAI · ${group.map((f) => f.code).join(', ')}`)
    try {
      const context = rotation?.()
      const view = await interpretResearch(
        { kind: 'companies', companies: group.map(evidenceOf), ...(context && { rotation: context }) },
        question,
        signal,
      )
      summaries.push({ codes: group.map((f) => f.code), text: view.summary })
      for (const f of group) findings[findings.indexOf(f)] = { ...f, view: view.companies[f.code] }
    } catch {
      signal.throwIfAborted()
      issue = 'Lettura OpenAI non disponibile o incompleta. Mostro le verifiche locali.'
    }
    signal.throwIfAborted()
    display({ findings: [...findings], summaries: [...summaries], issue })
    if (issue) break
  }
}
