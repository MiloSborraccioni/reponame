// Shared by the consent screen and the server. The browser cannot override the model.
export const analystModel = {
  id: 'gpt-6.3-astra',
  name: 'GPT-6.3 Astra',
  effort: 'high',
  timeoutMs: 85_000,
} as const

export const desks = ['committee', 'growth', 'valuation', 'risk', 'macro', 'challenge'] as const
export type Desk = (typeof desks)[number]
export const deskNames: Record<Desk, string> = {
  committee: 'Comitato',
  growth: 'Growth',
  valuation: 'Valutazione',
  risk: 'Rischio',
  macro: 'Macro e cambi',
  challenge: 'Avvocato del diavolo',
}

export function isDesk(value: unknown): value is Desk {
  return typeof value === 'string' && desks.some((id) => id === value)
}
