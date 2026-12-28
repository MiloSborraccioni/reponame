import type { Catalysts } from '../server/catalysts.ts'
import type { Note } from './analystNote'
import { dateLabel, fmt, pct, signed } from './book.ts'
import type { EconomicEvent } from './market.ts'
import type { trace } from './priceHistory.ts'

export function priceNote(
  code: string,
  points: ReturnType<typeof trace>,
  index: number,
  peer?: string,
): Note {
  const { change, comparison, date, loss, drawdown, relativeVolume } = points[index]
  const context = `${code} · ${dateLabel(points[0].date)} – ${dateLabel(date)}`
  const positives: string[] = []
  const risks: string[] = []
  if (!index)
    return {
      context,
      title: 'La prima seduta è la base del confronto.',
      positives,
      risks,
      watch: 'Avanza sul grafico per misurare rendimento e calo dal massimo.',
    }
  const spread = comparison === null ? null : change - comparison
  const direction = change > 0 ? 'in rialzo' : change < 0 ? 'in calo' : 'invariato'
  const relative =
    spread === null || !peer
      ? ''
      : spread === 0
        ? `, in linea con ${peer}`
        : `, ${fmt(Math.abs(spread))} punti ${spread > 0 ? 'sopra' : 'sotto'} ${peer}`
  if (spread && peer && comparison !== null) {
    const interpretation =
      spread > 0
        ? change < 0
          ? 'Il vantaggio relativo non evita una perdita.'
          : 'Il titolo ha reso di più nel periodo.'
        : change > 0
          ? 'Il rialzo non tiene il passo del confronto.'
          : 'Il confronto ha tenuto meglio.'
    const evidence = spread > 0 ? positives : risks
    evidence.push(`${peer}: ${pct(comparison)} sulle date comuni. ${interpretation}`)
  }
  if (drawdown === 0 && change > 0)
    positives.push('La chiusura rettificata coincide con il massimo raggiunto nel periodo.')
  if (loss < 0) {
    const recovery =
      drawdown === 0
        ? 'Il calo è stato recuperato.'
        : drawdown > -100
          ? `Per tornare al picco serve un rialzo del ${fmt((-100 * drawdown) / (100 + drawdown))}%.`
          : 'Recupero non quantificabile.'
    risks.push(`Peggior discesa da un massimo: ${pct(loss)}. ${recovery}`)
  }
  const volume = relativeVolume !== null && relativeVolume >= 2
  return {
    context,
    title: `${code} ${direction} (${pct(change)})${relative}.`,
    positives,
    risks,
    watch: volume
      ? `Volumi pari a ${fmt(relativeVolume)} volte la media delle 20 sedute precedenti. Verifica se il movimento prosegue: i volumi non ne spiegano la causa.`
      : peer && (code.endsWith('.US') || peer.endsWith('.US'))
        ? 'Confronto in valuta locale: verifica quanto il cambio modificherebbe lo scarto in euro.'
        : peer
          ? 'Verifica se lo scarto tra i titoli persiste cambiando l’intervallo delle sedute comuni.'
          : 'Confronta il rendimento con un titolo dello stesso settore per distinguere il movimento comune da quello specifico.',
  }
}

const eps = (v: number) => v.toLocaleString('it-IT', { maximumSignificantDigits: 5 })

export function catalystNote(data: Catalysts): Note {
  const reports = data.earnings?.items ?? []
  const latest = reports.find((r) => !r.upcoming && r.actual !== null)
  const next = reports.find((r) => r.upcoming)
  const positives: string[] = []
  const risks: string[] = []
  let title = 'Nessun risultato per azione pubblicato tra i dati disponibili.'
  if (latest && latest.actual !== null) {
    const { actual, estimate, reportDate, currency } = latest
    const figure = `EPS del ${dateLabel(reportDate)}: ${eps(actual)} ${currency ?? '(valuta n.d.)'}`
    title = `${figure}, stima assente.`
    if (estimate !== null) {
      const comparison = actual > estimate ? 'sopra' : actual < estimate ? 'sotto' : 'in linea con'
      title = `${figure}, ${comparison} le attese (${eps(estimate)}).`
      if (actual > estimate)
        positives.push(
          'Il risultato per azione ha superato la stima, non necessariamente quello dell’anno precedente.',
        )
      if (actual < estimate)
        risks.push(
          'Risultato inferiore al previsto. Verifica se sono cambiate le stime per i prossimi trimestri.',
        )
    }
    if (actual < 0) risks.push('L’azienda riporta comunque una perdita per azione.')
  }
  if (data.news?.items.length)
    risks.push('Il tono delle notizie può riferirsi a più società: non dimostra un cambiamento negli utili.')
  return {
    context: `${data.code} · notizie e utili`,
    title,
    positives,
    risks,
    watch: next
      ? `Prossima pubblicazione indicativa: ${dateLabel(next.reportDate)}${next.estimate === null ? ', senza stime disponibili' : `, EPS atteso ${eps(next.estimate)} ${next.currency ?? '(valuta n.d.)'}`}.`
      : 'Nessuna prossima data nei dati caricati. Verifica il calendario dell’emittente e confronta l’utile con la cassa prodotta.',
  }
}

export function eventNote(events: EconomicEvent[], past: boolean): Note {
  const comparable = events.filter((e) => e.estimate !== null && (past || e.previous !== null))
  const first = comparable[0] ?? events[0]
  const context = `${first.country} · ${dateLabel(first.date)} · ${first.title}`
  const observed = past ? first.actual : first.estimate
  const base = past ? first.estimate : first.previous
  const comparison = past ? 'al consenso' : 'al dato precedente'
  return {
    context,
    positives: [],
    risks: [],
    title:
      !comparable.length || observed === null || base === null
        ? `Manca un confronto con ${past ? 'il consenso' : 'il dato precedente'}.`
        : `${past ? 'Dato pubblicato' : 'Stima'} ${fmt(observed)}: ${observed === base ? `pari ${comparison}` : `${signed(observed - base)} rispetto ${comparison}`}.`,
    watch: past
      ? 'Uno scarto positivo indica un dato più alto, non necessariamente favorevole. Verifica unità e revisioni prima di interpretarlo.'
      : 'La stima non è un risultato. Alla pubblicazione confronta il dato con il consenso dello stesso periodo.',
  }
}
