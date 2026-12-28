import type { Equity } from '../server/directory.ts'
import { validCode } from './market.ts'

export const fold = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

export const milanAliases = 'EURONEXT MILAN MILANO BORSA ITALIANA XMIL BIT MTAA'
const venueWords = new Set(milanAliases.split(' '))

export function searchTerm(text: string) {
  return fold(text)
    .replace(/^(.+?) (?:S P A|SPA)(?= |$)/, '$1')
    .replace(/^PRYSMIAN GROUP(?= |$)/, 'PRYSMIAN')
    .replace(/^(\w+) IM(?: EQUITY)?$/, '$1 MI')
    .replace(/^(?:BIT|XMIL|MTAA) (\w+)$/, '$1 MI')
}

export function milanFilter(text: string) {
  const words = searchTerm(text).split(' ')
  return ({ symbol, name, isin, sector }: Equity) => {
    const fields = fold(`${symbol} ${name} ${isin} ${sector}`)
    return words.every((word) => fields.includes(word) || venueWords.has(word))
  }
}

// A directory match proposes a code, not a guarantee of provider coverage.
const suffixes: Record<string, [string, string]> = {
  XMIL: ['.MI', 'MI'],
  XPAR: ['.PA', 'PA'],
  XAMS: ['.AS', 'AS'],
  XMAD: ['.MC', 'MC'],
  XBRU: ['.BR', 'BR'],
  XLIS: ['.LS', 'LS'],
  XFRA: ['.F', 'F'],
  XETR: ['.DE', 'XETRA'],
  XNAS: ['', 'US'],
  XNYS: ['', 'US'],
}

export function directoryCode({ symbol, mic, currency }: Equity) {
  if (!Object.hasOwn(suffixes, mic)) return ''
  const [suffix, venue] = suffixes[mic]
  if (!symbol.endsWith(suffix) || currency !== (venue === 'US' ? 'USD' : 'EUR')) return ''
  const code = `${symbol.slice(0, symbol.length - suffix.length)}.${venue}`
  return validCode(code) ? code : ''
}
