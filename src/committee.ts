import { dateLabel, fmt, pct, total, type Book } from './book.ts'
import { analystContext, contextLimit, impact, percent, type Brief, type Markets } from './brief.ts'
import { desks, type Desk } from './analystModel.ts'
import { impliedGrowth } from './valuationPaths.ts'
import { statementKey, statementDelta } from './statementHistory.ts'
import { dcf } from './dcf.ts'
import { sectorModel } from './opportunityReview.ts'
import { metrics } from './thesisMonitor.ts'

function supportingFacts(book: Book, s: Holding['s']) {
  const key = statementKey(s)
  const m = key && !sectorModel(s.sector) && book.dcf?.[key]
  const valuation = m && dcf(m, s.price)
  const [last, prior] = book.statementHistory?.[key] ?? []
  const changes = last && prior ? statementDelta(prior, last) : []
  return [
    ...(valuation
      ? [
          `DCF FCFE locale, fonte del ${m.date}: scarto ${pct(valuation.gap)}, peso terminale ${fmt(valuation.terminalWeight)}%, crescita implicita ${valuation.implied === null ? 'fuori intervallo' : pct(valuation.implied)}. Non è un dato di mercato.`,
        ]
      : []),
    ...(last
      ? [
          `Ultimo controllo salvato ${last.captured}, ${last.source} al ${last.asOf}${last.partial ? ', parziale' : ''}: ${last.rules.filter((r) => r.breached).length} soglie violate su ${last.rules.filter((r) => r.breached !== null).length} verificabili. Non inferire lo stato attuale.`,
          ...(['annual', 'quarter'] as const).flatMap((period) => {
            const row = last[period]
            if (!row) return []
            const values = (Object.keys(metrics) as (keyof typeof metrics)[]).flatMap((key) =>
              row[key] == null ? [] : [`${metrics[key]} ${fmt(row[key])}%`],
            )
            return values.length
              ? [
                  `${period === 'annual' ? 'Esercizio' : 'Trimestre'} ${row.date}${row.previous ? `, confronto ${row.previous}` : ''} · ${values.join('; ')}.`,
                ]
              : []
          }),
        ]
      : []),
    ...changes.map(
      (d) =>
        `${d.period === 'annual' ? 'Anno' : 'Trimestre'} ${d.from} → ${d.to}, ${d.metric}: ${fmt(d.delta)} punti percentuali${d.from === d.to ? ' (rettifica, non crescita)' : ''}.`,
    ),
  ]
}

type Holding = Brief['holdings'][number]
const weight = (items: Holding[]) => total(items.map(({ s }) => s.weight))

export function committeeEvidence(book: Book, b: Brief) {
  const { holdings, valued } = b
  const firstSector = b.sectors[0]
  const growth = holdings.filter(({ s }) => book.theses[s.id]?.strategy?.trim().toLowerCase() === 'growth')
  const watched = ({ s, defined }: Holding) => defined && book.theses[s.id]?.watch?.trim()
  const defensible = ({ s, defined }: Holding) => defined && book.theses[s.id]?.invalid?.trim()
  const blind = holdings.filter((h) => !defensible(h))
  const exposed = blind.filter((h) => h.alert)
  const fragile = valued.filter(({ estimates: [low, base] }) => low.gap < 0 && base.gap >= 0)
  const contested = fragile.filter((h) => !defensible(h) || h.alert)
  const models = holdings
    .filter((h) => h.estimates.length)
    .map((h) => ({
      id: h.s.id,
      weight: h.s.weight,
      assumed: h.estimates[1].growth,
      required: impliedGrowth(book.models![h.s.id], h.s.price),
      compressed: impliedGrowth(book.models![h.s.id], h.s.price, 0.8),
      gaps: h.estimates.map(({ gap }) => gap),
    }))
  const vulnerable = models.filter((m) => m.compressed > m.assumed + 1e-9)
  const evenOptimistic = models.filter((m) => m.gaps[2] < 0)
  const overlap = weight(holdings.filter(({ s }) => s.sector === firstSector.name && s.currency === 'USD'))
  const squares = total(holdings.map(({ s }) => (s.weight / 100) ** 2))
  return {
    growth: weight(growth),
    monitored: weight(growth.filter(watched)),
    modeled: weight(growth.filter((h) => h.estimates.length)),
    vulnerable: total(vulnerable.map((m) => m.weight)),
    models,
    supporting: new Map(holdings.map(({ s }) => [s.id, supportingFacts(book, s)])),
    lead: models.at(0),
    evenOptimistic: total(evenOptimistic.map((m) => m.weight)),
    optimisticExample: evenOptimistic.at(0),
    // Rebase to the modeled sleeve; missing valuations are not zero-return forecasts.
    gaps:
      b.coverage > 0
        ? [0, 1, 2].map((i) => total(valued.map((h) => (h.estimates[i].gap * h.s.weight) / b.coverage)))
        : [],
    fragile: weight(fragile),
    contested: weight(contested),
    blind: weight(blind),
    unmonitored: weight(holdings.filter((h) => !watched(h))),
    exposed: weight(exposed),
    counterexample: exposed[0] ?? blind[0],
    effective: squares ? 1 / squares : null,
    overlap,
    // On the intersection the loss is 1 − 0.85 × 0.90, not 25%.
    stress: firstSector ? -0.15 * firstSector.weight - 0.1 * b.usd + 0.015 * overlap : null,
    fx: [-10, -5, 5, 10].map((shock) => ({
      label: `EUR/USD ${shock > 0 ? '+' : ''}${shock}%`,
      value: b.usd * (1 / (1 + shock / 100) - 1) || 0,
    })),
  }
}

type Evidence = ReturnType<typeof committeeEvidence>

// Only an explicitly selected case adds individual ratios. Never serialize
// model inputs, saved sources, thesis text, balances or checklist state.
export function committeeContext(
  b: Brief,
  markets: Markets,
  symbols: boolean,
  desk: Desk,
  e: Evidence,
  focus = '',
  shareChecks = false,
) {
  const base = analystContext(b, markets, symbols)
  if (e.stress === null) return base
  const lines: Record<Desk, string> = {
    committee: e.lead
      ? `[C] Scarto positivo o nullo in base ma negativo nel prudente e, insieme, avviso o tesi senza criterio di invalidazione: ${percent(e.contested)}.`
      : '[C] Nessuna stima valida da incrociare con gli avvisi.',
    growth: `[G] Strategia Growth: ${percent(e.growth)}; Growth con tesi e monitoraggio scritti: ${percent(e.monitored)}. ${e.lead ? `Crescita EPS ipotizzata insufficiente a giustificare il prezzo con multiplo finale −20%: ${percent(e.vulnerable)}.` : 'Nessun modello valido.'}`,
    valuation: `[V] ${e.lead ? `Scarto da non negativo in base a negativo nel prudente (crescita EPS −5 punti, multiplo −20%, sconto invariato): ${percent(e.fragile)}.` : 'Senza stime valide. Nessun confronto col prezzo.'}`,
    risk: `[R] Primo settore: ${percent(b.sectors[0].weight)}; intersezione con USD: ${percent(e.overlap)}. Settore −15% e dollaro in euro −10% simultanei: ${pct(e.stress)} sul totale.`,
    macro: `[FX] EUR/USD +10% a prezzi locali invariati: ${pct(e.fx[3].value)} sul totale. Solo valuta di quotazione.`,
    challenge: `[D] Senza tesi scritta o senza criterio di invalidazione: ${percent(e.blind)}; con questa lacuna e un avviso: ${percent(e.exposed)}.${e.lead ? ` Stima inferiore al prezzo anche nell'espansivo (crescita +5 punti, multiplo +20%): ${percent(e.evenOptimistic)}.` : ''}`,
  }
  const selected = desk === 'committee' ? desks : [desk]
  const item = b.holdings.find((h) => h.s.id === focus)
  const model = e.models.find((m) => m.id === focus)
  const specific = item
    ? [
        `[T] Approfondisci la singola posizione ${symbols ? item.s.id : 'senza identificarla'}: peso ${percent(item.s.weight)}, quotazione ${item.s.currency}. Prezzo locale −10% a cambio fisso: ${impact(item.s.weight, -10)} sul totale.`,
        model
          ? `Scarti prudente/base/espansivo: ${model.gaps.map(pct).join(' / ')}. Crescita EPS annua implicita a sconto invariato ${pct(model.required)}, con P/E finale ridotto del 20% ${pct(model.compressed)}. Ipotesi locali, non consenso.`
          : 'Modello non disponibile per gli EPS. Non stimare un valore da multipli.',
        ...(shareChecks ? (e.supporting.get(item.s.id) ?? []) : []),
      ]
    : []
  return [
    'Calcoli locali: pesi sul totale aperto, categorie sovrapponibili. Scenari ipotetici, non previsioni.',
    ...specific,
    ...selected.map((key) => lines[key]),
    base,
  ]
    .join('\n')
    .slice(0, contextLimit)
}

export type DeskBrief = {
  title: string
  finding: string
  chart: string
  bars: { label: string; value: number }[]
  signed?: boolean
  limit: string
  checks: string[]
  prompt: string
}

export function deskBrief(desk: Desk, b: Brief, book: Book, e: Evidence): DeskBrief {
  const { lead, counterexample, optimisticExample } = e
  const sector = b.sectors[0]
  const open = !!sector
  const missing = 'Nessuna posizione aperta. Importa i titoli in Dati per calcolare le esposizioni.'
  const model = lead && book.models![lead.id]
  const source = model
    ? `Valutazioni · ${lead!.id} · ${dateLabel(model.date)} · ${model.source || 'Fonte non indicata'}`
    : 'Valutazioni · Salva EPS normalizzato, ipotesi e fonte per confrontare gli scenari'
  const coverage = `Modelli validi: ${b.valued.length} su ${b.holdings.length} (${percent(b.coverage)} del totale).`
  switch (desk) {
    case 'committee':
      return {
        title: 'Dove si incrociano i rischi?',
        finding: !open
          ? missing
          : e.contested > 0
            ? `Sul ${percent(e.contested)} del capitale il margine sparisce nello scenario prudente e c’è un avviso o manca una tesi falsificabile. Verifica prima queste ipotesi.`
            : `Il primo settore, ${sector.name}, pesa il ${percent(sector.weight)}. Con il settore a −15% e il dollaro a −10% in euro, l’impatto congiunto è ${pct(e.stress!)}. ${lead ? `Il ${percent(e.fragile)} passa da uno scarto non negativo a uno negativo nel prudente.` : 'Senza modelli non si può dire se il prezzo compensi il rischio.'}`,
        chart: 'Peso sul totale · le aree possono sovrapporsi',
        bars: [
          { label: 'Prime tre o meno', value: b.top },
          { label: 'Quotate in USD', value: b.usd },
          { label: 'Senza tesi falsificabile', value: e.blind },
          { label: 'Senza modello', value: weight(b.holdings.filter((h) => !h.estimates.length)) },
        ],
        limit: `Portafoglio, Tesi e Valutazioni · ${coverage} I pesi non misurano la probabilità di perdita.`,
        checks: [
          'Confronta la crescita richiesta dal prezzo con la capacità di generare cassa.',
          'Verifica se il primo settore e il dollaro colpiscono gli stessi titoli.',
          'Annota nel dossier il dato che farebbe cambiare giudizio e la prossima revisione.',
        ],
        prompt:
          'Quale ipotesi va verificata per prima? Confronta le cinque letture, indica dove divergono e quali dati potrebbero cambiare la sintesi.',
      }
    case 'growth':
      return {
        title: 'Quanta crescita richiede il prezzo?',
        finding: !open
          ? missing
          : lead
            ? `${lead.id}, il titolo con maggior peso tra quelli valutati: a multiplo finale ridotto del 20%, la crescita annua richiesta ${lead.compressed > lead.assumed + 1e-9 ? 'supera' : 'non supera'} quella del modello. Questo test mette in difficoltà il ${percent(e.vulnerable)} del portafoglio considerando tutti i modelli.`
            : `La strategia Growth pesa il ${percent(e.growth)}. Per il ${percent(e.monitored)} del totale c’è anche una tesi Growth con indicatori da seguire. Senza stime non si può ricavare la crescita implicita.`,
        chart: lead
          ? `EPS annuo · ${lead.id} · ${model!.years} ${model!.years === 1 ? 'anno' : 'anni'}`
          : 'Strategia Growth · peso sul totale',
        bars: lead
          ? [
              { label: 'Ipotesi salvata', value: lead.assumed },
              { label: 'Richiesta dal prezzo', value: lead.required },
              { label: 'Con multiplo −20%', value: lead.compressed },
            ]
          : [
              { label: 'Growth', value: e.growth },
              { label: 'Con monitoraggio', value: e.monitored },
              { label: 'Con modello', value: e.modeled },
            ],
        signed: !!lead,
        limit: `${source}. ${lead ? 'Tasso che rende il valore attuale pari al prezzo a sconto invariato, senza dividendi. ' : ''}Non è crescita osservata né consenso.`,
        checks: [
          'Confronta ricavi e volumi su trimestri omologhi, separando prezzi e acquisizioni.',
          'Riconcilia EPS diluito, utile e flusso di cassa libero nel bilancio.',
          'Verifica se la crescita regge senza riacquisti di azioni o espansione dei margini.',
        ],
        prompt:
          'Quali verifiche su crescita organica, margini e conversione in cassa distinguono una crescita duratura da un aumento meccanico dell’EPS?',
      }
    case 'valuation':
      return {
        title: 'Il margine resiste nel caso prudente?',
        finding: !open
          ? missing
          : lead
            ? `${coverage} Il ${percent(b.belowPrice)} del totale è già sotto il prezzo in base. Un altro ${percent(e.fragile)} scende sotto il prezzo nel prudente.`
            : `Manca una stima utilizzabile. Parti da ${b.holdings[0].s.id}, la posizione maggiore: verifica l’EPS nella valuta della quotazione.`,
        chart: 'Scarto medio ponderato · solo capitale con stima',
        bars: e.gaps.map((value, i) => ({ label: ['Prudente', 'Base', 'Espansivo'][i], value })),
        signed: true,
        limit: lead
          ? 'Valutazioni · Valore attuale / prezzo − 1. Crescita ±5 punti e multiplo ±20%, senza dividendi. Orizzonti e date possono differire.'
          : source,
        checks: [
          'Controlla data, valuta, rettifiche e rapporto ADR dell’EPS.',
          'Giustifica il multiplo finale con crescita e redditività a regime.',
          'Isola l’effetto di un punto in più sul tasso di sconto.',
        ],
        prompt:
          'Come distinguere un prezzo esigente da ipotesi troppo prudenti? Separa crescita, multiplo finale e sconto, senza estendere le stime ai titoli scoperti.',
      }
    case 'risk':
      return {
        title: 'Quante posizioni contano davvero?',
        finding: !open
          ? missing
          : `Posizioni aperte: ${b.holdings.length}. Numero effettivo a parità di peso: ${fmt(e.effective!, 1)}. ${e.overlap ? `Il ${percent(e.overlap)} è sia in ${sector.name} sia quotato in USD: qui gli shock si moltiplicano.` : `Nessun titolo del primo settore (${sector.name}) è quotato in USD.`}`,
        chart: 'Impatto sul totale · altre variabili ferme',
        bars: open
          ? [
              { label: `${sector.name} −15%`, value: -0.15 * sector.weight },
              { label: 'USD in EUR −10%', value: -0.1 * b.usd || 0 },
              { label: 'Shock congiunto', value: e.stress! },
            ]
          : [],
        signed: true,
        limit:
          'Portafoglio · Numero effettivo = 1 / somma dei pesi frazionari al quadrato. Sull’incrocio la perdita è 23,5%. Non stima correlazioni o volatilità.',
        checks: [
          'Cerca clienti, fornitori e mercati finali comuni alle prime posizioni.',
          'Controlla la classificazione del settore dominante rispetto ai ricavi effettivi.',
          'Confronta la perdita simulata con la soglia di rischio del portafoglio.',
        ],
        prompt:
          'Quali fattori comuni potrebbero amplificare lo shock congiunto di settore e cambio? Distingui sovrapposizione aritmetica e correlazione da verificare.',
      }
    case 'macro':
      return {
        title: 'Quanto pesa la conversione in euro?',
        finding: !open
          ? 'Portafoglio vuoto. Puoi comunque confrontare le rilevazioni BCE e i titoli dei comunicati disponibili.'
          : b.usd
            ? `Il ${percent(b.usd)} è quotato in USD. L’euro a +10% contro dollaro vale ${pct(e.fx[3].value)} sul totale; un calo diretto del dollaro del 10% in euro vale invece ${impact(b.usd, -10)}.`
            : 'Nessun titolo quotato in dollari. Ricavi, costi o debito in valuta possono comunque esporre al cambio.',
        chart: 'Impatto sul totale · prezzi locali fermi',
        bars: e.fx,
        signed: true,
        limit: `Portafoglio · EUR/USD applicato: ${fmt(book.fx, 4)} del ${dateLabel(book.fxDate)}. I valori in euro si dividono per il fattore di cambio. Coperture e ricavi esclusi.`,
        checks: [
          'Confronta il cambio applicato con la data della rilevazione BCE.',
          'Distingui valuta di quotazione, ricavi, costi e coperture nelle note al bilancio.',
          'Confronta la curva AAA e lo sconto del modello senza equipararli.',
        ],
        prompt:
          'Come cambiano conversione in euro e rischio operativo se l’euro si rafforza? Distingui i canali di cambio e tassi usando solo rilevazioni datate.',
      }
    case 'challenge':
      return {
        title: 'Che cosa smentirebbe la tesi?',
        finding: !open
          ? missing
          : optimisticExample
            ? `Il ${percent(e.evenOptimistic)} del portafoglio resta sotto il prezzo anche nello scenario espansivo. Per ${optimisticExample.id} lo scarto è ${pct(optimisticExample.gaps[2])}: quali prove giustificherebbero ipotesi ancora più favorevoli?`
            : counterexample
              ? `${counterexample.s.id} (${percent(counterexample.s.weight)}) · ${counterexample.alert ? `${counterexample.alert}. ` : ''}${counterexample.defined ? 'Manca una condizione di invalidazione.' : 'Manca una tesi scritta.'} ${counterexample.alert ? 'Un avviso da solo non dimostra che la tesi sia falsa.' : 'Scrivi un fatto osservabile che contraddirebbe la tua lettura.'}`
              : 'Ogni tesi ha un criterio di invalidazione scritto. Verifica se è misurabile e se potrebbe davvero cambiare la conclusione.',
        chart: 'Lacune nei dossier · peso sul totale',
        bars: [
          { label: 'Senza tesi', value: b.undefinedWeight },
          { label: 'Senza tesi o indicatore', value: e.unmonitored },
          { label: 'Senza tesi o criterio', value: e.blind },
          { label: 'Quest’ultima + avviso', value: e.exposed },
        ],
        limit: optimisticExample
          ? `Valutazioni · Crescita +5 punti, multiplo +20%. ${coverage} Il grafico verifica solo la presenza dei campi nelle tesi.`
          : 'Tesi · Solo presenza dei campi e avvisi attivi, non qualità delle argomentazioni. Priorità alle lacune con avviso, poi al peso.',
        checks: [
          'Scrivi la migliore spiegazione alternativa degli ultimi risultati.',
          'Indica una soglia numerica, una fonte indipendente e una scadenza.',
          'Cerca una prova contraria prima di aggiornare la tesi.',
        ],
        prompt:
          'Formula la più forte obiezione alla lettura favorevole del portafoglio. Quale prova la smentirebbe? Non attribuire contenuti alle tesi private.',
      }
  }
}
