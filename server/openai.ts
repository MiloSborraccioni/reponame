export function openAIKey() {
  return process.env.OPENAI_API_KEY?.trim() || process.env.OPENAI_KEY?.trim()
}
