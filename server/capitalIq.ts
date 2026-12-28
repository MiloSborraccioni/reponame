import type { CapitalIqData } from '../src/capitalIqData.ts'
import { validIsin } from '../src/isin.ts'

// S&P Capital IQ API Developer's Guide v3.1.2, §§2.3, 7 and 13; API Properties Matrix.
const base = 'https://api-ciq.marketintelligence.spglobal.com/gdsapi/rest'
const periods = ['IQ_FY', 'IQ_FY-1', 'IQ_FY-2', 'IQ_FY-3', 'IQ_FY-4']
const metrics = { IQ_TOTAL_REV: 'revenue', IQ_EBITDA: 'ebitda', IQ_NI: 'netIncome' } as const
const properties = {
  currencyId: 'EUR',
  currencyConversionModeId: 'Historical',
  filingMode: 'P',
  restatementTypeId: 'LFR',
} as const

export class CapitalIqError extends Error {}
export const capitalIqConfigured = () =>
  !!(process.env.CAPITAL_IQ_USERNAME?.trim() && process.env.CAPITAL_IQ_PASSWORD?.trim())

type Token = { bearer: string; until: number }
let active: Token | undefined
let pending: Promise<Token> | undefined

async function post(path: string, body: URLSearchParams | string, token?: Token): Promise<unknown> {
  const response = await fetch(base + path, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(token ? 12000 : 6000),
    headers: {
      Accept: 'application/json',
      'Content-Type': token ? 'application/json' : 'application/x-www-form-urlencoded',
      ...(token && { Authorization: `Bearer ${token.bearer}` }),
    },
    body,
  })
  if (response.status === 401 && active === token) active = undefined
  if (response.status === 429) throw new CapitalIqError('Limite Capital IQ raggiunto. Riprova più tardi.')
  if ([401, 403, 423].includes(response.status))
    throw new CapitalIqError('Accesso Capital IQ negato. Verifica credenziali API e diritti sui bilanci.')
  if (!response.ok) throw new CapitalIqError('Richiesta Capital IQ non riuscita.')
  return response.json()
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

async function authenticate(): Promise<Token> {
  const data = await post(
    '/authenticate/api/v1/token',
    new URLSearchParams({
      username: process.env.CAPITAL_IQ_USERNAME!.trim(),
      password: process.env.CAPITAL_IQ_PASSWORD!,
    }),
  )
  const invalid = new CapitalIqError('Autenticazione Capital IQ non valida.')
  if (!record(data)) throw invalid
  const { access_token, token_type, expires_in_seconds } = data
  const seconds =
    typeof expires_in_seconds === 'string' && /^\d+$/.test(expires_in_seconds)
      ? Number(expires_in_seconds)
      : expires_in_seconds
  if (
    typeof token_type !== 'string' ||
    token_type.toLowerCase() !== 'bearer' ||
    typeof access_token !== 'string' ||
    !/^[A-Za-z0-9._~+/-]+=*$/.test(access_token) ||
    typeof seconds !== 'number' ||
    !Number.isSafeInteger(seconds) ||
    seconds <= 0
  )
    throw invalid
  return { bearer: access_token, until: Date.now() + (Math.min(seconds, 3600) - 60) * 1000 }
}

function amount(value: unknown) {
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) value = Number(value)
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function parse(raw: unknown, isin: string): CapitalIqData {
  const invalid = new CapitalIqError('Risposta Capital IQ non coerente con la richiesta.')
  if (
    !record(raw) ||
    !Array.isArray(raw.GDSSDKResponse) ||
    raw.GDSSDKResponse.length > periods.length * Object.keys(metrics).length ||
    raw.ErrMsg
  )
    throw invalid
  const rows: CapitalIqData['rows'] = periods.map((period) => ({
    period: period.slice(3),
    revenue: null,
    ebitda: null,
    netIncome: null,
  }))
  const seen = new Set<string>()
  let failure = false
  for (const item of raw.GDSSDKResponse) {
    if (!record(item)) throw invalid
    if (item.ErrMsg != null && item.ErrMsg !== '') {
      if (typeof item.ErrMsg !== 'string' || !/^data unavailable$/i.test(item.ErrMsg)) failure = true
      continue
    }
    const { Identifier, Function: fn, Mnemonic, Properties, Headers, Rows } = item
    if (
      Identifier !== isin ||
      fn !== 'GDSP' ||
      typeof Mnemonic !== 'string' ||
      !Object.hasOwn(metrics, Mnemonic) ||
      !record(Properties)
    )
      throw invalid
    // The same mnemonic occurs five times. Only the echoed properties identify its period.
    const props = new Map<string, unknown>()
    for (const [key, value] of Object.entries(Properties)) {
      const name = key.toLowerCase()
      if (props.has(name)) throw invalid
      props.set(name, value)
    }
    const period = props.get('periodtype')
    const row = typeof period === 'string' && rows[periods.indexOf(period)]
    if (!row || props.get('currencyid') !== properties.currencyId) throw invalid
    for (const [key, expected] of Object.entries(properties)) {
      const value = props.get(key.toLowerCase())
      if (
        value !== undefined &&
        (typeof value !== 'string' || value.toUpperCase() !== expected.toUpperCase())
      )
        throw invalid
    }
    const key = `${period}:${Mnemonic}`
    if (seen.has(key)) throw invalid
    seen.add(key)
    if (
      !Array.isArray(Headers) ||
      Headers.length !== 1 ||
      Headers[0] !== Mnemonic ||
      !Array.isArray(Rows) ||
      Rows.length > 1 ||
      (item.NumCols !== undefined && item.NumCols !== '1' && item.NumCols !== 1) ||
      (item.NumRows !== undefined && item.NumRows !== String(Rows.length) && item.NumRows !== Rows.length)
    )
      throw invalid
    if (!Rows.length) continue
    if (!Array.isArray(Rows[0]?.Row) || Rows[0].Row.length !== 1) throw invalid
    row[metrics[Mnemonic as keyof typeof metrics]] = amount(Rows[0].Row[0])
  }
  const available = rows.filter(
    (row) => row.revenue !== null || row.ebitda !== null || row.netIncome !== null,
  )
  if (!available.length && failure)
    throw new CapitalIqError('Dati Capital IQ non accessibili. Verifica copertura e diritti sui bilanci.')
  return {
    isin,
    retrieved: Date.now(),
    partial: failure || rows.some((row) => Object.values(row).includes(null)),
    currency: properties.currencyId,
    // GDSP specifies a currency but does not certify a scale multiplier in its response.
    unit: 'EUR · scala originale Capital IQ, moltiplicatore non indicato',
    rows: available,
  }
}

export async function capitalIq(isin: string): Promise<CapitalIqData> {
  if (!capitalIqConfigured() || typeof isin !== 'string' || !validIsin(isin))
    throw new CapitalIqError('Configurazione Capital IQ o ISIN non valido.')
  try {
    if (!active || active.until <= Date.now()) {
      pending ??= authenticate().finally(() => {
        pending = undefined
      })
      active = await pending
    }
    const inputRequests = periods.flatMap((periodType) =>
      Object.keys(metrics).map((mnemonic) => ({
        function: 'GDSP',
        identifier: isin,
        mnemonic,
        properties: { periodType, ...properties },
      })),
    )
    return parse(await post('/v3/clientservice.json', JSON.stringify({ inputRequests }), active), isin)
  } catch (error) {
    if (error instanceof CapitalIqError) throw error
    throw new CapitalIqError('Capital IQ non disponibile. Riprova più tardi.')
  }
}
