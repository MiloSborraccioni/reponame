// The model can select a view, never a URL, request payload or portfolio mutation.
export const destinations = [
  'seduta',
  'orbite',
  'grafico',
  'fondamentali',
  'bilanci',
  'dossier',
  'valutazione',
  'tesi',
  'rischio',
  'macro',
  'portafoglio',
  'diario',
  'contabilita',
  'documenti',
  'comitato',
  'avvisi',
  'intelligence',
  'quotazioni',
  'panoramica',
  'nessuna',
] as const
export type Destination = (typeof destinations)[number]
const rules: Partial<Record<Destination, RegExp>> = {
  fondamentali:
    /\b(storico (?:e |dei )?(?:bilanci|prezzi)|prezzi storici|dati storici|storico di|analisi fondamentale)\b/,
  bilanci: /\b(bilanc(?:i|io)|fondamentali|ricavi|utile netto|margini|flussi di cassa|free cash flow)\b/,
  grafico: /\b(grafic[oi]|tradingview|cand(ele|ela)|rsi|analisi tecnica|support[oi]|resistenz[ae])\b/,
  orbite: /\b(orbit[ae]|mosaico)\b/,
  seduta: /\b(seduta|oggi|giornat[ae]|rialzi|ribassi|guadagna|perde|variazioni)\b/,
  valutazione: /\b(valutazion[ei]|dcf|valore intrinseco|scenari)\b/,
  rischio: /\b(rischi[oa]|stress|shock|monte carlo)\b/,
  tesi: /\b(tesi|ipotesi)\b/,
  avvisi: /\b(avvisi|scadenz[ea]|revisioni)\b/,
  macro: /\b(macro|inflazione|bce|fed|eurostat|tassi)\b/,
  diario: /\b(diario|operazioni)\b/,
  contabilita: /\b(contabilita|sella|dividend[oi]|rendimenti)\b/,
  documenti: /\b(documenti|fonti primarie)\b/,
  comitato: /\b(comitato|analista|analisti)\b/,
  intelligence: /\b(intelligence|briefing)\b/,
  quotazioni: /\b(quotazioni|prezzi|intraday)\b/,
  portafoglio: /\b(portafoglio|posizioni|pesi)\b/,
  panoramica: /\b(panoramica|home)\b/,
  dossier: /\b(dossier|scheda)\b/,
}
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
// This action is only available to the local parser, never to the online router.
export type LocalCommand = Destination | 'tesiPortafoglio'

export function councilIntent(question: string) {
  const text = normalize(question)
  return (
    !/^(apri|mostra(?:mi)?|vai|portami|visualizza|elenca)\b/.test(text) &&
    /\b(tesi|controtesi|consigl(?:i|io|iami|ieresti)|priorita|comitato|cosa (?:devo )?rivedere)\b/.test(text)
  )
}

function requestsPortfolioTheses(text: string) {
  if (!/\btesi\b/.test(text)) return false
  const write =
    /\b(fai|fammi|farmi|fare|facci|farci|(?:scriv|redig|stend)(?:i|imi|ere|ermi)|(?:prepar|cre|gener|elabor|svilupp|formul|compil)(?:a|ami|are|armi)|costruisci(?:mi)?|voglio|vorrei)\b/
  const browse =
    /\b(apri|mostra(?:mi)?|vedere|visualizza|leggi|elenca|cerca|portami|solo|eccetto|esclus[eoia])\b/
  if (!write.test(text) || browse.test(text) || /\b(?:non|senza) /.test(text.split(write)[0])) return false
  const scope = text.replace(/\b(i|le|gli|il|l|miei|mie|mio|intero|singol[ao]) /g, '')
  return (
    /\b(tutt[ieo]|ogni|ciascun[ao]?) (titol[oi]|azion[ie]|posizion[ei]|societa|aziend[ae]|strument[oi]|investiment[oi]|portafogli[o]?|tesi)\b/.test(
      scope,
    ) ||
    /\btesi (?:di investimento )?(?:dei titoli|delle (?:azioni|posizioni)|(?:del|sul|per|in) portafogli[o]?)\b/.test(
      scope,
    )
  )
}

export function localDestination(question: string): LocalCommand {
  const text = normalize(question)
  if (requestsPortfolioTheses(text)) return 'tesiPortafoglio'
  for (const [name, re] of Object.entries(rules)) if (re.test(text)) return name as Destination
  return 'nessuna'
}
export function matchHoldings<T extends { symbol: string; name: string }>(rows: T[], question: string) {
  const text = ` ${normalize(question)} `
  return rows.filter((s) =>
    [
      s.symbol,
      s.name,
      normalize(s.name).replace(/(?: (?:ltd|plc|holdings?|ag|sa|spa|inc|corp|nv|se|s a|s p a|n v))+$/, ''),
    ].some((label) => {
      const name = normalize(label)
      // Short tickers can be Italian words ("grafico su ASML", "apri il dossier di …").
      if (
        name.length === 1 ||
        ['su', 'di', 'in', 'al', 'il', 'la', 'le', 'da', 'ai', 'un', 'per', 'con'].includes(name)
      )
        return text.trim() === name || question.split(/[^\p{L}\d]+/u).includes(name.toUpperCase())
      return name && text.includes(` ${name} `)
    }),
  )
}
export function parseDestination(answer: string): Destination {
  try {
    const data = JSON.parse(answer)
    if (Object.keys(data).length === 1 && destinations.includes(data.destination)) return data.destination
  } catch {
    /* Ignore malformed or free-text responses. */
  }
  return 'nessuna'
}
