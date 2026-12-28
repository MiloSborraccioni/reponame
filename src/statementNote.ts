import type { Note } from './analystNote'
import { calendarDate, dateLabel } from './book.ts'
import { financialSeries, type FinancialMetric } from './financialMetrics.ts'
import type { Report } from './market.ts'

const decimal = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 })
const compact = new Intl.NumberFormat('it-IT', { notation: 'compact', maximumSignificantDigits: 4 })
const units = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 })
const precise = new Intl.NumberFormat('it-IT', { maximumSignificantDigits: 2, notation: 'scientific' })

function number(n: number, signed = false) {
  const abs = Math.abs(n)
  const format = abs >= 1e6 || (abs > 0 && abs < 0.05) ? precise : decimal
  return (signed && n > 0 ? '+' : '') + format.format(n || 0)
}

function delta(change: number | null, unit = '%') {
  return change === null ? '' : ` (${number(change, true)}${unit} a/a)`
}

export function statementNote(data: Report, annual: boolean, date?: string): Note {
  const frequency = annual ? 'Esercizio' : data.statementCode ? 'Periodo infrannuale' : 'Trimestre'
  const periods = (annual ? data.yearly : data.quarterly)
    .filter((p) => calendarDate(p.date) && (date === undefined || p.date <= date))
    .sort((a, b) => b.date.localeCompare(a.date))
  const current = periods[0]
  const positives: string[] = []
  const risks: string[] = []
  let context = `${data.code} · ${frequency}`
  const note = (title: string, watch: string) => ({ context, title, positives, risks, watch })

  if (!current || (date !== undefined && current.date !== date))
    return note('Chiusura non disponibile', 'Scegli una data presente nei bilanci di questa frequenza.')
  context += ` al ${dateLabel(current.date)}`
  if (periods[1]?.date === current.date)
    return note('Chiusura ambigua', 'Verifica quale dei bilanci con la stessa data utilizzare.')

  // Anchor both currency and comparisons to the selected filing, never to a newer one or to TTM highlights.
  const { currency } = financialSeries([current], 'revenue')
  if (!currency)
    return note(
      'Valuta di bilancio non indicata',
      'Verifica la valuta del periodo prima di confrontare gli importi.',
    )
  context += ` · ${currency}`
  const amount = (n: number) => {
    const abs = Math.abs(n)
    const format = abs >= 1000 ? compact : abs > 0 && abs < 0.01 ? precise : units
    return `${format.format(n || 0)} ${currency}`
  }
  const fact = (positive: boolean, text: string) => (positive ? positives : risks).push(text)

  const point = (key: FinancialMetric) => financialSeries([current], key, periods).points[0]
  const sales = point('revenue')
  const operatingResult = point('operating').value
  const operating = point('operatingMargin')
  const margin = operating.value === null ? point('netMargin') : operating
  const label = operating.value === null ? 'Margine netto' : 'Margine operativo'
  const profit = point('income')
  const income = profit.value
  const cash = point('operatingCash').value
  const fcf = point('fcf')
  const cashRatio = point('conversion')
  const conversion = cashRatio.value
  const debt = point('netDebt')
  const equity = point('equity')
  const growth = sales.change
  const rising = growth !== null && growth > 0
  const falling = growth !== null && growth < 0
  const erosion = margin.change !== null && margin.change < 0
  const loss = income !== null && income < 0
  const profitable = income !== null && income > 0
  const debtUp = debt.previous !== null && debt.value !== null && debt.value > debt.previous.value
  const equityDown = equity.change !== null && equity.change < 0
  const fcfDown = fcf.change !== null && fcf.change < 0
  const weakConversion = conversion !== null && conversion < 50

  if (sales.value !== null) {
    const revenue = `Ricavi ${amount(sales.value)}${delta(growth)}`
    if (sales.value <= 0) risks.push(`${revenue}: margini non significativi.`)
    else if (rising || falling) fact(rising, `${revenue}.`)
    else context += ` · ${revenue}`
  }
  if (margin.value !== null)
    fact(margin.value > 0 && !erosion, `${label}: ${number(margin.value)}%${delta(margin.change, ' pp')}.`)
  else if (operatingResult !== null)
    fact(operatingResult > 0, `Risultato operativo: ${amount(operatingResult)}.`)
  if (income !== null) {
    const prior = profit.previous?.value
    const comparison =
      prior !== undefined && (prior <= 0 || loss)
        ? ` contro ${amount(prior)} un anno prima`
        : delta(profit.change)
    fact(
      profitable && (prior === undefined || income >= prior),
      `Risultato netto: ${amount(income)}${comparison}.`,
    )
  }

  if (fcf.value !== null) {
    const converted = conversion === null ? '' : `; FCF/utile: ${number(conversion)}%`
    fact(
      fcf.value > 0 && !weakConversion && !fcfDown,
      `Free cash flow: ${amount(fcf.value)}${delta(fcf.change)}${converted}.`,
    )
  }
  if (cash !== null && (fcf.value === null || fcf.value <= 0 || cash <= 0))
    fact(cash > 0, `Flusso di cassa operativo: ${amount(cash)}.`)

  if (equity.value !== null && (equity.value <= 0 || equity.change))
    fact(equity.value > 0 && !equityDown, `Patrimonio netto: ${amount(equity.value)}${delta(equity.change)}.`)
  if (debt.value !== null) {
    const prior = debt.previous?.value
    const position = (n: number) => `${n < 0 ? 'cassa netta' : 'debito netto'} di ${amount(Math.abs(n))}`
    const comparison =
      prior === undefined || prior === debt.value ? '' : ` (un anno prima: ${position(prior)})`
    const aboveEquity = equity.value !== null && equity.value > 0 && debt.value > equity.value
    if (debt.value <= 0 || comparison || aboveEquity) {
      const leverage = aboveEquity ? `, oltre il patrimonio netto di ${amount(equity.value)}` : ''
      fact(!debtUp && !aboveEquity, `Posizione finanziaria: ${position(debt.value)}${comparison}${leverage}.`)
    }
  }

  const result = margin === operating ? 'risultato operativo' : 'risultato netto'
  const shift = margin.change !== null && sales.value !== null ? (margin.change / 100) * sales.value : null
  const weakCash = profitable && ((cash !== null && cash <= 0) || weakConversion || fcfDown)
  const debtPressure = debtUp && debt.value !== null && debt.value > 0 && equityDown

  function interpretation() {
    if (equity.value !== null && equity.value <= 0)
      return `Patrimonio netto: ${amount(equity.value)}. Non resta capitale contabile positivo per assorbire altre perdite.`
    if (profitable && cash !== null && cash <= 0)
      return `A fronte di ${amount(income)} di utile, la gestione genera ${amount(cash)}. Il divario è di ${amount(income - cash)} già prima degli investimenti.`
    if (profitable && fcf.value !== null && fcf.value <= 0)
      return `Utile di ${amount(income)}, cassa libera di ${amount(fcf.value)}. ${cash === null ? 'Manca il flusso operativo per ricostruire il divario.' : `Tra flusso operativo e cassa libera ci sono ${amount(cash - fcf.value)}.`}`
    if (income !== null && operatingResult !== null && (loss || operatingResult < 0))
      return `Dal risultato operativo di ${amount(operatingResult)} al netto di ${amount(income)}: scarto di ${amount(income - operatingResult)}.`
    if (loss) return `Perdita netta di ${amount(-income)}.`
    if (operatingResult !== null && operatingResult < 0)
      return `Perdita operativa di ${amount(-operatingResult)}.`
    if (debtPressure && debt.value !== null && debt.previous && equity.previous && equity.value !== null)
      return `Rispetto a un anno prima, il debito netto aumenta di ${amount(debt.value - debt.previous.value)} e il patrimonio netto si riduce di ${amount(equity.previous.value - equity.value)}.`
    if (weakCash && conversion !== null && cashRatio.previous)
      return `Su 100 ${currency} di utile, la cassa libera passa da ${number(cashRatio.previous.value)} a ${number(conversion)} ${currency} rispetto allo stesso periodo di un anno prima.`
    if (shift && Number.isFinite(shift) && margin.previous)
      return `Sui ricavi del periodo, il ${result} è di ${amount(Math.abs(shift))} ${erosion ? 'inferiore' : 'superiore'} a quello che avresti con il margine di un anno prima (${number(margin.previous.value)}%).`
    if (profitable && conversion !== null)
      return `Per ogni 100 ${currency} di utile, ${number(conversion)} ${currency} si traducono in cassa libera.`
    if (sales.value !== null && growth !== null) return `Ricavi: ${amount(sales.value)}${delta(growth)}.`
    return undefined
  }

  function limitation() {
    if (equity.value !== null && equity.value <= 0)
      return 'Il patrimonio da solo non basta a stabilire se l’impresa può pagare le scadenze.'
    if (debtPressure) return 'Debito netto e patrimonio non indicano quando scadono i finanziamenti.'
    if (weakCash)
      return 'I soli flussi non isolano gli effetti di circolante, investimenti e voci non monetarie.'
    if (loss || (operatingResult !== null && operatingResult < 0))
      return 'Il solo risultato non distingue perdite ricorrenti e voci straordinarie.'
    if (shift) return 'Lo scarto è aritmetico: non separa prezzi, costi, cambi e mix di prodotti.'
    if (conversion !== null) return 'Un solo periodo non indica quanta cassa sarà disponibile ogni anno.'
    return undefined
  }

  function growthCheck() {
    if (weakCash && income !== null && fcf.value !== null && income > fcf.value)
      return `Spiega il divario di ${amount(income - fcf.value)} tra utile e cassa libera. Controlla quanto dipende da crediti e scorte e se rientra nel periodo successivo.`
    if (loss)
      return `Per tornare al pareggio servono ${amount(-income)} di risultato netto in più. Verifica quali costi sono ricorrenti.`
    if (sales.value !== null && sales.value > 0 && margin.value !== null)
      return `Sui ricavi attuali, un punto di ${label.toLowerCase()} vale ${amount(sales.value / 100)} di ${result}. Verifica se il piano richiede più volumi o più margine.`
    return 'Verifica ricavi e risultato operativo nello stesso perimetro prima di stimare i margini futuri.'
  }

  // Lead with the most consequential contradiction, keeping the other evidence visible.
  const verdict = (title: string, watch: string) => {
    const warning =
      growth === null && sales.warning ? ` Ricavi non confrontabili a/a: ${sales.warning.toLowerCase()}` : ''
    const filed = calendarDate(current.filed) && current.filed >= current.date ? current.filed : null
    return {
      ...note(title, watch + warning),
      summary: interpretation(),
      limit: limitation(),
      checks: {
        growth: growthCheck(),
        tactical: filed
          ? `Deposito del ${dateLabel(filed)}. Controlla se ${data.code} aveva già comunicato i risultati prima di confrontare prezzo e volumi con il settore.`
          : `La chiusura del ${dateLabel(current.date)} non indica quando i dati erano pubblici. Cerca il comunicato di ${data.code} prima di misurare la reazione del prezzo.`,
      },
    }
  }
  if (equity.value !== null && equity.value <= 0)
    return verdict(
      'Patrimonio netto non positivo',
      'Verifica nel prospetto patrimoniale perdite accumulate e movimenti di capitale.',
    )
  if (profitable && cash !== null && cash <= 0)
    return verdict(
      'Utile senza cassa operativa positiva',
      'Riconcilia utile e flusso operativo: controlla crediti, scorte e debiti commerciali.',
    )
  if (profitable && fcf.value !== null && fcf.value <= 0)
    return verdict(
      fcf.value < 0 ? 'Utile positivo ma cassa libera negativa' : 'Utile positivo ma cassa libera nulla',
      cash !== null && cash > 0
        ? 'Verifica nel rendiconto quanto assorbono gli investimenti rispetto al flusso operativo.'
        : 'Separa il contributo della gestione operativa da quello degli investimenti nel rendiconto.',
    )
  if (loss)
    return verdict(
      rising
        ? 'I ricavi crescono, il risultato è in perdita'
        : fcf.value !== null && fcf.value > 0
          ? 'Cassa libera positiva nonostante la perdita'
          : 'Chiusura in perdita',
      operatingResult !== null && operatingResult > 0
        ? 'Verifica quali voci trasformano il risultato operativo positivo in una perdita netta.'
        : 'Controlla se la perdita si riduce e con quale flusso di cassa operativo.',
    )
  if (profitable && operatingResult !== null && operatingResult < 0)
    return verdict(
      'Utile netto nonostante la perdita operativa',
      'Verifica quali voci non operative sostengono l’utile e se sono ricorrenti.',
    )
  if (debtPressure)
    return verdict(
      'Più debito netto, meno capitale proprio',
      'Confronta le scadenze del debito con liquidità disponibile e flussi operativi.',
    )
  if (profit.change !== null && profit.change > 0 && fcfDown)
    return verdict(
      'L’utile cresce ma la cassa libera diminuisce',
      'Confronta la dinamica del circolante e degli investimenti con quella dell’utile.',
    )
  if (erosion && margin.previous)
    return verdict(
      rising ? `Ricavi in crescita, ${label.toLowerCase()} in calo` : `${label} in flessione`,
      `Confronta l’incidenza dei costi sui ricavi con quella di un anno prima (${label.toLowerCase()}: ${number(margin.previous.value)}%).`,
    )
  if (weakConversion)
    return verdict(
      'Meno della metà dell’utile si traduce in cassa libera',
      'Controlla se il divario tra utile e FCF si ripete e quanto pesano circolante e investimenti.',
    )
  if (profitable && profit.previous && profit.previous.value < 0)
    return verdict(
      'Dalla perdita all’utile',
      'Verifica se il ritorno all’utile si conferma anche nei flussi di cassa operativi.',
    )
  if (falling)
    return verdict(
      margin.change !== null && margin.change > 0
        ? `Ricavi in calo, ${label.toLowerCase()} in recupero`
        : 'Ricavi in contrazione',
      'Distingui nelle note di bilancio l’effetto dei volumi da quello dei prezzi sui ricavi.',
    )
  if (profitable && profit.change !== null && profit.change < 0)
    return verdict(
      rising ? 'Ricavi in crescita ma utile in calo' : 'Utile in calo',
      'Confronta il margine operativo con quello netto per localizzare la flessione.',
    )
  if (fcfDown)
    return verdict(
      'Cassa libera in calo',
      'Verifica se il calo si osserva già nel flusso operativo o emerge dopo gli investimenti.',
    )
  if (rising && profitable && conversion !== null && margin.value !== null && margin.value > 0)
    return verdict(
      'Ricavi in crescita con utile e cassa libera positivi',
      debtUp
        ? 'Riconcilia la variazione della posizione finanziaria con il FCF e le altre uscite di cassa.'
        : `Verifica nel prossimo periodo omologo se la conversione dell’utile in FCF si conferma al ${number(conversion)}%.`,
    )
  if (income === null || fcf.value === null)
    return verdict(
      rising ? 'Ricavi in crescita, conversione non valutabile' : 'Conversione dell’utile non valutabile',
      `Manca il ${income === null ? 'risultato netto' : 'free cash flow'} del periodo: non è possibile confrontare utile e cassa libera.`,
    )
  return verdict(
    profitable ? 'Utile e cassa libera positivi' : 'Risultato netto in pareggio',
    'Confronta il risultato netto con il flusso operativo nel prossimo periodo omologo.',
  )
}
