// No credential or private holding is printed. Fail closed before spending
// bulk credits, including if the usage counter hasn't rolled to today yet.
import { europeBoard } from '../server/europe.ts'
import { marketQuery } from '../server/eod.ts'
import { venueBoard } from '../server/venueBoard.ts'
import { europeanVenues, isExchange, marketMic, type EuropeanBoard } from '../src/europe.ts'
import { catalogGaps, combineBoards, coverage } from '../src/europeCoverage.ts'
import { catalogIsins } from '../server/directory.ts'
import { onEuronext } from '../src/official.ts'

async function run() {
  const [consent, ...selection] = process.argv.slice(2)
  if (consent !== '--consume' || selection.length !== new Set(selection).size || !selection.every(isExchange))
    throw Error()
  const codes = selection.length ? selection : europeanVenues
  const budget = codes.filter((e) => e !== 'MI').length * 206
  if (budget) {
    const usage = await marketQuery({ action: 'usage' })
    if (
      !usage ||
      !('used' in usage) ||
      usage.date !== new Date().toISOString().slice(0, 10) ||
      usage.limit - usage.used < budget + 1000
    )
      throw Error()
  }
  for (const code of codes) {
    const now = Date.now()
    let daily: EuropeanBoard | undefined, venue: EuropeanBoard | undefined
    if (code !== 'MI') {
      try {
        daily = await europeBoard(code, now)
      } catch (e) {
        const status = (e as { status?: number }).status
        console.log(code, 'EODHD', status ?? 'non verificabile')
        process.exitCode = 1
        if (status && [401, 402, 403, 429].includes(status)) return
      }
    }
    if (daily?.limited) throw Error()
    if (onEuronext(code) || code === 'XETRA' || code === 'F') venue = await venueBoard(code, now)
    const board = daily && venue ? combineBoards(daily, venue) : (daily ?? venue)
    if (!board) continue
    board.catalog ??= catalogIsins(marketMic[code])
    const gaps = catalogGaps(board).length
    const stats = coverage(board)
    console.log(
      JSON.stringify({
        code,
        date: board.date,
        prior: board.prior,
        provider: daily && coverage(daily),
        combined: stats,
        localIsins: board.catalog.length,
        unmatchedIsins: gaps,
        issues: board.issues.length,
      }),
    )
    if (
      stats.total === 0 ||
      stats.pairs !== stats.total ||
      stats.identified !== stats.total ||
      stats.ohlcv !== stats.total ||
      gaps ||
      !board.catalog.length ||
      board.issues.length
    )
      process.exitCode = 1
  }
}
run().catch(() => {
  console.error('Verifica interrotta: controlla --consume, piazze, accesso e quota EODHD.')
  process.exitCode = 1
})
