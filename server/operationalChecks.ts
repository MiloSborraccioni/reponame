import { analystModel } from '../src/analystModel.ts'
import { intradayQuote } from '../src/market.ts'
import type { Check, Provider } from '../src/subscriptions.ts'
import { blockingStatus, EulerError, eulerTrade } from './eulerpool.ts'
import { minuteBatch, regularTime } from './minutes.ts'

type Operation = Pick<Check, 'operation' | 'observedAt' | 'inputTokens' | 'outputTokens'>
const code = 'PRY.MI'
export function denial(status: number) {
  switch (status) {
    case 401:
      return 'unauthorized'
    case 402:
      return 'quota'
    case 403:
      return 'forbidden'
    case 429:
      return 'limit'
  }
}

// An HTTP 429 from Responses can also mean exhausted billing credit.
// Inspect only the error envelope; never expose it to the browser.
export function failureStatus(status: number, data: Record<string, unknown> | null) {
  if (status === 401 || status === 402 || status >= 500) return status
  const detail = JSON.stringify([data?.error, data?.code, data?.status, data?.statusCode, data?.message])
  const blocked = blockingStatus(detail)
  if (blocked) return blocked
  for (const field of [data?.status, data?.code, data?.statusCode]) {
    if (/^[45]\d\d$/.test(String(field))) return Number(field)
  }
  return status
}

// No portfolio data, user-supplied text or model selection. Model visibility
// alone does not demonstrate that Responses accepts a billable request.
async function generation(token: string): Promise<Operation> {
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model: analystModel.id,
      store: false,
      max_output_tokens: 256,
      input: 'Reply only with OK.',
    }),
  })
  const data = await response.json().catch(() => null)
  const status = failureStatus(response.status, data)
  if (!response.ok || status >= 400) return { operation: denial(status) ?? 'unavailable' }
  const messages = Array.isArray(data?.output)
    ? data.output.filter((item: { type?: string }) => item?.type === 'message')
    : []
  const content = messages[0]?.content
  const valid =
    data?.status === 'completed' &&
    !data.error &&
    typeof data.model === 'string' &&
    (data.model === analystModel.id || data.model.replace(/-\d{4}-\d{2}-\d{2}$/, '') === analystModel.id) &&
    messages.length === 1 &&
    messages[0].role === 'assistant' &&
    Array.isArray(content) &&
    content.length === 1 &&
    content[0]?.type === 'output_text' &&
    content[0].text?.trim() === 'OK'
  const inputTokens = data?.usage?.input_tokens
  const outputTokens = data?.usage?.output_tokens
  const measured = [inputTokens, outputTokens].every((n) => Number.isSafeInteger(n) && n >= 0)
  return { operation: valid ? 'passed' : 'invalid', ...(measured ? { inputTokens, outputTokens } : {}) }
}

export async function exercise(name: Provider, token: string): Promise<Operation> {
  try {
    if (name === 'OpenAI') return await generation(token)
    if (!regularTime(code, Date.now())) return { operation: 'outside' }
    let quote
    if (name === 'EODHD') {
      const batch = await minuteBatch([code], token, AbortSignal.timeout(14000))
      if (batch.blocked.length) return { operation: 'denied' }
      if (batch.issue) return { operation: 'unavailable' }
      quote = batch.quotes[0]
    } else {
      quote = await eulerTrade(code)
    }
    if (!quote || quote.code !== code || !intradayQuote(quote, Date.now())) return { operation: 'stale' }
    return { operation: 'passed', observedAt: quote.timestamp }
  } catch (e) {
    if (e instanceof EulerError) {
      const operation = denial(e.providerStatus ?? e.status)
      if (operation) return { operation }
      if (e.status === 422) return { operation: 'stale' }
    }
    return { operation: e instanceof SyntaxError ? 'invalid' : 'unavailable' }
  }
}
