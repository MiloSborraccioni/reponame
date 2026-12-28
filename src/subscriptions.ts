import { analystModel } from './analystModel.ts'

export const providers = ['EODHD', 'Eulerpool', 'OpenAI'] as const
export type Provider = (typeof providers)[number]
export const checks = {
  EODHD: 'Conto e quota giornaliera',
  Eulerpool: 'Metriche Prysmian · PRY.MI · EUR',
  OpenAI: `Accesso al modello ${analystModel.name}`,
}
export const outcomes = {
  verified: 'Verifica riuscita',
  missing: 'Chiave assente o demo non ammessa',
  unauthorized: 'Credenziale rifiutata dal fornitore',
  forbidden: 'Accesso negato a questa funzione',
  limit: 'Limite di richieste raggiunto',
  quota: 'Quota o credito insufficiente',
  exhausted: 'Accesso verificato · quota inclusa esaurita, controlla gli extra',
  unavailable: 'Servizio non raggiungibile',
  unsupported: 'Risorsa non disponibile per questo account',
  invalid: 'Risposta non verificabile',
  skipped: 'Non verificata · richiede una chiamata della quota',
}
export type Check = {
  state: keyof typeof outcomes
  at: number
  remaining?: number
  limit?: number
}
export type Report = Record<Provider, Check>
const preference = 'meridian.autoEulerCheck.v1'
export function automaticEulerCheck(storage: Pick<Storage, 'getItem'>) {
  return storage.getItem(preference) === 'yes'
}
export function saveEulerCheck(storage: Pick<Storage, 'setItem'>, enabled: boolean) {
  storage.setItem(preference, enabled ? 'yes' : 'no')
}

export function validReport(data: unknown): data is Report {
  return providers.every((name) => {
    const item = (data as Report | null)?.[name]
    return (
      item &&
      typeof item.state === 'string' &&
      Object.hasOwn(outcomes, item.state) &&
      Number.isSafeInteger(item.at) &&
      item.at > 0 &&
      item.at <= 8640000000000000 &&
      [item.remaining, item.limit].every((n) => n === undefined || (Number.isSafeInteger(n) && n >= 0))
    )
  })
}
