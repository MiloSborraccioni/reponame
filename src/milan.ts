import type { Equity } from '../server/directory.ts'
import type { Quote } from './market.ts'

export type MilanBoard = {
  items: (Equity & { quote?: Quote })[]
  status: 'catalog' | 'unavailable' | 'empty' | 'ok'
  checkedAt?: number
}
