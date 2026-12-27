import { queries } from './lsegData.ts'
import { validIsin } from './isin.ts'
import type { Book } from './book.ts'

export type Services = {
  market: boolean
  institutional: boolean
  lseg: boolean
  calendar: boolean
  ai: boolean
}
export const offline: Services = {
  market: false,
  institutional: false,
  lseg: false,
  calendar: false,
  ai: false,
}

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
