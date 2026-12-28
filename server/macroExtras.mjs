import Papa from "papaparse";

const ecb2y = "YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y";
const ecbAgenda =
  "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html";
const fedAgenda =
  "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";

async function text(url, timeout = 8000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw Error(`HTTP ${res.status}`);
  return res.text();
}

const csv = (body) =>
  Papa.parse(body, { header: true, skipEmptyLines: true }).data;
const number = (s) => !!s?.trim() && Number.isFinite(+s);
const validDate = (date) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) &&
  new Date(date).toISOString().startsWith(date);
const sortDates = (a, b) => a.date.localeCompare(b.date);

async function euro() {
  const body = await text(
    `https://data-api.ecb.europa.eu/service/data/${ecb2y}?lastNObservations=60&format=csvdata`,
    8000,
  );
  return csv(body)
    .filter(
      (r) =>
        r.KEY === ecb2y.replace("/", ".") &&
        number(r.OBS_VALUE) &&
        validDate(r.TIME_PERIOD),
    )
    .map((r) => ({ date: r.TIME_PERIOD, value: +r.OBS_VALUE }))
    .sort(sortDates);
}

async function treasury(year, real) {
  const type = real
    ? "daily_treasury_real_yield_curve"
    : "daily_treasury_yield_curve";
  const body = await text(
    `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=${type}&field_tdr_date_value=${year}&page&_format=csv`,
  );
  // Treasury uses different header casing on the nominal and TIPS feeds.
  return csv(body).flatMap((r) => {
    const date = r.Date?.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$1-$2");
    if (!validDate(date)) return [];
    if (real) return number(r["10 YR"]) ? [{ date, value: +r["10 YR"] }] : [];
    return number(r["2 Yr"]) && number(r["10 Yr"])
      ? [{ date, two: +r["2 Yr"], ten: +r["10 Yr"] }]
      : [];
  });
}

export function ecbMeetings(html) {
  const entries = html.matchAll(
    /<dt>\s*(\d\d)\/(\d\d)\/(\d{4})\s*<\/dt>\s*<dd>(.*?)<\/dd>/gis,
  );
  return Array.from(entries).flatMap(([, day, month, year, title]) => {
    const date = `${year}-${month}-${day}`;
    return validDate(date) &&
      /: monetary policy meeting.*press conference/is.test(title)
      ? [{ source: "BCE", date }]
      : [];
  });
}

export function fedMeetings(html) {
  const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const events = [];
  let year;
  for (const block of html.split(
    /(?=\d{4} FOMC Meetings|fomc-meeting__month)/,
  )) {
    if (/^\d{4} FOMC Meetings/.test(block)) year = block.slice(0, 4);
    if (
      !year ||
      !block.startsWith("fomc-meeting__month") ||
      /Monetary Policy Strategy Meeting/i.test(block)
    )
      continue;
    const name = block
      .match(/<strong>([A-Za-z/]+)<\/strong>/)?.[1]
      .split("/")
      .at(-1);
    const range = block.match(
      /fomc-meeting__date[^>]*>\s*\d{1,2}[-–](\d{1,2})(\*)?\s*<\/div>/,
    );
    if (!name || !range) continue;
    const month = months.indexOf(name.slice(0, 3)) + 1;
    const date = `${year}-${String(month).padStart(2, "0")}-${range[1].padStart(2, "0")}`;
    if (validDate(date))
      events.push({ source: "Fed", date, projections: !!range[2] });
  }
  return events;
}

async function load() {
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Europe/Rome",
  });
  const year = Number(today.slice(0, 4));
  // Include December history across the turn of the year. Each feed may fail independently.
  const years = today.slice(5, 7) <= "04" ? [year - 1, year] : [year];
  const curve = async (real) =>
    (await Promise.all(years.map((y) => treasury(y, real).catch(() => []))))
      .flat()
      .filter((p) => p.date <= today)
      .sort(sortDates)
      .slice(-60);
  const [us, tips, eur2, ecb, fed] = await Promise.all([
    curve(false),
    curve(true),
    euro().catch(() => []),
    text(ecbAgenda)
      .then(ecbMeetings)
      .catch(() => []),
    text(fedAgenda)
      .then(fedMeetings)
      .catch(() => []),
  ]);
  const events = [...ecb, ...fed]
    .filter((e) => e.date >= today)
    .sort(sortDates);
  return { us, tips, eur2, events };
}

let pending,
  until = 0;
export function readExtras() {
  if (Date.now() >= until) {
    until = Infinity;
    pending = load()
      .then(({ us, tips, eur2, events }) => {
        const complete =
          us.length &&
          tips.length &&
          eur2.length &&
          ["BCE", "Fed"].every((name) => events.some((e) => e.source === name));
        until = Date.now() + (complete ? 900_000 : 60_000);
        return { us, tips, eur2, events };
      })
      .catch((error) => {
        until = 0;
        throw error;
      });
  }
  return pending;
}
