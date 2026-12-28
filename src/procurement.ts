import { queries } from './lsegData.ts'
import { validIsin } from './isin.ts'
import { marketMic } from './europe.ts'
import type { Book } from './book.ts'

export type Services = {
  market: boolean
  eulerpool: boolean
  institutional: boolean
  lseg: boolean
  six: boolean
  capitalIq: boolean
  calendar: boolean
  ai: boolean
}
export const offline: Services = {
  market: false,
  eulerpool: false,
  institutional: false,
  lseg: false,
  six: false,
  capitalIq: false,
  calendar: false,
  ai: false,
}

export const sixRequest = `Subject: SIX Web API v3 – professional trial for European equities

Please provide a trial for a private, cloud-hosted web and mobile application used internally by one investment holding company. We need client certificate authentication, intradaySnapshot and endOfDayHistory via REST, using ISIN_MIC_CCY. Please confirm last trade, timestamp, best bid and ask, quality of service and five years of unadjusted daily closes and volumes for XETR, XFRA, BGEM and MTAA, including secondary listings. We require real-time or at most 15 minutes of delay on the exact venue, not a consolidated feed.

Trial acceptance: reconcile the full daily official universe of active ordinary and preferred shares for ${Object.values(marketMic).join(', ')}. Include all segments, especially Milan MTAA, EXGM and BGEM separately. Return a machine-readable security master (ISIN, operating and segment MIC, local ticker, currency, price unit, listing status and effective dates). Specify exceptions and unmapped lines for each market, including suspended and non-traded shares. Do not substitute primary listings.

Please supply samples for two consecutive completed local sessions, including a holiday boundary, plus intraday data during a live session. Distinguish the official closing reference from trade, VWAP, auction and indicative values. Include raw OHLCV, split and dividend adjustments, corrections and publication timestamps. Document any missing values. Please quote bulk or streaming access for the entire universe, not just single-symbol requests.

We need written coverage and latency commitments per market, availability and recovery targets, correction and incident notification times, and remedies for missing feeds. Please separately confirm annual and interim income, balance sheet and cash flow coverage per issuer and historical depth. A catalogue or a terminal licence alone is not sufficient.

Please confirm display and internal calculation rights, cloud IP restrictions, quotas and itemised costs including exchange fees. No external AI, redistribution or order execution. Please price S&P estimates and fundamentals separately to check for overlap with direct Capital IQ access.`

export const capitalIqRequest = `Subject: S&P Capital IQ API v3 – Premium Financials trial

We are evaluating a server-side API for a private cloud-hosted investment research application for one professional user. Please enable a trial with API username and password, token authentication and GDSP queries by ISIN for European and US equities. We need IQ_TOTAL_REV, IQ_EBITDA and IQ_NI for IQ_FY through IQ_FY-4, historical conversion to EUR and the latest fully reported annual statements.

Please confirm units, scale, fiscal dates, reporting lag, restatements, sample JSON, internal display and calculation rights, cloud hosting requirements, quotas and total costs. Please quote estimates and revisions separately. No redistribution, external AI or order execution.`

export const quotesRequest = `Subject: Commercial Internal Use – API trial for an investment holding company

Please confirm a trial and an itemised quote for a single professional user of an internal, private web and mobile app hosted in the cloud. No redistribution, public display, automated execution or external AI processing.

We need WebSocket trades (Cboe Europe and EDGX US), recent one-minute bars via /history, Live (Delayed) REST quotes, Fundamentals, Screener and economic events. We stream up to 50 tickers while the app is visible and check minute bars for missing trades every two minutes. Please confirm symbol, exchange, currency, actual delay and non-trading day behaviour per European and US listing, including secondary listings. Provide sample JSON before subscription.

Please confirm whether Commercial Internal Use covers server-side calls, short-lived in-memory caching (up to one hour for statements), private display and calculated portfolio values. Does the corporate server download add-on apply? Please itemise exchange fees, professional user fees, quotas, hosting/IP restrictions, trial terms, cancellation and the total monthly price.`

export const factsetRequest = `Subject: EU and US equities – professional trial for an internal investment application

Please quote a server-to-server API trial for an investment holding company, one professional user, private web and mobile display, cloud hosting and internal calculations. No redistribution, automated execution or external AI processing. We do not need a desktop-only subscription.

Please price these modules separately and provide sample JSON:
1. Real-Time Quotes v4: notation/cross-reference/list-by-isin and prices/composite/get. Confirm active EUR/USD listings, MIC, local ticker, currency and price unit, notation ID, regional FSYM ID, last trade and Level 1 bid/ask timestamps. Specify delayed vs real-time rights per venue.
2. FactSet Estimates v2: rolling-consensus for EPS, sales and EBITDA. Include fiscal period ends, contributor counts and point-in-time snapshots for 30/90-day revisions on the same fiscal years.
3. FactSet Prices v1: daily split-adjusted prices and volumes for liquidity calculations. Confirm volume units, trading calendar and regional versus venue-specific data.

Please test European secondary listings, smaller European issuers and US ADRs, confirming any gaps by instrument, exchange and metric. Confirm authentication via username-serial and API key, hosting and IP restrictions, professional display and non-display rights, request quotas, exchange fees and total annual cost including minimum term and cancellation.

Please quote Fundamentals and geographic segments separately as potential future extensions.`

export const calendarRequest = `Subject: Economic Calendar REST API – internal commercial use

Please quote a trial and the lowest suitable commercial license for a private web and mobile app used internally by an investment holding company. We need the Trading Economics Economic Calendar REST API (GET /calendar/country/{country}/{start}/{end}, JSON, lang=it, Authorization header) with actual, economist consensus (Forecast), previous and revised figures, importance, release time and source.

Please confirm coverage for the euro area, Italy, Germany, France, Spain, EU, UK, Switzerland, US, China and Japan. Please provide sample JSON including OCountry, DateSpan and LastUpdate, and identify any delayed or restricted releases.

Usage is manual, one country per request, yesterday through the next six days in Europe/Rome. No WebSocket, redistribution or external AI processing. Please confirm the right to display events in a private cloud-hosted application, calculate surprises internally, and quote all recurring charges, request limits, overages, minimum term and any IP requirements.`

export const trialRequest = `Subject: LSEG Data Platform – professional API trial and itemised quote

We are an investment holding company evaluating data for our private, cloud-hosted investment research application (web and mobile, internal use, no redistribution or order execution). We need European and US equity coverage including smaller European issuers.

Please confirm direct server-to-server access without a running Workspace desktop: OAuth 2.0 v2 client credentials (Service ID and secret), scope trapi.data.get.data.read, POST https://api.refinitiv.com/data/datagrid/beta1/ using an ISIN as universe. Please confirm the supported production path, schema, licensing and migration policy for this beta endpoint before quoting. If not available, please propose the documented alternative and a test account before we commit.

Please provide a trial covering the following requests, including TR.ISIN in every response:
${Object.values(queries)
  .map(
    (q) => `- ${q.product}: ${q.columns.map(([field]) => field).join(', ')} ${JSON.stringify(q.parameters)}`,
  )
  .join('\n')}

For each ISIN and listing please provide sample JSON and a coverage matrix: resolved RIC and currency, available fields, missing fields, historical depth, timestamps, reporting delays, contributor counts for FY1/FY2, last full-year statement and scope of European insider disclosures. Distinguish reported, adjusted, estimated, and point-in-time data. Please identify any fields requiring separate licenses.

Please itemise recurring fees, minimum term, setup, exchange/professional fees, quotas and overages, requirements on hosting/IP, internal display and non-display calculations. Quote historical consensus revisions, historical prices and real-time Level 1 separately. No external AI processing is planned for licensed data; please price the rights for this separately if available.`

export function coverage(book: Book) {
  // Build from an allowlist. No demo, amounts, user-provided names or position ordering.
  const rows = book.demo
    ? []
    : book.stocks.filter(
        (s) =>
          s.isin &&
          validIsin(s.isin) &&
          /^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(s.exchange) &&
          ['EUR', 'USD'].includes(s.currency),
      )
  const ids = [...new Set(rows.map((s) => `${s.isin};${s.exchange};${s.currency}`))].sort()
  const header =
    'ISIN;Exchange;Currency;RIC;Fundamentals;Geography;EPS_FY1_count;EPS_FY2_count;Ownership;Insiders;Price;History_from;Delay;Gaps'
  return { count: rows.length, csv: [header, ...ids.map((id) => id + ';'.repeat(11))].join('\r\n') }
}
