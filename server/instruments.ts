import { factset, ProviderError } from './factset.ts'

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 160) : '')
const code = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
export const notationId = /^\d{3,20}$/
export const regionalId = /^[0-9B-DF-HJ-NP-TV-Z]{6}-R$/

export async function issuers(isin: string) {
  const url = new URL('https://api.gleif.org/api/v1/lei-records')
  url.searchParams.set('filter[isin]', isin)
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new ProviderError('Registro GLEIF non disponibile.')
  const { data } = record(await response.json())
  if (!Array.isArray(data)) throw new ProviderError('Risposta GLEIF non valida.')
  return data.flatMap((item: unknown) => {
    const row = record(item)
    const attributes = record(row.attributes)
    const entity = record(attributes.entity)
    const registration = record(attributes.registration)
    const name = text(record(entity.legalName).name)
    const lei = text(row.id)
    if (!name || !/^[A-Z0-9]{18}\d{2}$/.test(lei)) return []
    return [
      {
        lei,
        name,
        jurisdiction: text(entity.jurisdiction),
        status: text(entity.status),
        registration: text(registration.status),
        updated: text(registration.lastUpdateDate).slice(0, 10),
      },
    ]
  })
}

async function wealth(path: string, params: object) {
  const response = record(await factset('/wealth/v4/' + path, {}, params))
  if (record(record(response.meta).status).code !== 200)
    throw new ProviderError('Verifica i diritti FactSet sul listino e sul servizio richiesto.')
  return response.data
}

export async function listings(isin: string) {
  const data = await wealth('notation/cross-reference/list-by-isin', { isin, filter: { onlyActive: true } })
  if (!Array.isArray(data)) throw new ProviderError('Anagrafica FactSet non disponibile.')
  const seen = new Set<string>()
  return data.flatMap((item: unknown) => {
    const row = record(item)
    const id = text(row.id)
    const market = record(row.market)
    const unit = record(row.valueUnit)
    const currency = text(unit.isoCode)
    const fsym = record(row.fsym)
    const region = text(record(fsym.regional).permanentIdentifier)
    // A currency code alone doesn't distinguish main units from cents/pence.
    const marketId = code(market.id),
      unitId = code(unit.id)
    if (
      row.active !== true ||
      !notationId.test(id) ||
      !marketId ||
      !unitId ||
      !['EUR', 'USD'].includes(currency) ||
      unit.code !== currency
    )
      return []
    if (seen.has(id)) throw new ProviderError('Listino duplicato nella risposta FactSet.')
    seen.add(id)
    return [
      {
        id,
        market: text(market.name),
        marketId,
        currency,
        unitId,
        symbol: text(record(fsym.listing).tickerExchange) || text(row.symbol),
        region: regionalId.test(region) ? region : null,
      },
    ]
  })
}

function point(raw: unknown) {
  const { price, time } = record(raw)
  if (
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price <= 0 ||
    price > 1e12 ||
    typeof time !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(time)
  )
    return null
  const timestamp = Date.parse(time)
  if (!Number.isFinite(timestamp) || timestamp > Date.now() + 30000) return null
  return { price, timestamp }
}
const quality = (value: unknown): 'RLT' | 'DLY' | 'EOD' | 'unknown' =>
  value === 'RLT' || value === 'DLY' || value === 'EOD' ? value : 'unknown'

export async function quote(id: string) {
  const data = record(
    await wealth('prices/composite/get', {
      identifier: { type: 'idNotation', value: id },
      quality: { trade: 'BST', bidAsk: 'BST' },
    }),
  )
  const market = record(data.market)
  const marketId = code(market.id)
  const unitId = code(record(data.valueUnit).id)
  if (data.idNotation !== id || !marketId || !unitId)
    throw new ProviderError('Identità del listino o unità di prezzo non verificabile.')
  const trade = record(data.trade)
  const book = record(data.bidAsk)
  const last = point(trade.latest),
    bid = point(book.bid),
    ask = point(book.ask)
  if (!last && !bid && !ask) throw new ProviderError('Nessuna quotazione con prezzo e orario validi.')
  const open = record(market.isOpen).value
  const suspended = record(data.trading).suspended
  return {
    id,
    marketId,
    unitId,
    last,
    bid,
    ask,
    tradeQuality: quality(trade.quality),
    bookQuality: quality(book.quality),
    open: typeof open === 'boolean' ? open : null,
    suspended: typeof suspended === 'boolean' ? suspended : null,
    retrieved: Date.now(),
  }
}
