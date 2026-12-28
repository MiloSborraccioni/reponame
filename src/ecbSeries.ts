import Papa from "papaparse";

export const series = [
  ["EUR/USD", "EXR/D.USD.EUR.SP00.A", "USD"],
  ["Depositi BCE", "FM/B.U2.EUR.4F.KR.DFR.LEV", "%"],
  ["Euro AAA 10A", "YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y", "%"],
  ["Inflazione area euro", "HICP/M.U2.N.000000.4D0.ANR", "%"],
  ["EUR/GBP", "EXR/D.GBP.EUR.SP00.A", "GBP"],
  ["EUR/CHF", "EXR/D.CHF.EUR.SP00.A", "CHF"],
] as const;

export function validPoint(
  point: { date: string; value: number },
  unit: string,
) {
  if (
    !point ||
    !Number.isFinite(point.value) ||
    (unit !== "%" && point.value <= 0)
  )
    return false;
  const date = point.date;
  return (
    typeof date === "string" &&
    /^\d{4}-(0[1-9]|1[0-2])(-\d{2})?$/.test(date) &&
    Date.parse(date) <= Date.now() &&
    new Date(date).toISOString().startsWith(date)
  );
}

export async function downloadSeries(
  [name, key, unit]: (typeof series)[number],
  timeout = 20000,
) {
  const response = await fetch(
    `https://data-api.ecb.europa.eu/service/data/${key}?lastNObservations=60&format=csvdata`,
    {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
    },
  );
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const data = Papa.parse<Record<string, string>>(await response.text(), {
    header: true,
    skipEmptyLines: true,
  }).data;
  const points = data
    .filter((row) => row.KEY === key.replace("/", ".") && row.OBS_VALUE?.trim())
    .map((row) => ({ date: row.TIME_PERIOD, value: +row.OBS_VALUE }))
    .filter((point) => validPoint(point, unit))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (
    points.length < 2 ||
    new Set(points.map((p) => p.date)).size !== points.length
  )
    throw Error("Serie non valida");
  return { name, key, unit, points };
}
