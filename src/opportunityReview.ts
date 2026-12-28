import { calendarDate, dateLabel, fmt, pct } from './book.ts'
import { financialSeries } from './financialMetrics.ts'
import type { Period, Report } from './market.ts'
import { missingSector, rules, type Idea } from './opportunities.ts'

export type Review =
  | { status: 'excluded' | 'incomplete'; reason: string }
  | {
      status: 'qualified'
      thesis: string
      operations: string
      cash: string
      interim: string
      risk: string
      watch: string
      stress: string
    }

const incomplete = (reason: string): Review => ({
  status: 'incomplete',
  reason,
})
const excluded = (reason: string): Review => ({ status: 'excluded', reason })
const age = (day: string, period: Period) => (Date.parse(day) - Date.parse(period.date)) / 86400000

// A bank's deposits and an industrial company's debt cannot be tested on the same basis.
export function modelLimit({ sector }: Idea) {
  if (missingSector(sector)) return 'Settore non identificato: non è possibile scegliere il modello.'
  if (/financ|finanz|bank|banc|insuran|assicur|real estate|immobiliar|\breit/i.test(sector))
    return 'Settore finanziario o immobiliare: servono misure specifiche di capitale e flussi.'
}

export function validPeriodDates(p: Period, asOf: string) {
  return (
    calendarDate(p.date) &&
    p.date <= asOf &&
    (p.filed === null || (calendarDate(p.filed) && p.filed >= p.date && p.filed <= asOf))
  )
}

// An ambiguous or not-yet-filed loss is a coverage gap, not an economic verdict.
function validLatest(periods: Period[], asOf: string, currency: string) {
  const current = periods[0]
  return (
    current &&
    current.currency === currency &&
    validPeriodDates(current, asOf) &&
    periods.slice(1).every((p) => p.date < current.date)
  )
}

// Use the same unique fiscal-year match (including 52/53-week calendars) as Bilanci.
function comparison(periods: Period[], asOf: string) {
  const current = periods[0]
  const sales = financialSeries(periods, 'revenue').points.at(-1)!
  const profit = financialSeries(periods, 'income').points.at(-1)!
  const margin = financialSeries(periods, 'operatingMargin').points.at(-1)!
  const prior = periods.find((p) => p.date === sales.previous?.date)
  if (!prior || !validPeriodDates(prior, asOf)) return
  if (sales.change === null || profit.change === null || margin.value === null || margin.change === null)
    return
  return {
    current,
    prior,
    sales: sales.change,
    profit: profit.change,
    margin: margin.value,
    delta: margin.change,
  }
}

export function reviewOpportunity(idea: Idea, report: Report, asOf: string): Review {
  const limit = modelLimit(idea)
  if (limit) return incomplete(limit)
  if (!calendarDate(asOf) || report.code !== idea.code || !calendarDate(report.asOf) || report.asOf > asOf)
    return incomplete('Data o codice dei fondamentali non verificabile.')
  if (
    (idea.isin && idea.isin !== report.isin) ||
    (report.exchange && report.exchange !== idea.code.split('.')[1])
  )
    return incomplete('ISIN o sede del bilancio non corrispondono al titolo analizzato.')
  const currency = idea.code.endsWith('.US') ? 'USD' : 'EUR'
  if (!validLatest(report.yearly, report.asOf, currency) || age(asOf, report.yearly[0]) > 550)
    return incomplete(`Ultimo esercizio in ${currency} assente, ambiguo o datato.`)
  if (report.yearly[0].income != null && report.yearly[0].income <= 0)
    return excluded('L’ultimo esercizio non è in utile, nonostante l’EPS positivo dello screener.')
  const annual = comparison(report.yearly, report.asOf)
  if (!annual)
    return incomplete(
      `Servono due esercizi omologhi in ${currency}, con utili confrontabili e ultimo esercizio entro 550 giorni.`,
    )

  const { current, prior, sales, profit, margin, delta } = annual
  const growth = idea.pe > rules.valuePE
  const floor = growth ? 10 : 0
  if (sales < floor || profit < floor || margin <= 0 || delta < -1)
    return excluded(
      `Ricavi ${pct(sales)}, utile ${pct(profit)}, margine operativo ${fmt(margin)}% (${fmt(delta)} pp): crescita o redditività insufficiente.`,
    )
  const { equity, netDebt, fcf, income, operatingCash } = current
  if (
    equity === null ||
    netDebt === null ||
    fcf === null ||
    income === null ||
    operatingCash === null ||
    prior.fcf === null ||
    ![equity, netDebt, fcf, income, operatingCash, prior.fcf].every(Number.isFinite)
  )
    return incomplete('Mancano flussi di cassa, debito netto o patrimonio per la verifica.')
  if (equity <= 0 || netDebt > equity)
    return excluded('Patrimonio non positivo o debito netto superiore al patrimonio.')
  if (operatingCash <= 0 || fcf <= 0 || prior.fcf <= 0 || income <= 0)
    return excluded(
      'Servono due esercizi con cassa libera positiva e un ultimo esercizio con utile e cassa operativa positivi.',
    )
  const conversion = (fcf / income) * 100
  const leverage = netDebt / equity
  if (![conversion, leverage].every(Number.isFinite)) return incomplete('Rapporti finanziari fuori scala.')
  if (conversion < 60)
    return excluded(`Solo il ${fmt(conversion)}% dell’utile si traduce in cassa libera, sotto il 60%.`)

  let interim = 'L’esercizio è il periodo più recente disponibile.'
  const latest = report.quarterly[0]
  if (latest && !calendarDate(latest.date)) return incomplete('Data del trimestre non valida.')
  if (latest && latest.date > current.date) {
    if (!validLatest(report.quarterly, report.asOf, currency) || age(asOf, latest) > 210)
      return incomplete(`Ultimo trimestre in ${currency} ambiguo o datato.`)
    if (latest.income !== null && latest.income <= 0)
      return excluded(
        `Il trimestre al ${dateLabel(latest.date)} non è in utile: la crescita annua non basta.`,
      )
    const q = comparison(report.quarterly, report.asOf)
    if (!q) return incomplete('Ultimo trimestre datato o non confrontabile con quello di un anno prima.')
    interim = `Trimestre al ${dateLabel(latest.date)}: ricavi ${pct(q.sales)}, utile ${pct(q.profit)} e margine operativo ${fmt(q.margin)}% (${fmt(q.delta)} pp a/a).`
    if (q.sales < 0 || q.profit < 0 || q.margin <= 0 || q.delta < -1)
      return excluded(`${interim} Il trimestre non conferma la tenuta dei risultati.`)
  } else if (age(asOf, current) > 210) {
    return incomplete('Nessun periodo contabile recente: ultimo dato oltre 210 giorni fa.')
  }

  const { benchmark, pe } = idea
  if (
    report.pe === null ||
    !Number.isFinite(report.pe) ||
    report.pe <= 0 ||
    Math.abs(report.pe / pe - 1) > 0.15
  )
    return incomplete(
      'P/E dei fondamentali assente, non positivo o divergente di oltre il 15% dallo screener.',
    )
  if (growth && !benchmark) return incomplete('Campione settoriale insufficiente.')
  // Require a cushion even against the more expensive of the two observed multiples.
  const ceiling = Math.min(growth ? rules.maxPE : rules.valuePE, benchmark?.median ?? Infinity)
  const conservativePE = Math.max(report.pe, pe)
  const stressed = conservativePE / 0.9
  if (stressed > ceiling)
    return excluded(
      `Con utile per azione −10% a prezzo invariato, il P/E sale a ${fmt(stressed)}×, oltre la soglia di ${fmt(ceiling)}×.`,
    )
  const reference = benchmark
    ? `Il P/E è inferiore del ${fmt((1 - pe / benchmark.median) * 100)}% alla mediana di ${benchmark.peers} altri titoli del settore (${fmt(benchmark.median)}×).`
    : 'Il multiplo ha margine rispetto alla soglia di 16×. Mancano confronti sufficienti per parlare di sconto sul settore.'
  const cushion = (1 - conservativePE / ceiling) * 100
  return {
    status: 'qualified',
    thesis: `${growth ? 'Crescita a doppia cifra con sconto settoriale.' : 'Utile sostenuto dalla cassa a un multiplo contenuto.'} ${reference}`,
    operations: `Esercizio al ${dateLabel(current.date)} contro ${dateLabel(prior.date)}: ricavi ${pct(sales)}, utile ${pct(profit)}. Margine operativo ${fmt(margin)}% (${fmt(delta)} pp): ${delta < 0 ? 'la redditività delle vendite si è ridotta.' : 'la redditività delle vendite tiene.'}`,
    cash: `Cassa libera positiva in entrambi gli esercizi: nell’ultimo copre il ${fmt(conversion)}% dell’utile. ${netDebt < 0 ? 'Cassa netta' : 'Debito netto'} pari al ${fmt(Math.abs(leverage) * 100)}% del patrimonio.`,
    interim,
    stress: `P/E dei fondamentali ${report.source ? 'consultato il' : 'al'} ${dateLabel(report.asOf)}: ${fmt(report.pe)}×. Con EPS −10% a prezzo fermo, il maggiore dei due multipli salirebbe a ${fmt(stressed)}×. Un calo dell’utile per azione del ${fmt(cushion)}% esaurirebbe il margine rispetto alla soglia di ${fmt(ceiling)}×. Non è una previsione.`,
    risk:
      delta < 0
        ? `Il margine operativo ha già perso ${fmt(-delta)} punti: un aumento dei costi può erodere l’utile.`
        : cushion < 15
          ? `Il margine di valutazione è stretto: basta un calo dell’utile per azione del ${fmt(cushion)}% a prezzo invariato per raggiungere il limite di ${fmt(ceiling)}×.`
          : leverage > 0.5
            ? `Il debito netto supera metà del patrimonio: un rifinanziamento più caro può comprimere l’utile.`
            : fcf < prior.fcf
              ? `La cassa libera è scesa del ${fmt((1 - fcf / prior.fcf) * 100)}% nonostante la tenuta dell’utile.`
              : idea.income
                ? 'Il rendimento dipende dalla distribuzione futura. La cassa positiva da sola non garantisce il dividendo.'
                : `Il rialzo di ${pct(idea.week)} in cinque sedute può invertirsi: non dimostra che la crescita continuerà.`,
    watch: `Rivedi la tesi se ${growth ? 'la crescita annua di ricavi o utile scende sotto il 10%' : 'ricavi o utile calano su base annua'}, il margine perde oltre 1 punto o la conversione in cassa scende sotto il 60%.`,
  }
}
