import { calendarDate, fmt, pct, today, type Book, type Position, type Thesis } from './book.ts'
import { financialSeries, hasQuarterlyCadence, priorYear, type FinancialMetric } from './financialMetrics.ts'
import { validIsin } from './isin.ts'
import { listing, listingVenue, reportingCurrency, type Period, type Report } from './market.ts'
import { validPeriodDates } from './opportunityReview.ts'
import { reasons } from './priorities.ts'
import { conflict } from './reconciliation.ts'
import type { prioritizedReport } from './sourcePriority.ts'
import { impliedGrowth, savedScenarios } from './valuationPaths.ts'

export const draftFields = {
  idea: 'Tesi',
  watch: 'Indicatori',
  invalid: 'Invalidazione',
} as const
export type Draft = Pick<Thesis, keyof typeof draftFields>

export function reportCode(s: Position) {
  return s.isin && validIsin(s.isin) ? listing(s) : ''
}

const age = (date: string, day: string) => (Date.parse(day) - Date.parse(date)) / 86_400_000

function periodEvidence(report: Report, annual: boolean, currency: string, day: string, gaps: string[]) {
  const label = annual ? 'Esercizio' : 'Trimestre'
  const rows = annual ? report.yearly : report.quarterly
  const warn = (why: string) => gaps.push(`${label}: ${why}.`)
  if (!rows.length) {
    warn('non disponibile')
    return
  }
  if (rows.some((p) => !calendarDate(p.date))) {
    warn('chiusura non verificabile')
    return
  }
  const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date))
  const current = sorted[0]
  const invalid = (p: Period) => {
    if (p.currency !== currency) return `valuta diversa o assente, attesa ${currency}`
    if (p.date > report.asOf) return 'chiusura successiva alla data della fonte'
    if (!validPeriodDates(p, report.asOf)) return 'deposito non verificabile alla data della fonte'
  }
  const reason = invalid(current)
  if (reason || sorted[1]?.date === current.date || age(current.date, day) > (annual ? 550 : 210)) {
    warn(`${current.date} escluso: ${reason || (sorted[1]?.date === current.date ? 'duplicato' : 'datato')}`)
    return
  }
  // Preserve the current period even if the year-on-year comparison isn't usable.
  const matches = priorYear(current.date, sorted)
  const issue = matches.length === 1 ? invalid(matches[0]) : matches.length ? 'ambiguo' : 'assente'
  if (issue) warn(`omologo ${issue}`)
  const periods = issue ? [current] : [current, matches[0]]
  if (periods.some((p) => p.filed === null)) warn('data di deposito non indicata per tutti i periodi')
  const metric = (key: FinancialMetric) => financialSeries(periods, key).points.at(-1)!
  const margin = metric('operatingMargin')
  const ratios = {
    salesYoY: metric('revenue').change,
    operatingMargin: margin.value,
    marginChangePP: margin.change,
    incomeYoY: metric('income').change,
    fcfToIncome: metric('conversion').value,
    fcfMargin: metric('fcfMargin').value,
  }
  if (Object.values(ratios).every((v) => v === null)) {
    warn(`${current.date} senza rapporti utilizzabili`)
    return
  }
  if (Object.values(ratios).includes(null)) warn('alcuni rapporti assenti o non significativi')
  return {
    date: current.date,
    previous: periods.length > 1 ? periods[1].date : null,
    ...ratios,
  }
}

export type Reading = NonNullable<ReturnType<typeof periodEvidence>>
export type Statements = {
  source: 'EODHD' | 'Eulerpool'
  asOf: string
  annual?: Reading
  quarter?: Reading
  gaps: string[]
  conflict?: string
}

export function checkStatements(
  s: Position,
  { report, note, pair }: Awaited<ReturnType<typeof prioritizedReport>>,
  day: string,
): Statements {
  const code = reportCode(s)
  if (!code || report.code !== code || report.exchange !== listingVenue(s) || report.isin !== s.isin)
    throw Error('Bilancio escluso: ISIN, codice o sede non coincidono con la posizione.')
  if (!calendarDate(day) || !calendarDate(report.asOf) || report.asOf > day)
    throw Error('Bilancio escluso: data della fonte non verificabile.')
  const gaps = note ? [note] : []
  if ('warnings' in report && Array.isArray(report.warnings)) {
    for (const warning of report.warnings)
      if (typeof warning === 'string' && warning.trim()) gaps.push(warning)
  }
  const discrepancy = conflict(report, pair, day)
  if (discrepancy) gaps.push(discrepancy)
  const currency = reportingCurrency(report)
  const annual = periodEvidence(report, true, currency, day, gaps)
  // The quarterly feed also contains six-month releases. Never run a
  // quarterly invalidation rule on an issuer's half-year figures.
  const nonQuarterly = report.statementCode && !hasQuarterlyCadence(report.quarterly)
  const quarter = nonQuarterly ? undefined : periodEvidence(report, false, currency, day, gaps)
  if (nonQuarterly && report.quarterly.length)
    gaps.push('Periodi infrannuali consultabili in Bilanci, esclusi dai test trimestrali.')
  if (annual && !quarter && age(annual.date, day) > 210)
    gaps.push('Nessuna chiusura utilizzabile negli ultimi 210 giorni.')
  return {
    source: report.source ?? 'EODHD',
    asOf: report.asOf,
    gaps,
    conflict: discrepancy,
    annual,
    quarter,
  }
}

export function archivedPriceDate(book: Book, s: Position) {
  const date = book.quoteDate ?? book.asOf
  // Subsequent trades advance asOf without refreshing the archived quote.
  if (s.opened && calendarDate(s.opened) && s.opened > date) return s.opened
  return calendarDate(date) ? date : ''
}

function expectations(book: Book, s: Position, day: string) {
  const model = book.models?.[s.id]
  const priceDate = archivedPriceDate(book, s)
  const paths = savedScenarios(model, s.price, day)
  if (!model || !paths.length || !calendarDate(priceDate) || priceDate > day) return null
  const required = impliedGrowth(model, s.price)
  const compressed = impliedGrowth(model, s.price, 0.8)
  if (![required, compressed].every(Number.isFinite)) return null
  return {
    date: model.date,
    priceDate,
    years: model.years,
    assumed: model.growth,
    required,
    compressed,
    baseGap: paths[1].gap,
    prudentGap: paths[0].gap,
  }
}
export type Expectations = NonNullable<ReturnType<typeof expectations>>

export function ratioLines(r: Reading) {
  const rate = (v: number | null) => (v === null ? '—' : pct(v))
  const level = (v: number | null) => (v === null ? '—' : `${fmt(v)}%`)
  return [
    `Ricavi a/a ${rate(r.salesYoY)} · Utile a/a ${rate(r.incomeYoY)}`,
    `Margine operativo ${level(r.operatingMargin)} · Δ a/a ${r.marginChangePP === null ? '—' : `${fmt(r.marginChangePP)} pp`}`,
    `FCF/ricavi ${level(r.fcfMargin)} · FCF/utile ${level(r.fcfToIncome)}`,
  ]
}

export type Profile = 'Tattica' | 'Growth' | 'Altro'
function profile(strategy: string): Profile {
  if (/tattic|tactic|trading|swing/i.test(strategy)) return 'Tattica'
  if (/growth|crescita/i.test(strategy)) return 'Growth'
  return 'Altro'
}

// A sector label suggests a question for the next filing, not a fact about
// this issuer. Do not infer products, customers or events from its ticker.
function sectorCheck(sector: string) {
  if (/tecnologi|technolog|software|semicond/i.test(sector))
    return 'Verifica se la crescita copre gli investimenti in sviluppo senza aumentare la diluizione.'
  if (/industri|aerosp/i.test(sector))
    return 'Confronta nuovi ordini, consegne e capitale circolante: gli ordini si traducono in cassa?'
  if (/consum|luss[oa]|luxury|retail/i.test(sector))
    return 'Separa prezzi e volumi e controlla se le scorte crescono più delle vendite.'
  if (/salute|health|farmac|pharma/i.test(sector))
    return 'Verifica concentrazione dei ricavi e spese di ricerca; quali scadenze possono comprimere i margini?'
  if (/energ|materie prime/i.test(sector))
    return 'Separa volumi e prezzi delle materie prime e verifica la cassa dopo gli investimenti.'
  return ''
}

export function thesisEvidence(book: Book, s: Position, t: Thesis, reports?: Statements, day = today()) {
  const model = expectations(book, s, day)
  const style = profile(t.strategy)
  const tactical = style === 'Tattica'
  const financial = /banc|bank|finanz|financial|assicur|insurance/i.test(s.sector)
  const quote = archivedPriceDate(book, s)
  const alerts = reasons(s, t, day).map((r) => r.text)
  const gaps = [
    !model && 'Manca un modello valido o un prezzo con data: crescita EPS implicita non calcolata.',
    model && age(model.date, day) > 365 && 'Ipotesi salvate da oltre un anno.',
    calendarDate(quote) && age(quote, day) > 7 && `Prezzo del ${quote}: non aggiornato.`,
    !reports && 'Nessun bilancio verificato in questa sessione.',
    financial &&
      'Per gli intermediari verificare i coefficienti patrimoniali: margini e FCF non sono test sufficienti.',
    ...(reports?.gaps ?? []),
  ].filter((x): x is string => !!x)
  const a = reports?.annual
  const q = reports?.quarter
  const latest = q && (!a || q.date > a.date) ? q : a
  const ref = latest && `[${latest === a ? 'A' : 'T'}] ${latest.date}`
  const stretched = model && model.required > model.assumed + 1e-9
  const stress = model && model.compressed > model.assumed + 1e-9
  const falling = latest?.salesYoY != null && latest.salesYoY < 0
  const erosion = latest?.marginChangePP != null && latest.marginChangePP < 0
  const weakCash = latest?.fcfToIncome != null && latest.fcfToIncome < 50
  const headwind = falling || erosion || (!financial && weakCash)
  const facts = latest
    ? [
        latest.salesYoY !== null && `ricavi ${pct(latest.salesYoY)} a/a`,
        latest.marginChangePP !== null && `margine operativo ${fmt(latest.marginChangePP)} pp a/a`,
        latest.incomeYoY !== null && `utile ${pct(latest.incomeYoY)} a/a`,
        latest.fcfToIncome !== null && `FCF/utile ${fmt(latest.fcfToIncome)}%`,
      ]
        .filter(Boolean)
        .join(', ')
    : ''
  const hurdle = model
    ? `La crescita annua dell’EPS richiesta dal prezzo (${pct(model.required)}) ${stretched ? 'supera' : 'non supera'} l’ipotesi di ${pct(model.assumed)} [V].`
    : 'Manca una soglia di crescita EPS da confrontare con il prezzo.'
  const contrast = !latest
    ? 'Verifica prima ricavi e margini su periodi omologhi.'
    : `${ref}${facts ? ': ' + facts : ''}. ${headwind ? 'La tenuta della crescita va dimostrata' : 'Questi dati da soli non provano la crescita attesa'}: utile e ricavi non sono EPS diluito.`
  const counter = tactical
    ? 'Il catalizzatore potrebbe essere già nel prezzo. Una reazione breve non conferma un cambio strutturale.'
    : financial
      ? 'La redditività potrebbe dipendere da un rischio maggiore: confronta capitale e qualità degli attivi.'
      : weakCash
        ? 'Meno di metà dell’utile si traduce in cassa libera: verifica investimenti e capitale circolante.'
        : erosion || falling
          ? 'La pressione su ricavi o margini potrebbe durare: separa volumi, prezzi e costi nelle note.'
          : stress
            ? 'Con P/E finale ridotto del 20% la crescita del modello non basta: verifica il multiplo di uscita.'
            : 'Prezzi e acquisizioni possono mascherare volumi deboli. Verifica la crescita a perimetro costante.'
  const premise = tactical
    ? 'la prossima comunicazione sui risultati può cambiare le attese se ai ricavi in crescita si accompagnano margini stabili'
    : financial
      ? 'la crescita dell’utile è sostenibile senza indebolire il capitale regolamentare'
      : style === 'Growth'
        ? 'la crescita organica può sostenere l’EPS diluito se il margine operativo regge e il risultato si traduce in cassa'
        : 'la redditività può reggere a ricavi stabili se il margine operativo non cala e la cassa libera resta positiva'
  // The optional [D] proposal is built before adding any issuer identity
  // or vendor ratios. Only the separate [A]/[T] permission can include those ratios.
  const reviewDraft: Draft = {
    idea: `Ipotesi da verificare: ${premise}. ${model ? hurdle.replace(' [V]', ` (prezzo del ${model.priceDate})`) : ''}`.trim(),
    watch: tactical
      ? 'Alla prossima pubblicazione: data e contenuto dell’evento, ricavi e margine operativo a/a, reazione e volumi rispetto alle sedute precedenti.'
      : financial
        ? 'Utile diluito, redditività del patrimonio e distanza dai requisiti di capitale nelle prossime due relazioni.'
        : 'Ogni trimestre: ricavi organici a/a, margine operativo, EPS diluito e FCF/utile se positivo.',
    invalid: tactical
      ? 'Ipotesi smentita se alla prossima pubblicazione i ricavi non crescono a/a o il margine operativo scende a/a; con evento rinviato, rivedere la scadenza.'
      : financial
        ? 'Ipotesi smentita se il margine sui requisiti di capitale scende per due relazioni consecutive o l’utile annuo diminuisce.'
        : 'Ipotesi smentita se per due trimestri consecutivi calano a/a sia ricavi sia margine operativo, oppure se il FCF annuo è negativo nonostante un utile positivo.',
  }
  const check = !tactical && !financial && sectorCheck(s.sector)
  if (check) reviewDraft.watch += ` ${check}`
  const draft = { ...reviewDraft, idea: `${s.name} · ${reviewDraft.idea}` }
  if (!tactical && !financial && latest && facts && reports && !reports.conflict)
    draft.watch += ` Base ${reports.source} ${latest === a ? 'annuale' : 'trimestrale'} ${latest.date}: ${facts}.`
  const missing = [
    !t.idea.trim() && 'tesi',
    !t.watch.trim() && 'indicatori',
    !t.invalid.trim() && 'invalidazione',
    !calendarDate(t.review) && 'data di revisione',
  ].filter(Boolean)
  const next = tactical
    ? 'Verifica la data del catalizzatore alla fonte e fissa un termine nel dossier. Il bilancio non misura la reazione di mercato.'
    : financial
      ? 'Confronta il capitale con i requisiti nella prossima relazione di vigilanza.'
      : !model
        ? 'In Valutazioni verifica EPS normalizzato, valuta e fonte; poi simula un P/E più basso.'
        : 'Riconcilia utile netto, numero medio di azioni ed EPS diluito nella prossima relazione.'
  const text = [t.idea, t.watch, t.invalid].join(' ')
  // Keyword cues only: never infer that a custom threshold has been breached.
  const checks = [
    /ricav|fatturat|vendite/i.test(text) &&
      (latest?.salesYoY == null
        ? 'Ricavi: manca il confronto annuo.'
        : `Ricavi: ${pct(latest.salesYoY)} a/a ${ref}. Separa volumi e prezzi.`),
    /margin|ebit/i.test(text) &&
      (latest?.marginChangePP == null
        ? 'Margini: manca il confronto operativo.'
        : `Margine operativo: ${fmt(latest.marginChangePP)} pp a/a ${ref}. Verifica quale margine usa la tesi.`),
    /cassa|fcf|cash/i.test(text) &&
      (latest?.fcfToIncome == null
        ? 'Cassa: conversione FCF/utile non verificabile.'
        : `FCF/utile: ${fmt(latest.fcfToIncome)}% ${ref}. Verifica la stagionalità.`),
    /eps|per azione/i.test(text) && 'EPS: serve il numero diluito di azioni; l’utile totale non basta.',
  ].filter((x): x is string => !!x)
  return { style, model, hurdle, contrast, counter, next, draft, reviewDraft, alerts, gaps, missing, checks }
}
