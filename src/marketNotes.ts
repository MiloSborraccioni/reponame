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
  const { level, adjusted, change, comparison, date, loss, drawdown, relativeVolume } = points[index]
  const raw = adjusted == null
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
  const spread = comparison === null ? null : Math.round((change - comparison) * 100) / 100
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
    positives.push(`La chiusura${raw ? '' : ' rettificata'} coincide con il massimo raggiunto nel periodo.`)
  if (loss < 0) {
    const recovery =
      drawdown === 0
        ? 'Il calo è stato recuperato.'
        : drawdown > -100
          ? `Per tornare al picco serve un rialzo del ${fmt((-100 * drawdown) / (100 + drawdown))}%.`
          : 'Recupero non quantificabile.'
    risks.push(`Peggior discesa da un massimo: ${pct(loss)}. ${recovery}`)
  }
  // Use only observed intervals (common dates if a peer is present). A move between
  // two points need not be a single trading day on either exchange.
  const start = points[Math.max(0, index - 5)]
  const recent = 100 * (level / start.level - 1)
  const previous = points[index - 1]
  const last = 100 * (level / previous.level - 1)
  const recentPeer =
    start.comparison !== null && comparison !== null && start.comparison > -100
      ? 100 * ((100 + comparison) / (100 + start.comparison) - 1)
      : null
  const relativeStep = peer && recentPeer !== null ? `; ${peer} ${pct(recentPeer)}` : ''
  const window =
    index > 5
      ? `Dal ${dateLabel(start.date)}: ${code} ${pct(recent)}${relativeStep}.`
      : `Sedute osservate${peer ? ' in comune' : ''}: ${index + 1}.`
  const volume = relativeVolume !== null && relativeVolume >= 2
  return {
    context,
    title: `${code} ${direction} (${pct(change)})${relative}.`,
    summary: `${window} ${drawdown < 0 ? `Dal massimo: ${pct(drawdown)}.` : 'Chiusura sul massimo del periodo.'}`,
    limit: raw
      ? 'Solo variazione del prezzo locale: dividendi e frazionamenti non sono rettificati.'
      : 'Prezzi rettificati in valuta locale. Né il prezzo né i volumi identificano la causa del movimento.',
    positives,
    risks,
    watch: volume
      ? `Volumi pari a ${fmt(relativeVolume)} volte la media delle 20 sedute precedenti. Controlla se il movimento prosegue quando i volumi tornano nella norma.`
      : peer && (code.endsWith('.US') || peer.endsWith('.US'))
        ? 'Confronto in valuta locale: verifica quanto il cambio modificherebbe lo scarto in euro.'
        : peer
          ? 'Verifica se lo scarto tra i titoli persiste cambiando l’intervallo delle sedute comuni.'
          : 'Confronta il rendimento con un titolo dello stesso settore sulle stesse date.',
    checks: {
      growth: `Per ${code} confronta le revisioni dell’EPS con il prezzo nello stesso intervallo. Controlla anche i dividendi prima di attribuire lo scarto al P/E.`,
      tactical: `Dal ${dateLabel(previous.date)}: ${pct(last)}. ${
        relativeVolume === null
          ? 'Manca una misura dei volumi rispetto alle 20 sedute precedenti. Verifica la liquidità prima di stimare i costi di uscita.'
          : `Volume dell’ultima seduta selezionata: ${fmt(relativeVolume)}× la media a 20 sedute. Confronta il controvalore scambiato con la dimensione dell’ordine.`
      }`,
    },
  }
}

const eps = (v: number) => v.toLocaleString('it-IT', { maximumSignificantDigits: 5 })

export function catalystNote(data: Catalysts): Note {
  const reports = data.earnings?.items.toSorted((a, b) => a.reportDate.localeCompare(b.reportDate)) ?? []
  const published = reports.filter((r) => !r.upcoming && r.actual !== null)
  const latest = published.at(-1)
  const next = reports.find((r) => r.upcoming)
  const positives: string[] = []
  const risks: string[] = []
  let title = data.earnings
    ? 'Nessun risultato per azione pubblicato tra i dati disponibili.'
    : 'Dati sugli utili non disponibili.'
  let summary: string | undefined
  if (latest && latest.actual !== null) {
    const { actual, estimate, reportDate, currency } = latest
    const figure = `EPS del ${dateLabel(reportDate)}: ${eps(actual)} ${currency ?? '(valuta n.d.)'}`
    title = `${figure}, stima assente.`
    if (estimate !== null) {
      const comparison = actual > estimate ? 'sopra' : actual < estimate ? 'sotto' : 'in linea con'
      title = `${figure}, ${comparison} le attese (${eps(estimate)}).`
      const gap = actual - estimate
      const comparable = published.filter((r) => currency && r.currency === currency && r.estimate !== null)
      const beats = comparable.filter((r) => r.actual! > r.estimate!).length
      summary = `Scarto per azione: ${gap > 0 ? '+' : ''}${eps(gap)} ${currency ?? '(valuta n.d.)'}.`
      if (comparable.length > 1)
        summary += ` Risultati sopra le stime: ${beats} su ${comparable.length} confrontabili in ${currency}.`
      if (actual > estimate)
        positives.push(
          actual < 0 ? 'La perdita è inferiore alle attese.' : 'Il risultato supera la stima disponibile.',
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
    summary,
    limit: latest ? 'Un solo EPS non misura la crescita annua né spiega la reazione del titolo.' : undefined,
    positives,
    risks,
    watch: next
      ? `Prossima pubblicazione indicativa: ${dateLabel(next.reportDate)}${next.estimate === null ? ', senza stime disponibili' : `, EPS atteso ${eps(next.estimate)} ${next.currency ?? '(valuta n.d.)'}`}.`
      : 'Nessuna prossima data nei dati caricati. Verifica il calendario dell’emittente e confronta l’utile con la cassa prodotta.',
    checks: latest && {
      growth:
        latest.actual! < 0
          ? 'Confronta la perdita per azione con il periodo omologo e controlla quanta cassa assorbe la gestione.'
          : 'Confronta EPS, utile netto e azioni diluite con il periodo omologo. Un riacquisto può aumentare l’EPS anche a utile fermo.',
      tactical: `Controlla l’orario del comunicato del ${dateLabel(latest.reportDate)}. Se è uscito dopo la chiusura, confronta il titolo con il settore dalla seduta successiva.`,
    },
  }
}

export function eventNote(events: EconomicEvent[], past: boolean): Note {
  const comparable = events.filter(
    (e) => e.estimate !== null && (past ? e.actual !== null : e.previous !== null),
  )
  const first = comparable[0] ?? events[0]
  if (!first)
    return {
      context: 'Calendario economico',
      title: 'Nessun evento disponibile',
      positives: [],
      risks: [],
      watch: 'Controlla il Paese e la finestra selezionata.',
    }
  const context = `${first.country} · ${dateLabel(first.date)} · ${first.title}`
  const observed = past ? first.actual : first.estimate
  const base = past ? first.estimate : first.previous
  const comparison = past ? 'al consenso' : 'al dato precedente'
  const prior =
    past && observed !== null && first.previous !== null
      ? ` Variazione dal precedente (${fmt(first.previous)}): ${signed(observed - first.previous)}.`
      : ''
  return {
    context,
    summary: `Confronti disponibili: ${comparable.length} su ${events.length}.${prior}`,
    limit: 'Gli scarti sono nelle unità del singolo indicatore. Non si sommano tra eventi diversi.',
    positives: [],
    risks: [],
    title:
      !comparable.length || observed === null || base === null
        ? `Manca un confronto con ${past ? 'il consenso' : 'il dato precedente'}.`
        : `${past ? 'Dato pubblicato' : 'Stima'} ${fmt(observed)}: ${observed === base ? `pari ${comparison}` : `${signed(observed - base)} rispetto ${comparison}`}.`,
    watch: past
      ? 'Un dato più alto non è sempre favorevole. Verifica unità e revisioni del dato precedente.'
      : 'La stima non è un risultato. Alla pubblicazione confronta il dato con il consenso dello stesso periodo.',
    checks: {
      growth: `Verifica quali società hanno ricavi o costi esposti al mercato ${first.country}. Cerca conferma nei volumi e nei margini del periodo di riferimento.`,
      tactical: `Per «${first.title}» verifica l’orario dell’annuncio e la prima seduta interessata. La sola data non identifica la reazione del mercato.`,
    },
  }
}
