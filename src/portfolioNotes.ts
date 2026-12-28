import type { Note } from './analystNote'
import {
  dateLabel,
  eur,
  fmt,
  pct,
  signed,
  total,
  type Assumptions,
  type Book,
  type Position,
  type Thesis,
  type scenarios,
  type stress,
} from './book.ts'
import { percent } from './brief.ts'
import type { contributions, Driver } from './flows.ts'
import type { MacroSeries } from './macroHistory.ts'
import type { valuationPaths } from './valuationPaths.ts'

const money = (n: number) => `${signed(Math.abs(n) < 0.005 ? 0 : n)} €`
const neutral = (context: string, title: string, watch: string): Note => ({
  context,
  title,
  positives: [],
  risks: [],
  watch,
})

export function contributionNote(
  { groups, gains, losses, missing }: ReturnType<typeof contributions>,
  day: boolean,
  driver: Driver,
): Note {
  const context = `${day ? 'Seduta' : 'Dal carico'} · ${driver}`
  const rows = groups[driver]
  const count = groups.Tutti.length
  if (!rows.length || missing === count)
    return neutral(
      context,
      count && missing === count
        ? 'Importi di seduta non disponibili'
        : 'Nessuna posizione per questi filtri',
      missing
        ? 'Completa gli importi di seduta in euro prima di confrontare i contributi.'
        : 'Controlla i filtri su titolo, settore e contributo.',
    )
  const change = (s: Position) => (day ? s.dayEUR! : s.pl)
  const ranked = rows
    .filter((s) => (!day || s.dayEUR != null) && change(s) !== 0)
    .sort((a, b) => Math.abs(change(b)) - Math.abs(change(a)))
  const best = ranked.find((s) => change(s) > 0)
  const worst = ranked.find((s) => change(s) < 0)
  const leader = ranked[0]
  const net = driver === 'Tutti' ? gains + losses : driver === 'Positivi' ? gains : losses
  const evidence = (s: Position, sum: number, label: string) =>
    `${s.id} (${money(change(s))}) rappresenta il ${percent((100 * change(s)) / sum)} ${label}${missing ? ' noti' : ''}.`
  return {
    context,
    title: missing
      ? `Seduta parziale: posizioni con importo disponibile ${count - missing} su ${count}`
      : `Contributo della selezione: ${money(net)}`,
    positives: best ? [evidence(best, gains, 'dei guadagni')] : [],
    risks: worst ? [evidence(worst, losses, 'dei contributi negativi')] : [],
    watch: missing
      ? 'I contributi mancanti possono cambiare la graduatoria e il saldo della seduta.'
      : leader
        ? `Senza ${leader.id} il saldo della selezione sarebbe ${money(net - change(leader))}. Verifica il suo peso (${percent(leader.weight)} del portafoglio).`
        : 'Nessun contributo diverso da zero. Verifica la data dei prezzi caricati.',
  }
}

export function thesisNote(
  rows: Position[],
  theses: Book['theses'],
  filter: string,
  flag: (s: Position, t?: Thesis) => string,
): Note {
  const context = `Tesi · ${filter}`
  if (!rows.length)
    return neutral(context, 'Nessun dossier nella selezione', 'Controlla anche i dossier negli altri stati.')
  const documented = (s: Position) => !!(theses[s.id]?.idea?.trim() && theses[s.id]?.invalid?.trim())
  const incomplete = rows.filter((s) => !documented(s))
  const alerts = rows.filter((s) => flag(s, theses[s.id]))
  const weight = (list: Position[]) => percent(total(list.map((s) => s.weight)))
  const review = rows
    .filter((s) => theses[s.id]?.review)
    .sort((a, b) => theses[a.id].review.localeCompare(theses[b.id].review))[0]
  const focus = alerts[0] ?? incomplete[0] ?? review ?? rows[0]
  const thesis = theses[focus.id]
  let next = 'Fissa una data di revisione'
  if (!thesis?.idea?.trim()) next = 'Definisci la tesi'
  else if (!thesis.invalid?.trim()) next = 'Indica cosa invaliderebbe la tesi'
  else if (thesis.review) next = `Revisione il ${dateLabel(thesis.review)}`
  const risks = []
  if (alerts.length) risks.push(`Avvisi attivi sul ${weight(alerts)} del portafoglio.`)
  if (incomplete.length)
    risks.push(`Sul ${weight(incomplete)} del portafoglio manca l’idea o il criterio di invalidazione.`)
  return {
    context,
    title: `Dossier con tesi e criterio di invalidazione: ${rows.length - incomplete.length} su ${rows.length}`,
    positives:
      incomplete.length < rows.length
        ? [
            `Il ${weight(rows.filter(documented))} del portafoglio ha criteri scritti per riesaminare la tesi.`,
          ]
        : [],
    risks,
    watch: `${focus.id} (${percent(focus.weight)} del portafoglio): ${flag(focus, thesis) || next}.`,
  }
}

export function riskNote(
  rows: ReturnType<typeof stress>,
  sector: string,
  shock: number,
  usd: number,
  impact: number,
): Note {
  const context = `Stress test · ${sector}`
  const leader = rows[0]
  if (!leader || (!shock && !usd))
    return neutral(
      context,
      !leader ? 'Nessuna posizione da simulare' : 'Scenario azzerato: nessuna variazione simulata',
      !leader
        ? 'Aggiungi posizioni per misurare l’impatto.'
        : 'Prova separatamente uno shock sui prezzi e uno sul dollaro per distinguere le due esposizioni.',
    )
  const exposure = total(rows.filter((s) => sector === 'Tutti' || s.sector === sector).map((s) => s.value))
  const price = (exposure * shock) / 100
  // Attribute the interaction to the dollar, applied after the price shock.
  const fx = usd ? impact - price : 0
  const effects = [
    { value: price, text: `Prezzi ${pct(shock)} su ${eur(exposure)}: ${money(price)}.` },
    {
      value: fx,
      text: `Dollaro ${pct(usd)} su tutti i titoli in USD, dopo lo shock sui prezzi: ${money(fx)}.`,
    },
  ]
  return {
    context,
    title: `Variazione simulata del portafoglio: ${money(impact)}`,
    positives: effects.filter((e) => e.value >= 0.005).map((e) => e.text),
    risks: effects.filter((e) => e.value <= -0.005).map((e) => e.text),
    watch:
      Math.abs(leader.impact) >= 0.005
        ? `L’effetto maggiore in valore assoluto è su ${leader.id} (${money(leader.impact)}). Lo scenario non stima la probabilità dello shock.`
        : usd && !rows.some((s) => s.currency === 'USD')
          ? 'Non ci sono titoli quotati in USD. Il test non misura l’esposizione dei ricavi al cambio.'
          : 'Nessun impatto individuale al centesimo. Verifica settore e valute di quotazione.',
  }
}

export function macroNote(
  { key, name, unit, points }: MacroSeries,
  context: string,
  current: number,
  base: number,
  impact: number | null,
): Note {
  if (points.length < 2)
    return neutral(
      context,
      `${name}: storico insufficiente`,
      'Serve una seconda rilevazione per misurare la variazione.',
    )
  if (![current, base].every(Number.isFinite) || (unit !== '%' && (base <= 0 || current <= 0)))
    return neutral(
      context,
      `${name}: confronto non valido`,
      'Controlla la base e la rilevazione selezionata.',
    )
  const delta = current - base
  if (!delta)
    return neutral(
      context,
      `${name}: il valore coincide con la base`,
      'Confronta due date diverse e verifica le oscillazioni intermedie.',
    )
  const up = delta > 0
  if (unit !== '%') {
    const simulated = impact !== null && Math.abs(impact) >= 0.005
    return {
      context,
      title: `${name} ${pct((delta / base) * 100)}: con un euro si acquistano ${up ? 'più' : 'meno'} ${unit}`,
      positives: [
        simulated && impact > 0
          ? `Ai prezzi attuali, la conversione dei titoli in USD aggiungerebbe ${eur(impact)}.`
          : up
            ? `Acquisti in ${unit} meno costosi a prezzi locali invariati.`
            : `Ricavi in ${unit} di maggior valore se convertiti in euro.`,
      ],
      risks: [
        simulated && impact < 0
          ? `Ai prezzi attuali, la conversione dei titoli in USD sottrarrebbe ${eur(-impact)}.`
          : up
            ? `I ricavi in ${unit} valgono meno in euro a parità di volumi e prezzi.`
            : `Acquisti in ${unit} più costosi a prezzi locali invariati.`,
      ],
      watch: simulated
        ? 'Verifica il peso dei titoli in USD. È una simulazione sulle posizioni attuali, non il risultato storico.'
        : `Verifica costi, ricavi e coperture in ${unit}: non si deducono dalla valuta di quotazione.`,
    }
  }
  const title = `${name}: differenza di ${signed(delta * 100)} punti base`
  if (key.startsWith('HICP/'))
    return {
      context,
      title,
      positives: up ? [] : ['Un tasso annuo più basso può attenuare la pressione sul potere d’acquisto.'],
      risks: up
        ? ['Le imprese che non riescono a trasferire i rincari ai clienti possono perdere margine.']
        : current > 0
          ? ['I prezzi restano superiori a un anno prima.']
          : [],
      watch: 'Confronta i prossimi dati mensili con i margini delle imprese: l’IPCA non misura i loro costi.',
    }
  if (key.startsWith('FM/'))
    return {
      context,
      title,
      positives: [
        up
          ? 'La BCE remunera di più i depositi delle banche.'
          : 'Il costo dei prestiti a tasso variabile potrebbe diminuire.',
      ],
      risks: [
        up
          ? 'Per chi si rifinanzia il costo del debito potrebbe salire.'
          : 'La BCE remunera meno i depositi delle banche.',
      ],
      watch: 'Verifica le scadenze del debito: il tasso BCE non coincide con quello pagato dalle imprese.',
    }
  return {
    context,
    title,
    positives: [
      up
        ? 'Il rendimento di riferimento per chi reinveste a dieci anni è più alto.'
        : 'Uno sconto più basso aumenterebbe il valore attuale degli stessi flussi futuri.',
    ],
    risks: [
      up
        ? 'Uno sconto più alto ridurrebbe soprattutto il valore dei flussi lontani.'
        : 'Chi reinveste alla stessa scadenza trova un rendimento di riferimento inferiore.',
    ],
    watch:
      'Prova un diverso tasso di sconto in Valutazioni: il decennale non include il premio per il rischio azionario.',
  }
}

export const valuationAmount = (n: number) =>
  n >= 1e6 || (n > 0 && n < 0.01) ? n.toExponential(2).replace('.', ',') : fmt(n)

export function valuationNote(
  s: Position,
  model: Assumptions,
  estimates: ReturnType<typeof scenarios>,
  path: ReturnType<typeof valuationPaths>[number],
): Note {
  const horizon = `${model.years} ${model.years === 1 ? 'anno' : 'anni'}`
  const context = `${s.id} · ${path.name} · ${horizon}`
  const amount = (value: number) => `${valuationAmount(value)} ${s.currency}`
  const [low, , high] = estimates
  const selected = estimates.find((r) => r.name === path.name)
  if (!selected)
    return {
      context,
      title: `Per giustificare ${amount(s.price)} serve un EPS iniziale di ${amount(path.points[model.years - 1])}`,
      positives: [],
      risks: ['È una soglia di pareggio, non un utile osservato né una stima di consenso.'],
      watch:
        'Inserisci l’EPS normalizzato con fonte e periodo per confrontare il valore attuale con il prezzo.',
    }
  const risks = [],
    positives = []
  if (high.gap < -0.005)
    risks.push(
      `Anche nello scenario espansivo il valore attuale resta sotto il prezzo del ${fmt(-high.gap)}%.`,
    )
  else if (low.gap < -0.005)
    risks.push(`Nello scenario prudente il valore attuale è inferiore al prezzo del ${fmt(-low.gap)}%.`)
  if (low.gap >= 0.005) positives.push(`Anche lo scenario prudente supera il prezzo del ${fmt(low.gap)}%.`)
  else if (high.gap >= 0.005) positives.push(`Lo scenario espansivo supera il prezzo del ${fmt(high.gap)}%.`)
  if (!model.source) risks.push('Fonte e periodo dell’EPS non indicati.')
  return {
    context,
    title: `Valore attuale ${amount(selected.value)} (${pct(selected.gap)} sul prezzo)`,
    positives,
    risks,
    watch: `Verifica se crescita annua dell’EPS del ${percent(selected.growth)} e P/E finale di ${fmt(selected.multiple, 1)}× sono sostenibili. Sconto ipotizzato: ${percent(model.discount)}.`,
  }
}
