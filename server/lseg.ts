import { queries, type Grid } from '../src/lsegData.ts'
import { validIsin } from '../src/isin.ts'

const origin = 'https://api.refinitiv.com'
export class LsegError extends Error {}
export const lsegConfigured = () =>
  !!(process.env.LSEG_CLIENT_ID?.trim() && process.env.LSEG_CLIENT_SECRET?.trim())

type Token = { bearer: string; until: number }
let active: Token | undefined
let pending: Promise<Token> | undefined

async function authenticate(): Promise<Token> {
  const response = await fetch(origin + '/auth/oauth2/v2/token', {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      scope: 'trapi',
      client_id: process.env.LSEG_CLIENT_ID!.trim(),
      client_secret: process.env.LSEG_CLIENT_SECRET!.trim(),
    }),
  })
  if (!response.ok)
    throw new LsegError(
      'Accesso LSEG non riuscito. Verifica il Service ID OAuth v2 e la disponibilità del servizio.',
    )
  const { access_token, expires_in } = await response.json()
  if (typeof access_token !== 'string' || !access_token || !Number.isFinite(expires_in) || expires_in <= 0)
    throw new LsegError('Autenticazione LSEG non valida.')
  return { bearer: access_token, until: Date.now() + (expires_in - 60) * 1000 }
}

function cell(value: unknown, kind: string) {
  if (kind === 'text') return typeof value === 'string' && value.trim() ? value.trim().slice(0, 160) : null
  if (kind === 'currency') return typeof value === 'string' && /^[A-Za-z]{3}$/.test(value) ? value : null
  if (kind === 'date') {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(T|$)/.test(value)) return null
    const day = value.slice(0, 10)
    return Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day) ? day : null
  }
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) value = Number(value)
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (kind === 'count' && (!Number.isSafeInteger(value) || value < 0)) return null
  if (kind === 'percent' && (value < 0 || value > 100)) return null
  return value
}

// RDP can return the parent field name for attributes (.currency, .date, ...).
// Only accept that form when the column title also identifies the attribute.
function headerMatches(header: { name?: string; title?: string }, field: string) {
  const name = header?.name?.toUpperCase()
  const title = header?.title?.toUpperCase().replace(/[^A-Z]/g, '')
  const key = field.toUpperCase()
  const suffix = key.slice(key.lastIndexOf('.') + 1)
  const attributes: Record<string, string[]> = {
    PERIODENDDATE: ['PERIODENDDATE', 'FINANCIALPERIODENDDATE'],
    CURRENCY: ['CURRENCY'],
    DATE: ['DATE'],
    CALCDATE: ['CALCDATE', 'CALCULATIONDATE', 'DATE'],
    SEGMENTNAME: ['SEGMENTNAME'],
    FPERIOD: ['FINANCIALPERIOD', 'FISCALPERIOD', 'FPERIOD'],
  }
  if (name === key)
    return (
      !Object.values(attributes)
        .flat()
        .includes(title ?? '') || !!attributes[suffix]
    )
  return name === key.slice(0, key.lastIndexOf('.')) && !!title && attributes[suffix]?.includes(title)
}

export function parseGrid(raw: unknown, isin: string, dataset: string): Grid {
  const { columns } = queries[dataset]
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('headers' in raw) ||
    !Array.isArray(raw.headers) ||
    !('data' in raw) ||
    !Array.isArray(raw.data) ||
    ('error' in raw && raw.error)
  )
    throw new LsegError('Risposta LSEG non valida. Controlla i diritti sui dati richiesti.')
  const headers = raw.headers
  if (
    headers.length !== columns.length + 2 ||
    headers[0]?.name?.toLowerCase() !== 'instrument' ||
    !headerMatches(headers[1], 'TR.ISIN') ||
    !columns.every(([field], i) => headerMatches(headers[i + 2], field))
  )
    throw new LsegError('Le colonne LSEG non corrispondono a quelle richieste. Verifica copertura e schema.')
  const rows: Grid['rows'] = []
  let verified = false
  let partial = !!('messages' in raw && (raw.messages as { descriptions?: unknown[] })?.descriptions?.length)
  const currency = columns.findIndex(([, , kind]) => kind === 'currency')
  const count = columns.findIndex(([, , kind]) => kind === 'count')
  const today = new Date().toISOString().slice(0, 10)
  for (const row of raw.data) {
    if (
      !Array.isArray(row) ||
      row.length !== headers.length ||
      row[0] !== isin ||
      (row[1] != null && row[1] !== '' && row[1] !== isin)
    )
      throw new LsegError('ISIN o riga non coerente con la richiesta.')
    if (row[1] === isin) verified = true
    const values = columns.map(([, , kind], i) => cell(row[i + 2], kind))
    if (values.every((v) => v === null)) continue
    // A price without a venue/date, or a holding without its owner, is not usable.
    if (
      values[0] === null ||
      (dataset === 'close' && (values[1] === null || typeof values[3] !== 'number' || values[3] <= 0)) ||
      columns.some(
        ([, , kind], i) => kind === 'date' && !(count >= 0 && i === 0) && String(values[i] ?? '') > today,
      )
    ) {
      partial = true
      continue
    }
    if ((currency >= 0 && values[currency] === null) || (count >= 0 && values[count] === 0)) {
      columns.forEach(([, , kind], i) => {
        if (kind === 'money' || kind === 'number') values[i] = null
      })
    }
    if (values.includes(null)) partial = true
    if (rows.length < 100) rows.push(values)
    else partial = true
  }
  if (rows.length && !verified) throw new LsegError('ISIN non confermato da LSEG.')
  return { isin, dataset, rows, partial, retrieved: Date.now() }
}

export async function lseg(isin: string, dataset: string) {
  if (!lsegConfigured() || !validIsin(isin) || !Object.hasOwn(queries, dataset))
    throw new LsegError('Configurazione o identificativo non valido.')
  if (!active || active.until <= Date.now()) {
    pending ??= authenticate().finally(() => {
      pending = undefined
    })
    active = await pending
  }
  const token = active
  const { columns, parameters } = queries[dataset]
  const response = await fetch(origin + '/data/datagrid/beta1/', {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: `Bearer ${token.bearer}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      universe: [isin],
      fields: ['TR.ISIN', ...columns.map(([field]) => field.toUpperCase())],
      parameters,
    }),
  })
  if (response.status === 401 && active === token) active = undefined
  if (response.status === 401 || response.status === 403)
    throw new LsegError('Accesso negato. Verifica DataGrid e i diritti LSEG sul singolo modulo.')
  if (response.status === 429) throw new LsegError('Limite LSEG raggiunto. Riprova più tardi.')
  if (!response.ok) throw new LsegError('Interrogazione LSEG non riuscita. Controlla copertura e parametri.')
  return parseGrid(await response.json(), isin, dataset)
}
