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
import { impliedGrowth, type valuationPaths } from './valuationPaths.ts'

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
  const unknown = groups.Tutti.filter((s) => day && s.dayEUR == null).sort((a, b) => b.weight - a.weight)
  const breadth =
    driver === 'Tutti'
      ? `${groups.Positivi.length} in guadagno (${money(gains)}), ${groups.Negativi.length} in perdita (${money(losses)}).`
      : `${rows.length} su ${count - missing} posizioni con dato disponibile: ${money(net)}. Il filtro esclude i contributi di segno opposto.`
  const evidence = (s: Position, sum: number, label: string) =>
    `${s.id} (${money(change(s))}) rappresenta il ${percent((100 * change(s)) / sum)} ${label}${missing ? ' noti' : ''}.`
  return {
    context,
    title: missing
      ? `Seduta parziale: posizioni con importo disponibile ${count - missing} su ${count}`
      : `Contributo della selezione: ${money(net)}`,
    summary: breadth,
    limit: missing
      ? `Mancano importi sul ${percent(total(unknown.map((s) => s.weight)))} del portafoglio. Il saldo e la graduatoria possono cambiare.`
      : day
        ? 'Gli importi in euro non separano prezzo e cambio né spiegano il movimento.'
        : 'Il saldo usa il cambio attuale anche per il carico. Non misura il rendimento storico in euro.',
    positives: best ? [evidence(best, gains, 'dei guadagni')] : [],
    risks: worst ? [evidence(worst, losses, 'dei contributi negativi')] : [],
    watch: missing
      ? `Completa prima la seduta di ${unknown[0].id}, la posizione più pesante tra quelle senza importo.`
      : leader
        ? `Senza ${leader.id} il saldo della selezione sarebbe ${money(net - change(leader))}. Verifica il suo peso (${percent(leader.weight)} del portafoglio).`
        : 'Nessun contributo diverso da zero. Verifica la data dei prezzi caricati.',
    checks: leader && {
      growth: `Per ${leader.id} confronta il risultato dal carico (${pct(leader.ret)} in valuta locale) con ricavi e margine operativo sullo stesso periodo, se disponibile.`,
      tactical: `Un calo dell’1% di ${leader.id} vale oggi ${eur(leader.value / 100)} a cambio fermo. Confrontalo con la perdita massima accettabile per l’operazione.`,
    },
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
  const leader = rows.reduce<(typeof rows)[number] | undefined>(
    (top, s) => (!top || Math.abs(s.impact) > Math.abs(top.impact) ? s : top),
    undefined,
  )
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
  const nav = total(rows.map((s) => s.value))
  const offset = price * fx < 0 ? Math.min(Math.abs(price), Math.abs(fx)) : 0
  const localMove = sector === 'Tutti' || leader.sector === sector ? shock : 0
  const effects = [
    { value: price, text: `Prezzi ${pct(shock)} su ${eur(exposure)}: ${money(price)}.` },
    {
      value: fx,
      text: `Dollaro ${pct(usd)} su tutti i titoli in USD, dopo lo shock sui prezzi: ${money(fx)}.`,
    },
  ]
  return {
    context,
    title: `Variazione simulata del portafoglio: ${money(impact)}${nav ? ` (${pct((100 * impact) / nav)})` : ''}`,
    summary:
      offset >= 0.005
        ? `Prezzi e dollaro si compensano per ${eur(offset)}. A cambio fermo il saldo sarebbe ${money(price)}.`
        : `Valore dopo lo shock: ${eur(nav + impact)}, contro ${eur(nav)} oggi.`,
    limit: 'Lo scenario non misura la probabilità dello shock né il rischio di cambio sui ricavi.',
    positives: effects.filter((e) => e.value >= 0.005).map((e) => e.text),
    risks: effects.filter((e) => e.value <= -0.005).map((e) => e.text),
    watch:
      Math.abs(leader.impact) >= 0.005
        ? `${leader.id} ha l’impatto maggiore in valore assoluto (${money(leader.impact)}). Senza il suo contributo il saldo sarebbe ${money(impact - leader.impact)}.`
        : usd && !rows.some((s) => s.currency === 'USD')
          ? 'Non ci sono titoli quotati in USD. Il test non misura l’esposizione dei ricavi al cambio.'
          : 'Nessun impatto individuale al centesimo. Verifica settore e valute di quotazione.',
    checks:
      Math.abs(leader.impact) >= 0.005
        ? {
            growth: localMove
              ? `Per ${leader.id} prova una variazione del ${pct(localMove)} del P/E a utili invariati. Confrontala con la stessa variazione dell’EPS a multiplo fermo.`
              : `Per ${leader.id} qui cambia solo il controvalore in euro. Controlla in bilancio ricavi e costi in USD prima di modificare le stime sugli utili.`,
            tactical:
              leader.impact < 0
                ? `Confronta la perdita simulata su ${leader.id} (${eur(-leader.impact)}) con il limite per operazione. Controlla se i volumi permettono di ridurre la posizione.`
                : `Il guadagno su ${leader.id} non misura il rischio di uscita. Ripeti il test con un calo nel settore ${leader.sector} e cambio fermo.`,
          }
        : undefined,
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
    const simulated = unit === 'USD' && impact !== null && Math.abs(impact) >= 0.005
    const inverse = (base / current - 1) * 100
    return {
      context,
      title: `${name} ${pct((delta / base) * 100)}: con un euro si acquistano ${up ? 'più' : 'meno'} ${unit}`,
      summary: `Per chi detiene ${unit}, il valore in euro varia del ${pct(inverse)}. La conversione usa il rapporto inverso.`,
      limit: simulated
        ? 'La simulazione usa le posizioni attuali a prezzi locali fermi, non i pesi storici.'
        : 'La valuta di quotazione non identifica quella dei costi e dei ricavi.',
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
        ? 'Confronta l’effetto in euro con la variazione dei titoli in dollari nello stesso intervallo.'
        : `Verifica ricavi, costi e coperture in ${unit} nel bilancio delle partecipate.`,
      checks: {
        growth: `Confronta ricavi dichiarati e ricavi a cambi costanti. Verifica se i costi in ${unit} compensano parte dell’effetto sui ricavi.`,
        tactical: `Per tornare al valore iniziale in euro, un titolo in ${unit} dovrebbe variare del ${pct((100 * delta) / base)} in valuta locale, senza costi o dividendi.`,
      },
    }
  }
  const title = `${name}: differenza di ${signed(delta * 100)} punti base`
  const levels = `Dal ${fmt(base)}% al ${fmt(current)}%.`
  if (key.startsWith('HICP/'))
    return {
      context,
      title,
      summary: `${levels} Su base annua i prezzi ${current > 0 ? 'salgono' : current < 0 ? 'scendono' : 'sono invariati'}.`,
      limit: 'Il confronto tra due tassi annui non misura la variazione dei prezzi tra i due mesi.',
      positives: up ? [] : ['Un tasso annuo più basso può attenuare la pressione sul potere d’acquisto.'],
      risks:
        up && current > 0
          ? ['Le imprese che non riescono a trasferire i rincari ai clienti possono perdere margine.']
          : current > 0
            ? ['I prezzi restano superiori a un anno prima.']
            : [],
      watch:
        'Confronta la crescita dei ricavi con volumi e margine operativo: l’IPCA non misura i costi aziendali.',
      checks: {
        growth:
          'Verifica se i ricavi aumentano anche a quantità vendute costanti. Cerca nel bilancio la quota dovuta a prezzi e mix di prodotto.',
        tactical: `Confronta il ${fmt(current)}% con il consenso disponibile prima della pubblicazione. Lo scarto dalla base non è una sorpresa di mercato.`,
      },
    }
  if (key.startsWith('FM/'))
    return {
      context,
      title,
      summary: `${levels} Se il tasso su 100.000 € di debito seguisse l’intera variazione per un anno, gli interessi cambierebbero di ${money(delta * 1000)}.`,
      limit: 'È un esempio a capitale costante. Il tasso sui depositi BCE non è quello pagato dalle imprese.',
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
      watch:
        'Controlla debito a tasso variabile, coperture e prossime scadenze prima di stimare l’effetto sugli utili.',
      checks: {
        growth:
          'Rapporta la variazione degli interessi sul solo debito da rifinanziare al risultato operativo annuo.',
        tactical: `Verifica quanti dei ${fmt(Math.abs(delta * 100))} punti base erano già attesi. Confronta il titolo con il settore intorno alle decisioni BCE.`,
      },
    }
  const present = (rate: number) => 100 / (1 + rate / 100) ** 10
  return {
    context,
    title,
    summary:
      base > -100 && current > -100
        ? `${levels} Con sconto annuo composto, 100 € tra dieci anni valgono oggi ${eur(present(current))} anziché ${eur(present(base))}.`
        : levels,
    limit:
      'Il decennale non include il premio per il rischio azionario. Da solo non spiega i prezzi dei titoli.',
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
    watch: `In Valutazioni varia solo lo sconto di ${signed(delta)} punti percentuali e lascia fermi utili e multiplo.`,
    checks: {
      growth:
        'Ripeti la prova a cinque e dieci anni. Confronta gli scarti percentuali per isolare quanto pesa la distanza degli utili.',
      tactical:
        'Confronta le stesse date sul titolo e sul settore. Controlla se nel frattempo sono usciti risultati o nuove stime.',
    },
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
      risks: [],
      limit: 'È una soglia di pareggio, non un utile osservato né una stima di consenso.',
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
  if (!model.source?.trim()) risks.push('Fonte e periodo dell’EPS non indicati.')
  const required = impliedGrowth({ ...model, multiple: selected.multiple }, s.price)
  const cushion = selected.growth - required
  const terminalEPS = selected.exit / selected.multiple
  const discounted = selected.value * ((100 + model.discount) / (101 + model.discount)) ** model.years
  return {
    context,
    title: `Valore attuale ${amount(selected.value)} (${pct(selected.gap)} sul prezzo)`,
    summary: `Per giustificare ${amount(s.price)} al P/E scelto serve una variazione annua dell’EPS del ${pct(required)}. ${
      Math.abs(cushion) < 0.005
        ? 'L’ipotesi coincide con la soglia.'
        : `L’ipotesi è ${fmt(Math.abs(cushion))} punti percentuali ${cushion > 0 ? 'sopra' : 'sotto'} questa soglia.`
    }`,
    limit: 'Il modello esclude i dividendi. Lo scarto dal prezzo non è un rendimento atteso.',
    positives,
    risks,
    watch: `Verifica se l’EPS può variare del ${percent(selected.growth)} annuo e se il P/E finale di ${fmt(selected.multiple, 1)}× è sostenibile. Sconto: ${percent(model.discount)}.`,
    checks: {
      growth: `L’EPS dovrebbe passare da ${amount(model.eps)} a ${amount(terminalEPS)} in ${horizon}. Verifica la coerenza con ricavi, margini e numero di azioni.`,
      tactical: `Con un punto in più di sconto e le altre ipotesi ferme, il valore scende a ${amount(discounted)} (${pct(100 * (discounted / s.price - 1))} sul prezzo). Non è un livello di uscita.`,
    },
  }
}
