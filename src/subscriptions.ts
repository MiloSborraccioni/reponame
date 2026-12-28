import { analystModel } from './analystModel.ts'
import { intradayLimit } from './market.ts'

export const providers = ['EODHD', 'Eulerpool', 'OpenAI'] as const
export type Provider = (typeof providers)[number]
export const checks = {
  EODHD: 'Conto e quota giornaliera',
  Eulerpool: 'Fondamentali · metriche PRY.MI · EUR',
  OpenAI: `Accesso al modello ${analystModel.name}`,
}
export const outcomes = {
  verified: 'Verifica riuscita',
  missing: 'Chiave assente o demo non ammessa',
  unauthorized: 'Credenziale rifiutata dal fornitore',
  forbidden: 'Funzione non autorizzata · verifica piano e permessi',
  limit: 'Troppe richieste · attendi prima di riprovare',
  quota: 'Quota o credito insufficiente · controlla la fatturazione',
  exhausted: 'Accesso verificato · quota inclusa esaurita, controlla gli extra',
  unavailable: 'Servizio non raggiungibile',
  unsupported: 'Risorsa non disponibile per questo account',
  invalid: 'Risposta non verificabile',
  skipped: 'Non verificata · richiede una chiamata della quota',
}
export const operations = {
  EODHD: 'Barra al minuto · PRY.MI',
  Eulerpool: 'Prezzo intraday · last-trade · PRY.MI',
  OpenAI: `Generazione · ${analystModel.name}`,
}
export const results = {
  unauthorized: outcomes.unauthorized,
  forbidden: outcomes.forbidden,
  limit: outcomes.limit,
  quota: outcomes.quota,
  passed: 'Prova riuscita',
  outside: 'Fuori orario ordinario di Milano · prova sospesa',
  denied: 'Accesso operativo negato o quota raggiunta',
  stale: 'Nessun prezzo valido entro 15 minuti',
  unavailable: 'Servizio operativo non disponibile',
  invalid: 'Risposta operativa non verificabile',
}
export type Check = {
  state: keyof typeof outcomes
  at: number
  remaining?: number
  limit?: number
  daily?: number
  used?: number
  inputTokens?: number
  outputTokens?: number
  operation?: keyof typeof results
  observedAt?: number
}
export type Report = Record<Provider, Check>
const preference = 'meridian.autoPremiumCheck.v1'
export function automaticPremiumCheck(storage: Pick<Storage, 'getItem'>) {
  // Legacy consent for one Eulerpool check does not cover paid generation.
  return storage.getItem(preference) === 'yes'
}
export function savePremiumCheck(storage: Pick<Storage, 'setItem'>, enabled: boolean) {
  storage.setItem(preference, enabled ? 'yes' : 'no')
}

export function expiresAt(report: Report) {
  return Math.min(...providers.map((name) => report[name].observedAt ?? report[name].at)) + intradayLimit
}

export function validReport(data: unknown, operational = false): data is Report {
  return providers.every((name) => {
    const item = (data as Report | null)?.[name]
    return (
      item &&
      typeof item.state === 'string' &&
      Object.hasOwn(outcomes, item.state) &&
      Number.isSafeInteger(item.at) &&
      item.at > 0 &&
      item.at <= 8640000000000000 &&
      (!operational || (item.state !== 'skipped' && (item.state !== 'verified' || !!item.operation))) &&
      (item.operation === undefined ||
        (item.state === 'verified' &&
          typeof item.operation === 'string' &&
          Object.hasOwn(results, item.operation))) &&
      (item.operation === 'passed' && name !== 'OpenAI'
        ? Number.isSafeInteger(item.observedAt) &&
          item.observedAt! > 0 &&
          item.observedAt! <= item.at + 3000 &&
          item.at - item.observedAt! <= intradayLimit
        : item.observedAt === undefined) &&
      (item.daily === undefined || name === 'Eulerpool') &&
      (item.used === undefined || name === 'EODHD') &&
      ((item.inputTokens === undefined && item.outputTokens === undefined) ||
        (name === 'OpenAI' &&
          !!item.operation &&
          item.inputTokens !== undefined &&
          item.outputTokens !== undefined)) &&
      [item.remaining, item.limit, item.daily, item.used, item.inputTokens, item.outputTokens].every(
        (n) => n === undefined || (Number.isSafeInteger(n) && n >= 0),
      )
    )
  })
}
