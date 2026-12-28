// Use the same credential for diagnostics and ordinary requests. Never
// silently fall back to a provider's shared demonstration account.
function key(value?: string) {
  const token = value?.trim()
  return token && !/^demo$/i.test(token) ? token : undefined
}

export const eodToken = () => key(process.env.EODHD_API_TOKEN)
export const eulerToken = () => key(process.env.EULERPOOL_API_TOKEN) || key(process.env.EULERPOOL_API_KEY)
export const openAIKey = () => key(process.env.OPENAI_API_KEY) || key(process.env.OPENAI_KEY)
