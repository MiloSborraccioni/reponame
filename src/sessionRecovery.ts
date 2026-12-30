import { freshFx, intradayQuote, marketDate, matchesPosition, type FxTick, type Quote } from './market.ts'
import { validIsin } from './isin.ts'
import { officialSource, type OfficialPrice } from './official.ts'
import type { Position } from './book.ts'
import { marketData, MarketError, minutes } from './marketData.ts'
import { referenceAt, sessionDates, validPrice, type Reference, type SessionData } from './session.ts'

type Provider = 'Eulerpool' | 'EODHD' | 'SIX'
type Observation = {
  code: string
  isin?: string
  bars?: Reference[]
  tick?: Quote
  issue?: string
  status?: number
}
type Request = {
  positions: Map<string, Position>
  eod: boolean
  euler: boolean
  six?: boolean
  ticks: Quote[]
  needFx: boolean
  allowClosingFx?: boolean
  automatic?: boolean
  signal: AbortSignal
}

// One explicitly requested snapshot. Only send symbols, not the local holdings.
export async function recoverSession({
  positions,
  eod,
  euler,
  six = false,
  ticks,
  needFx,
  allowClosingFx = false,
  automatic = false,
  signal,
}: Request) {
  const codes = [...positions.keys()]
  const now = Date.now()
  const calendar = new Map(codes.map((code) => [code, sessionDates(code, now)]))
  const bars: SessionData['bars'] = {}
  const official: Record<string, OfficialPrice> = {}
  const issues: Record<string, string> = {}
  const notes = new Set<string>()
  const paused = new Set<Provider>()
  const conflicts = new Set<string>()
  const identities = new Map(codes.map((code) => [code, positions.get(code)?.isin]))
  function identify(code: string, isin?: string) {
    const known = identities.get(code)
    if (known && isin && isin !== known) conflicts.add(code)
    if (!known && isin) identities.set(code, isin)
    return !conflicts.has(code)
  }
  for (const tick of ticks) if (positions.has(tick.code)) identify(tick.code, tick.isin)
  let stop = false
  const received: Quote[] = []
  let fx: FxTick | undefined
  let closingFx: SessionData['closingFx']
  const available = (source: Provider) =>
    !stop && !paused.has(source) && (source === 'Eulerpool' ? euler : source === 'SIX' ? six : eod)
  const warn = (code: string, reason: string) => {
    issues[code] = [issues[code], reason].filter(Boolean).join(' · ')
  }
  function failure(error: unknown, source: Provider | 'Listini') {
    signal.throwIfAborted()
    if (error instanceof MarketError && [401, 402, 403, 429].includes(error.status)) stop = true
    const reason = error instanceof MarketError ? error.message : 'Servizio non raggiungibile'
    notes.add(`${source} · ${reason}`)
  }
  function quote(code: string) {
    return [...ticks, ...received].find(
      (q) => q.code === code && intradayQuote(q, Date.now()) && matchesPosition(q, positions.get(code)!),
    )
  }
  function needed(code: string, trade: boolean) {
    if (conflicts.has(code)) return false
    const { live } = calendar.get(code)!
    const tick = live ? quote(code) : undefined
    if (trade) return live && !tick
    return !complete.has(code) && !(tick && !tick.source && validPrice(tick.previous))
  }
  const complete = new Set<string>()
  function consider(code: string, source: Provider | 'Deutsche Börse', rows: Reference[]) {
    const { live, date, prior } = calendar.get(code)!
    const { isin } = positions.get(code)!
    if (
      (source === 'Eulerpool' || source === 'SIX') &&
      rows.some((r) => r.source !== source || !r.isin || (isin && r.isin !== isin))
    ) {
      warn(code, `${source} · ISIN non coerente`)
      conflicts.add(code)
      return
    }
    const current = referenceAt(rows, date, isin)
    const previous = referenceAt(rows, prior, isin)
    if (validPrice(previous?.close) && (live || validPrice(current?.close))) {
      // Never splice together closes from feeds with different split policies.
      bars[code] = rows
      complete.add(code)
    } else {
      // Preserve the best standalone observation even if no source has a pair.
      const previousChoice = referenceAt(bars[code] ?? [], date, isin)
      if (
        !bars[code] ||
        (!validPrice(previousChoice?.close) &&
          (validPrice(current?.close) || validPrice(current?.indicative)))
      )
        bars[code] = rows
      const latest = rows
        .filter((r) => validPrice(r.close))
        .map((r) => r.date)
        .sort()
        .at(-1)
      warn(code, `${source} · ${latest ? `ultima chiusura ${latest}` : 'nessuna chiusura valida'}`)
    }
  }
  async function group(source: Provider, trade: boolean, universe: string[]) {
    const wanted = universe.filter((code) => needed(code, trade))
    for (let i = 0; i < wanted.length && available(source); i += 5) {
      signal.throwIfAborted()
      const batch = wanted.slice(i, i + 5)
      try {
        const results = await marketData<Observation[]>(
          {
            action:
              source === 'Eulerpool'
                ? 'eulerSessionGroup'
                : source === 'SIX'
                  ? 'sixSessionGroup'
                  : 'sessionGroup',
            codes: batch,
            trade,
          },
          signal,
        )
        for (const code of batch) {
          const result = results.find((r) => r.code === code)
          // A single exchange entitlement (403) is not an account-wide refusal.
          if (result?.status && [401, 402, 429].includes(result.status)) {
            paused.add(source)
            notes.add(result.issue || `${source} · richieste sospese`)
          }
          if (
            !identify(code, result?.isin) ||
            !identify(code, result?.tick?.isin) ||
            result?.bars?.some((bar) => !identify(code, bar.isin))
          ) {
            continue
          }
          if (result?.issue) warn(code, result.issue)
          else if (trade) {
            const tick = result?.tick
            if (
              tick?.code === code &&
              intradayQuote(tick, Date.now()) &&
              matchesPosition(tick, positions.get(code)!)
            )
              received.push(tick)
            else warn(code, `${source} · nessuno scambio valido entro 15 min`)
          } else if (Array.isArray(result?.bars)) {
            const { live, date } = calendar.get(code)!
            // A bar fetched during the session cannot become the official close
            // merely because the clock later passes the closing bell.
            consider(
              code,
              source,
              result.bars.filter((r) => !live || r.date < date),
            )
          } else warn(code, `${source} · dati assenti`)
        }
      } catch (error) {
        failure(error, source)
      }
    }
  }

  const open = automatic ? [] : codes.filter((code) => needed(code, true))
  if (eod && open.length) {
    try {
      const result = await minutes(open, signal)
      received.push(...result.quotes.filter((q) => open.includes(q.code) && identify(q.code, q.isin)))
      if (result.paused) {
        paused.add('EODHD')
        notes.add(result.issue)
      }
      for (const code of open) if (!quote(code)) warn(code, result.issue || 'EODHD · minuto assente')
    } catch (error) {
      failure(error, 'EODHD')
    }
  }
  const european = codes.filter((code) => !code.endsWith('.US'))
  const american = codes.filter((code) => code.endsWith('.US'))
  // One complete pair per listing. A 404, a delay, or a non-final candle
  // sends just that listing to the other subscription.
  await group('Eulerpool', true, open)
  await group('EODHD', true, open)
  await group('Eulerpool', false, european)
  await group('EODHD', false, codes)
  await group('Eulerpool', false, american)
  if (needFx && available('EODHD')) {
    try {
      const tick = await marketData<FxTick>({ action: 'sessionFx' }, signal)
      if (freshFx(tick, Date.now())) fx = tick
    } catch (error) {
      failure(error, 'EODHD')
    }
  }
  if (needFx && allowClosingFx && !fx && available('EODHD') && !sessionDates('USD.US', Date.now()).live) {
    try {
      closingFx = await marketData<SessionData['closingFx']>({ action: 'closingFx' }, signal)
    } catch (error) {
      failure(error, 'EODHD')
    }
  }
  // Public files do not consume either subscription's quota. Load once per
  // snapshot, including when the other providers have no credentials or data.
  const listings = codes.filter(
    (code) =>
      officialSource(code) &&
      !conflicts.has(code) &&
      ((!automatic && /\.(MI|F|XETRA)$/.test(code)) || needed(code, true) || needed(code, false)),
  )
  if (!stop && listings.length) {
    try {
      const result = await marketData<{
        prices: OfficialPrice[]
        issues: string[]
      }>({ action: 'officialSession', codes: listings }, signal)
      for (const note of result.issues) notes.add(note)
      for (const code of listings) {
        const source = officialSource(code)
        const rows = result.prices.filter((r) => r.code === code && r.source === source)
        const row = rows[0]
        if (rows.length !== 1 || !validIsin(row.isin)) {
          warn(code, `${source} · nessun dato per il listino`)
          continue
        }
        const position = positions.get(code)!
        if (position.currency !== 'EUR' || !identify(code, row.isin)) {
          conflicts.add(code)
          continue
        }
        if (row.issue) warn(code, `${source} · ${row.issue}`)
        const { date, prior, live } = calendar.get(code)!
        const dated = (t: number, day: string) =>
          Number.isSafeInteger(t) && t > 0 && t <= Date.now() && marketDate(code, t) === day
        const { trade, book } = row
        const last = trade && validPrice(trade.price) && dated(trade.timestamp, date) ? trade : undefined
        const depth =
          source === 'Deutsche Börse' &&
          book &&
          validPrice(book.bid) &&
          validPrice(book.ask) &&
          book.ask >= book.bid &&
          dated(book.timestamp, date)
            ? book
            : undefined
        const noTradeDate = source === 'Euronext' && !trade && row.noTradeDate === date ? date : undefined
        if (last || depth || noTradeDate)
          official[code] = {
            code,
            source: row.source,
            isin: row.isin,
            noTradeDate,
            // Never promote an observation collected during trading to an
            // end-of-day estimate simply because the clock passed the bell.
            trade: last && {
              price: last.price,
              timestamp: last.timestamp,
              ...(!live && source === 'Euronext' && { observedAfterClose: true }),
            },
            priorTrade:
              last &&
              source === 'Euronext' &&
              row.priorTrade &&
              validPrice(row.priorTrade.price) &&
              dated(row.priorTrade.timestamp, prior)
                ? row.priorTrade
                : undefined,
            book: depth,
          }
        if (live && last) {
          const tick: Quote = {
            ...last,
            source,
            code,
            isin: row.isin,
            previous: null,
          }
          if (intradayQuote(tick, Date.now())) received.push(tick)
        }
        // The server positively identifies Xetra closing auction prices without
        // turnover. A normal print (including the last Milan trade) is not one.
        if (
          code.endsWith('.XETRA') &&
          row.auctions?.length &&
          !complete.has(code) &&
          !validPrice(referenceAt(bars[code] ?? [], date, position.isin)?.close)
        ) {
          const refs = row.auctions
            .filter(
              (a) =>
                validPrice(a.price) && (dated(a.timestamp, prior) || (!live && dated(a.timestamp, date))),
            )
            .map((a) => ({
              source: 'Deutsche Börse' as const,
              isin: row.isin,
              date: marketDate(code, a.timestamp),
              close: a.price,
            }))
          if (refs.length) consider(code, 'Deutsche Börse', refs)
        }
      }
    } catch (error) {
      failure(error, 'Listini')
    }
  }
  // Charge SIX only for missing legs, after the existing services and delayed files.
  if (six) {
    await group('SIX', true, european)
    await group('SIX', false, european)
  }
  signal.throwIfAborted()
  return {
    bars,
    official,
    ticks: received,
    fx,
    closingFx,
    stopped: stop || paused.size > 0,
    issues,
    conflicts: [...conflicts],
    issue: [...notes].join(' · '),
  }
}
