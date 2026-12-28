import { calendarDate, today } from "../src/book.ts";
import { eulerDirectory } from "./directory.ts";

// SEC fair access: identify the operator and limit requests across viewers.
// https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
let next = 0;
async function sec(url: string, agent: string) {
  if (Date.now() < next) throw Error();
  next = Date.now() + 200;
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "User-Agent": agent },
  });
  if (!response.ok || !response.body) throw Error();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4_000_000) {
      await reader.cancel();
      throw Error();
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

type Index = { fields: string[]; data: unknown[][] };
let index: { value: Index; until: number } | undefined;

export function resolveClass(index: Index, ticker: string) {
  const listing = eulerDirectory("US").get(`${ticker}.US`);
  const exchange =
    listing?.mic === "XNAS" ? "Nasdaq" : listing?.mic === "XNYS" ? "NYSE" : "";
  if (
    !listing?.isin ||
    listing.symbol !== ticker ||
    !exchange ||
    listing.currency !== "USD"
  )
    throw Error();
  if (index.fields.join() !== "cik,name,ticker,exchange") throw Error();
  const matches = index.data.filter(
    (row) => row[2] === ticker && row[3] === exchange,
  );
  const cik = matches[0]?.[0];
  if (
    matches.length !== 1 ||
    typeof cik !== "number" ||
    !/^[1-9]\d{0,9}$/.test(String(cik))
  )
    throw Error();
  return {
    ticker,
    exchange,
    cik: String(cik).padStart(10, "0"),
    isin: listing.isin,
  };
}

type Submissions = {
  cik: string;
  tickers: string[];
  exchanges: string[];
  name: string;
  filings: { recent: Record<string, string[]> };
};

export function documents(
  id: ReturnType<typeof resolveClass>,
  data: Submissions,
  day = today(),
) {
  const i = data.tickers.indexOf(id.ticker);
  if (
    data.cik !== id.cik ||
    !Array.isArray(data.tickers) ||
    !Array.isArray(data.exchanges) ||
    i < 0 ||
    data.tickers.lastIndexOf(id.ticker) !== i ||
    data.exchanges[i] !== id.exchange ||
    typeof data.name !== "string" ||
    !data.name.trim() ||
    data.name.length > 256
  )
    throw Error();
  const { form, filingDate, accessionNumber, primaryDocument } =
    data.filings.recent;
  if (
    ![form, filingDate, accessionNumber, primaryDocument].every(
      (a) => Array.isArray(a) && a.length === form.length,
    )
  )
    throw Error();
  const items = [];
  for (const [j, type] of form.entries()) {
    if (
      typeof type !== "string" ||
      !/^(10-K|10-Q|8-K|6-K|20-F|40-F)(\/A)?$/.test(type)
    )
      continue;
    const date = filingDate[j],
      accession = accessionNumber[j],
      file = primaryDocument[j];
    if (
      !calendarDate(date) ||
      date > day ||
      typeof accession !== "string" ||
      !/^\d{10}-\d{2}-\d{6}$/.test(accession) ||
      typeof file !== "string" ||
      !/^[\w-][\w.-]{0,200}\.html?$/i.test(file)
    )
      continue;
    const url = `https://www.sec.gov/Archives/edgar/data/${Number(id.cik)}/${accession.replaceAll("-", "")}/${file}`;
    items.push({ type, date, url });
    if (items.length === 10) break;
  }
  return { ...id, name: data.name, items };
}

export async function lookup(ticker: string, agent: string) {
  if (!index || index.until < Date.now()) {
    const value = await sec(
      "https://www.sec.gov/files/company_tickers_exchange.json",
      agent,
    );
    index = { value, until: Date.now() + 3600000 };
  }
  const id = resolveClass(index.value, ticker);
  if (next > Date.now())
    await new Promise((resolve) => setTimeout(resolve, next - Date.now() + 1));
  return documents(
    id,
    await sec(`https://data.sec.gov/submissions/CIK${id.cik}.json`, agent),
  );
}
