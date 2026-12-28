import https from 'node:https'
import { calendarDate } from '../src/book.ts'
import { marketDate } from '../src/market.ts'
import { monthsBefore } from '../src/priceHistory.ts'
import { lastSession, sessionDates, validPrice } from '../src/session.ts'
import { eulerDirectory } from './directory.ts'
import { milanSegment } from './milan.ts'
import {
  recentSixTrade,
  sixListing,
  suggestedMic,
  sessionCode,
  type SixListing,
  type SixPrice,
  type SixSnapshot,
  type SixHistory,
} from '../src/sixData.ts'

export class SixError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

const pem = (value?: string) => value?.trim().replaceAll('\\n', '\n')
export const sixConfigured = () => !!(pem(process.env.SIX_CLIENT_CERT) && pem(process.env.SIX_PRIVATE_KEY))
const scheme = 'ISIN_MIC_CCY'
const id = ({ isin, mic, currency }: SixListing) => `${isin}_${mic}_${currency}`
type Module = 'snapshot' | 'history' | 'references'

// https://web.apiportal.six-group.com/portal/bfi/catalog/intradaySnapshot/swagger
// https://web.apiportal.six-group.com/portal/bfi/catalog/endOfDayHistory/swagger
export function sixUrl(listing: SixListing, module: Module, now: number) {
  const endpoint = module === 'snapshot' ? 'intradaySnapshot' : 'endOfDayHistory'
  const url = new URL(`https://api.six-group.com/web/v3/listings/marketData/${endpoint}`)
  url.searchParams.set('scheme', scheme)
  url.searchParams.set('ids', id(listing))
  if (module !== 'snapshot') {
    const end = lastSession(sessionCode(listing.mic), now)
    url.searchParams.set('dateFrom', monthsBefore(end, module === 'references' ? 1 : 60))
    url.searchParams.set('dateTo', end)
    url.searchParams.set('priceAdjustment', 'UNADJUSTED')
  }
  // Omit qualityOfService to request the best level actually licensed.
  return url
}

// Native HTTPS confines the client certificate to this one origin. No redirects,
// shared agent, file on disk or upstream error body passed through to the UI.
function download(url: URL): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        agent: false,
        cert: pem(process.env.SIX_CLIENT_CERT),
        key: pem(process.env.SIX_PRIVATE_KEY),
        signal: AbortSignal.timeout(14000),
        headers: { Accept: 'application/json', 'api-version': '2026-11-01' },
      },
      (res) => {
        const status = res.statusCode
        res.on('error', reject)
        if (status !== 200 || !res.headers['content-type']?.includes('application/json')) {
          res.destroy()
          return reject(
            new SixError(
              status === 401 || status === 403
                ? 'SIX · accesso non autorizzato. Verifica certificato e licenza del modulo.'
                : status === 429
                  ? 'SIX · quota raggiunta. Riprova più tardi.'
                  : 'SIX · richiesta non accettata. Verifica sede e disponibilità del servizio.',
              status,
            ),
          )
        }
        let size = 0
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > 5_000_000) {
            res.destroy(new SixError('SIX · risposta troppo grande.'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
          } catch {
            reject(new SixError('SIX · risposta non leggibile.'))
          }
        })
      },
    )
    req.on('error', reject)
  })
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function observation(raw: unknown, bc: unknown, code: string, now: number): SixPrice | null {
  const { value, timestamp, originalMarketBc, effectiveDate } = record(raw)
  if (
    !validPrice(value) ||
    typeof timestamp !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(timestamp) ||
    !calendarDate(timestamp.slice(0, 10))
  )
    return null
  const t = Date.parse(timestamp)
  if (!Number.isFinite(t) || t > now || (effectiveDate != null && effectiveDate !== marketDate(code, t)))
    return null
  if (originalMarketBc != null && (!bc || String(originalMarketBc) !== String(bc))) return null
  return { value, timestamp: t }
}

export function parseSix(
  raw: unknown,
  listing: SixListing,
  module: Module,
  now: number,
): SixHistory | SixSnapshot {
  const { data, errors } = record(raw)
  const { listings } = record(data)
  if (!Array.isArray(listings) || listings.length !== 1)
    throw new SixError('SIX · nessun listino univoco ricevuto.')
  const row = record(listings[0])
  if (row.lookupStatus === 'NOT_AUTHORIZED')
    throw new SixError('SIX · licenza non abilitata per questo listino.')
  if (row.lookupStatus !== 'FOUND' || row.requestedScheme !== scheme || row.requestedId !== id(listing))
    throw new SixError('SIX · ISIN e sede non confermati.')
  const { listingCurrency, bc } = record(row.lookup)
  if (listingCurrency !== listing.currency) throw new SixError('SIX · valuta del listino non confermata.')
  const market = record(row.marketData)
  const code = sessionCode(listing.mic)
  const base = {
    ...listing,
    retrieved: now,
    partial: errors != null && (!Array.isArray(errors) || errors.length > 0),
  }
  if (module === 'snapshot') {
    const snap = record(market.intradaySnapshot)
    const last = observation(snap.last, bc, code, now)
    const bid = observation(snap.bestBid, bc, code, now)
    const ask = observation(snap.bestAsk, bc, code, now)
    if (!last && !bid && !ask) throw new SixError('SIX · nessun prezzo verificabile per sede e orario.')
    const q = snap.qualityOfService
    const quality =
      typeof q === 'string' &&
      ['REAL_TIME', 'DELAYED', 'END_OF_DAY', 'PREVIOUS_DAY', 'HISTORICAL'].includes(q)
        ? q
        : 'UNKNOWN'
    return {
      ...base,
      quality,
      last,
      bid,
      ask,
      partial: base.partial || !last || !bid || !ask || quality === 'UNKNOWN',
    }
  }
  const history = market.endOfDayHistory
  if (!Array.isArray(history) || history.length > 2000) throw new SixError('SIX · storico non disponibile.')
  const end = lastSession(code, now)
  const start = monthsBefore(end, module === 'references' ? 1 : 60)
  const dates = new Set<string>()
  const bars: SixHistory['bars'] = []
  for (const point of history) {
    const { sessionDate: date, close, volume } = record(point)
    if (
      !calendarDate(date) ||
      date < start ||
      date > end ||
      !validPrice(close) ||
      [0, 6].includes(new Date(date).getUTCDay())
    )
      continue
    if (dates.has(date)) throw new SixError('SIX · seduta duplicata nello storico.')
    dates.add(date)
    bars.push({
      date,
      close,
      volume: typeof volume === 'number' && Number.isFinite(volume) && volume >= 0 ? volume : null,
    })
  }
  if (!bars.length) throw new SixError('SIX · nessuna chiusura valida per il periodo richiesto.')
  bars.sort((a, b) => a.date.localeCompare(b.date))
  return {
    ...base,
    bars,
    partial: base.partial || bars.length !== history.length || bars.at(-1)?.date !== end,
  }
}

export async function six(listing: SixListing, module: Module) {
  if (!sixConfigured()) throw new SixError('SIX · certificato o chiave non configurati.')
  try {
    const raw = await download(sixUrl(listing, module, Date.now()))
    return parseSix(raw, listing, module, Date.now())
  } catch (e) {
    if (e instanceof SixError) throw e
    throw new SixError('SIX · connessione non riuscita. Verifica certificato, chiave PEM e rete.')
  }
}

// Resolve on the server: a ticker alone must never pick an issuer's home venue.
export async function sixSession(code: string, trade: boolean) {
  const item = eulerDirectory(code.split('.')[1]).get(code)
  let mic = item && suggestedMic(code, item.mic, item.market)
  if (!mic && item?.mic === 'XMIL' && code.endsWith('.MI')) {
    const segment = await milanSegment(code, item.isin, Date.now())
    if (segment === 'MTAA' || segment === 'EXGM' || segment === 'BGEM') mic = segment
  }
  const listing = item && mic && sixListing(item.isin, mic, item.currency)
  if (!listing || listing.currency !== 'EUR') return { code, issue: 'SIX · manca un segmento o ISIN univoco' }
  const { isin } = listing
  try {
    if (trade && !sessionDates(code, Date.now()).live) return { code, isin, issue: 'SIX · mercato chiuso' }
    const data = await six(listing, trade ? 'snapshot' : 'references')
    if ('bars' in data) {
      const bars = data.bars.slice(-10).map(({ date, close }) => ({ date, close, source: 'SIX', isin }))
      return { code, isin, bars }
    }
    if (!data.last || !recentSixTrade(data, Date.now()))
      return { code, isin, issue: 'SIX · nessuno scambio verificato entro 15 min' }
    return {
      code,
      isin,
      tick: {
        code,
        isin,
        price: data.last.value,
        timestamp: data.last.timestamp,
        previous: null,
        source: 'SIX',
        session: 'open',
      },
    }
  } catch (e) {
    return {
      code,
      isin,
      status: e instanceof SixError ? e.status : undefined,
      issue: e instanceof SixError ? e.message : 'SIX · servizio non disponibile',
    }
  }
}
