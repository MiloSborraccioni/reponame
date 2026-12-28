import { authorize, error, json, payload } from '../server/access.ts'
import { eodToken, eulerToken, openAIKey } from '../server/credentials.ts'
import { parseUsage } from '../server/eod.ts'
import { EulerError, eulerLatest, eulerProbe } from '../server/eulerpool.ts'
import { analystModel } from '../src/analystModel.ts'
import type { Check, Provider, Report } from '../src/subscriptions.ts'
import { denial, exercise, failureStatus } from '../server/operationalChecks.ts'

export const maxDuration = 35

function result(state: Check['state']): Check {
  return { state, at: Date.now() }
}

function failed(status: number): Check {
  return result(
    denial(status) ?? (status === 404 ? 'unsupported' : status >= 500 ? 'unavailable' : 'invalid'),
  )
}

function counter(value: string | null) {
  return value && /^\d+$/.test(value) && Number.isSafeInteger(+value) ? +value : undefined
}

// Never return raw errors, profile fields, URLs or provider identifiers.
// A successful transport alone (including a sign-in page) proves nothing.
async function probe(name: Provider, token: string): Promise<Check> {
  try {
    const metrics = name === 'Eulerpool' ? eulerProbe() : undefined
    const url =
      metrics?.url ??
      (name === 'EODHD'
        ? 'https://eodhd.com/api/user?fmt=json'
        : `https://api.openai.com/v1/models/${analystModel.id}`)
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(9000),
      redirect: 'error',
      cache: 'no-store',
    })
    const data = await response.json().catch((e) => {
      if (e instanceof SyntaxError) return null
      throw e
    })
    const status = failureStatus(response.status, data)
    if (!response.ok || status >= 400) return failed(status)
    if (!data || data.error || data.success === false || /^(error|failed|failure|denied)$/i.test(data.status))
      return result('invalid')
    if (name === 'OpenAI')
      return result(data.object === 'model' && data.id === analystModel.id ? 'verified' : 'invalid')
    if (metrics) {
      if (!metrics.valid(data)) return result('invalid')
      const remaining = counter(response.headers.get('X-RateLimit-Remaining'))
      const limit = counter(response.headers.get('X-RateLimit-Limit'))
      const daily = counter(response.headers.get('X-RateLimit-Remaining-Day'))
      return { ...result(remaining === 0 || daily === 0 ? 'exhausted' : 'verified'), remaining, limit, daily }
    }
    const { used, limit, date } = parseUsage(data)
    // EODHD lazily resets its counters on the first metered request of the day.
    const remaining = date === new Date().toISOString().slice(0, 10) ? Math.max(0, limit - used) : undefined
    return {
      ...result(remaining === 0 ? 'exhausted' : 'verified'),
      remaining,
      limit,
      used: remaining !== undefined ? used : undefined,
    }
  } catch (e) {
    return result(e instanceof TypeError || e instanceof DOMException ? 'unavailable' : 'invalid')
  }
}

// Coalesce only simultaneous checks; do not reuse a previous success after
// rotation or after a provider has stopped accepting requests.
const running = new Map<string, { token: string; pending: Promise<Check> }>()
function check(
  name: Provider,
  token: string | undefined,
  operational: boolean,
  enabled = true,
): Promise<Check> | Check {
  if (!token) return result('missing')
  if (!enabled) return result('skipped')
  const key = `${name}:${operational}`
  const entry = running.get(key)
  if (entry?.token === token) return entry.pending
  const pending = probe(name, token)
    .then(async (base): Promise<Check> => {
      if (!operational || base.state !== 'verified') return base
      const operation = await exercise(name, token)
      return { ...base, ...operation, at: Date.now() }
    })
    .finally(() => {
      if (running.get(key)?.pending === pending) running.delete(key)
    })
  running.set(key, { token, pending })
  return pending
}

export async function POST(req: Request) {
  const denied = await authorize(req, 'subscriptions', 6)
  if (denied) return denied
  const input = await payload(req, 64)
  if (req.signal.aborted) return error('Verifica interrotta.', 408)
  if (typeof input?.latest === 'string' && Object.keys(input).length === 1) {
    try {
      return json(await eulerLatest(input.latest))
    } catch (e) {
      return e instanceof EulerError ? error(e.message, e.status) : error('Quotazione non disponibile.', 502)
    }
  }
  const operational = input?.operational === true
  if ((!operational && typeof input?.eulerpool !== 'boolean') || Object.keys(input).length !== 1)
    return error('Scegli la verifica di accesso o la prova operativa.', 400)
  const [EODHD, Eulerpool, OpenAI] = await Promise.all([
    check('EODHD', eodToken(), operational),
    check('Eulerpool', eulerToken(), operational, operational || input.eulerpool),
    check('OpenAI', openAIKey(), operational),
  ])
  return json({ EODHD, Eulerpool, OpenAI } satisfies Report)
}
