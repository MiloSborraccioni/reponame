import { analystModel } from '../src/analystModel.ts'
import { intradayQuote } from '../src/market.ts'
import type { Check, Provider } from '../src/subscriptions.ts'
import { EulerError, eulerTrade } from './eulerpool.ts'
import { minuteBatch, regularTime } from './minutes.ts'

type Operation = Pick<Check, 'operation' | 'observedAt'>
const code = 'PRY.MI'
const denied = [401, 402, 403, 429]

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
  if (!response.ok) return { operation: denied.includes(response.status) ? 'denied' : 'unavailable' }
  const data = await response.json()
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
  return { operation: valid ? 'passed' : 'invalid' }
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
      if (denied.includes(e.providerStatus ?? e.status)) return { operation: 'denied' }
      if (e.status === 422) return { operation: 'stale' }
    }
    return { operation: e instanceof SyntaxError ? 'invalid' : 'unavailable' }
  }
}
