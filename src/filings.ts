import { calendarDate, today, type Stock } from "./book.ts";
import type { documents } from "../server/filings.ts";

export type Result = ReturnType<typeof documents>;

export function sameClass(s: Stock, result: Result) {
  return (
    !!s.isin &&
    s.isin === result.isin &&
    s.symbol === result.ticker &&
    s.currency === "USD" &&
    (result.exchange === "NYSE"
      ? ["NYSE", "XNYS"]
      : ["NASDAQ", "XNAS"]
    ).includes(s.exchange)
  );
}

export const series = {
  DGS10: "Treasury 10 anni · giornaliero",
  DGS2: "Treasury 2 anni · giornaliero",
  FEDFUNDS: "Fed funds effettivo · mensile",
  UNRATE: "Disoccupazione USA · mensile",
};

export function readFred(text: string, id: keyof typeof series, day = today()) {
  const [header, ...rows] = text.trim().split(/\r?\n/);
  if (header !== `observation_date,${id}`) throw Error();
  let last = "";
  const points = [];
  for (const row of rows) {
    const [date, value, ...extra] = row.split(",");
    if (extra.length || !calendarDate(date) || date > day || date <= last)
      throw Error();
    last = date;
    if (value === "." || value === "") continue;
    if (!/^-?\d{1,3}(\.\d{1,6})?$/.test(value)) throw Error();
    points.push({ date, value: Number(value) });
  }
  if (points.length < 2) throw Error();
  return points.slice(-60);
}

// Never fetch or preview a pasted document. Require a public-looking HTTPS hostname.
export function documentUrl(raw: string) {
  try {
    const u = new URL(raw);
    if (
      u.protocol === "https:" &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) &&
      !u.username &&
      !u.password &&
      !u.port &&
      u.href.length <= 1500
    )
      return u.href;
  } catch {
    /* incomplete input */
  }
  return "";
}
