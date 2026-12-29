import { authorize, error, json, payload } from '../server/access.ts'
import { marketQuery, ProviderError, eodSession, sessionQuote, sessionFx, closingFx } from '../server/eod.ts'
import {
  eulerConfigured,
  EulerError,
  eulerQuery,
  eulerClose,
  eulerTrade,
  eulerSession,
} from '../server/eulerpool.ts'
import { validCode } from '../src/market.ts'
import { regularTime } from '../src/marketHours.ts'
import { catalogIsins, eulerDirectory } from '../server/directory.ts'
import { getIdentity } from '../cursor/identity.ts'
import { configured } from '../server/factset.ts'
import { lsegConfigured } from '../server/lseg.ts'
import { sixConfigured } from '../server/six.ts'
import { capitalIqConfigured } from '../server/capitalIq.ts'
import { calendarConfigured } from '../server/calendar.ts'
import { eodToken, openAIKey } from '../server/credentials.ts'
import { officialSource, onEuronext, type OfficialPrice } from '../src/official.ts'
import { milanPrices } from '../server/milan.ts'
import { venueBoard } from '../server/venueBoard.ts'
import { europeResearch } from '../server/europeResearch.ts'
import { germanPrices } from '../server/germany.ts'
import { europeBoard, europeSymbols, cachedPair } from '../server/europe.ts'
import { isExchange, marketMic } from '../src/europe.ts'

async function officialSession(codes: unknown) {
  if (
    !Array.isArray(codes) ||
    !codes.length ||
    codes.length > 15 ||
    new Set(codes).size !== codes.length ||
    !codes.every(officialSource)
  )
    return error('Listini non validi.', 400)

  const listings: string[] = codes
  const now = Date.now()
  const prices: OfficialPrice[] = []
  const issues: string[] = []
  // One request per group of local codes. Neither exchange receives the watchlist.
  async function load(source: OfficialPrice['source'], read: typeof milanPrices) {
    const group = listings.filter((code) => officialSource(code) === source)
    if (!group.length) return
    try {
      prices.push(...(await read(group, now)))
    } catch {
      issues.push(`${source} · archivio differito non disponibile`)
    }
  }
  await Promise.all([load('Euronext', milanPrices), load('Deutsche Börse', germanPrices)])
  return json({ prices, issues })
}

// Keep the two subscriptions independent. One missing listing cannot reject a
// whole group, and an account-wide refusal stops subsequent groups on that feed.
async function sessionGroup(codes: unknown, euler: boolean, trade: boolean) {
  if (
    !Array.isArray(codes) ||
    !codes.length ||
    codes.length > 5 ||
    !codes.every(validCode) ||
    new Set(codes).size !== codes.length
  )
    return error('Gruppo seduta non valido.', 400)
  if (euler ? !eulerConfigured() : !eodToken()) return error('Fonte non configurata.', 503)
  const results = await Promise.all(
    codes.map(async (code) => {
      const isin = eulerDirectory(code.split('.')[1]).get(code)?.isin
      try {
        if (trade) {
          if (!regularTime(code, Date.now())) return { code, issue: 'Mercato chiuso' }
          const tick = await (euler ? eulerTrade(code) : sessionQuote(code))
          return { code, isin, tick }
        }
        const pair = !euler && cachedPair(code, isin, Date.now())
        if (pair) return { code, isin, bars: pair }
        return { code, isin, bars: await (euler ? eulerSession(code) : eodSession(code)) }
      } catch (e) {
        if (e instanceof EulerError || e instanceof ProviderError)
          return {
            code,
            isin,
            issue: e.message,
            status: e instanceof EulerError ? (e.providerStatus ?? e.status) : e.status,
          }
        return { code, isin, issue: `${euler ? 'Eulerpool' : 'EODHD'} · risposta non disponibile` }
      }
    }),
  )
  return json(results)
}

export async function GET(req: Request) {
  const viewer = await getIdentity(req)
  const active = viewer.verified && viewer.kind === 'person' && viewer.stage === 'production'
  const privateMarket = active && (viewer.simulated || viewer.appVisibility === 'private')
  return json({
    ...(viewer.verified && (viewer.simulated || viewer.stage === 'preview') ? { preview: true } : {}),
    ...(viewer.verified &&
    !viewer.simulated &&
    viewer.kind === 'person' &&
    viewer.stage === 'production' &&
    viewer.appVisibility === 'private'
      ? { privateOpening: true }
      : {}),
    market: privateMarket && !!eodToken(),
    eulerpool: privateMarket && eulerConfigured(),
    six: privateMarket && sixConfigured(),
    capitalIq: privateMarket && capitalIqConfigured(),
    ai: active && !!openAIKey(),
    institutional: active && configured(),
    lseg: active && lsegConfigured(),
    calendar: active && calendarConfigured(),
  })
}
export async function POST(req: Request) {
  const denied = await authorize(req, 'market', 20)
  if (denied) return denied
  const input = await payload(req, 2048)
  if (input?.action === 'europeResearch') return europeResearch(input)
  if (input?.action === 'tradeBoard') {
    const venue = input.exchange
    if (
      typeof venue !== 'string' ||
      (!onEuronext(venue) && venue !== 'XETRA' && venue !== 'F') ||
      Object.keys(input).length !== 2
    )
      return error('Sede non valida per i file di borsa.', 400)
    try {
      return json({ ...(await venueBoard(venue, Date.now())), catalog: catalogIsins(marketMic[venue]) })
    } catch {
      return error('File di borsa non disponibili. Riprova più tardi.', 502)
    }
  }
  if (input?.action === 'europeBoard' || input?.action === 'europeCatalog') {
    if (!isExchange(input.exchange) || Object.keys(input).length !== 2)
      return error('Mercato non valido.', 400)
    if (input.exchange === 'MI')
      return error('Milano non è nel catalogo EODHD. Usa gli scambi Euronext.', 422)
    if (!eodToken()) return error('EODHD non configurato.', 503)
    try {
      if (input.action === 'europeCatalog') {
        const symbols = await europeSymbols(input.exchange)
        return json({ exchange: input.exchange, rows: [...symbols.values()] })
      }
      return json(await europeBoard(input.exchange, Date.now()))
    } catch (e) {
      if (e instanceof ProviderError && e.status !== 404) return error(e.message, e.status)
      return error(
        'Listino non disponibile con EODHD. Verifica la copertura della sede e i permessi Bulk.',
        502,
      )
    }
  }
  if (input?.action === 'officialSession') {
    if (Object.keys(input).length !== 2) return error('Parametri listini non validi.', 400)
    return officialSession(input.codes)
  }
  if (input?.action === 'sessionGroup' || input?.action === 'eulerSessionGroup') {
    if (Object.keys(input).length !== 3 || typeof input.trade !== 'boolean')
      return error('Parametri seduta non validi.', 400)
    return sessionGroup(input.codes, input.action === 'eulerSessionGroup', input.trade)
  }
  if (input?.action === 'sessionFx' || input?.action === 'closingFx') {
    if (Object.keys(input).length !== 1) return error('Cambio non valido.', 400)
    const closing = input.action === 'closingFx'
    if (closing && !eodToken()) return error('EODHD non configurato.', 503)
    try {
      return json(await (closing ? closingFx() : sessionFx()))
    } catch (e) {
      if (e instanceof ProviderError && [401, 402, 403, 429].includes(e.status))
        return error(e.message, e.status)
      if (closing) return error('Cambio EUR/USD EODHD di chiusura non disponibile.', 502)
      return error('Cambio EUR/USD EODHD entro 15 min non disponibile.', 502)
    }
  }
  if (
    input?.action === 'probeEuler' ||
    input?.action === 'eulerTrade' ||
    input?.action === 'eulerScreen' ||
    input?.action === 'eulerHistory' ||
    input?.action === 'eulerReport' ||
    input?.action === 'eulerCatalog'
  ) {
    try {
      if (input.action === 'probeEuler' || input.action === 'eulerTrade') {
        if (!validCode(input.code) || Object.keys(input).length !== 2)
          return error('Codice o listino non valido.', 400)
        if (input.action === 'eulerTrade') return json(await eulerTrade(input.code))
        const { price, date, isin } = await eulerClose(input.code)
        return json({
          code: input.code,
          source: 'Eulerpool',
          price,
          closeDate: date,
          isin,
          timestamp: 0,
          previous: null,
        })
      }
      return json(await eulerQuery(input))
    } catch (e) {
      if (e instanceof EulerError) return error(e.message, e.status)
      return error('Eulerpool non disponibile.', 502)
    }
  }
  if (!eodToken() && input?.action !== 'milan')
    return error('Configura EODHD per interrogare il mercato.', 503)
  try {
    const pending = marketQuery(input)
    if (!pending) return error('Listino o richiesta non validi.', 400)
    return json(await pending)
  } catch (e) {
    if (e instanceof ProviderError) {
      // Preserve hard stops and temporary failures for the client's alternate-source policy.
      if ([401, 402, 403, 429, 503, 504].includes(e.status)) return error(e.message, e.status)
      if (input?.action === 'report' && [404, 422].includes(e.status)) return error(e.message, 422)
      return error(e.message, 502)
    }
    return error('Dati EODHD non disponibili. Verifica ticker, copertura e limiti del piano.', 502)
  }
}
