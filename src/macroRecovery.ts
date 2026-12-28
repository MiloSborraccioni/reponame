import { downloadSeries, series, validPoint } from "./ecbSeries.ts";
import {
  datasets,
  download,
  type Dataset,
  type EurostatData,
  type Table,
} from "./eurostatData.ts";
import type ecb from "./ecb.json";
import type releases from "./news.json";

export type Check = {
  label: string;
  date: string;
  via: "Meridian" | "Diretta" | "Archivio";
  reason?: string;
};
type Result<T> = { data: T; checks: Check[] };
type MacroResponse = { series?: typeof ecb; news?: typeof releases };

function reason(error: unknown) {
  if (error instanceof Error && /^HTTP \d{3}$/.test(error.message))
    return error.message;
  if (error instanceof Error && error.name === "TimeoutError")
    return "tempo scaduto";
  return error instanceof TypeError
    ? "rete non disponibile"
    : "risposta non valida";
}

export async function publicData<T>(path: string, scope?: "series" | "news") {
  const response = await fetch(path, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: scope ? { "X-Meridian-Macro": scope } : undefined,
  });
  if (response.redirected || [401, 403].includes(response.status))
    throw Error("HTTP 401");
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error();
  return (await response.json()) as T;
}

// Only public, fixed series are eligible for a second path. Never forward a user's
// URL, headers, watchlist or positions to the statistics authorities.
async function recover<T>(
  label: string,
  existing: T,
  incoming: T | undefined,
  valid: (v: T) => boolean,
  stamp: (v: T) => string,
  issue: string,
  direct?: () => Promise<T>,
): Promise<{ value: T; check: Check }> {
  const current = stamp(existing);
  const usable = (v: T) => valid(v) && stamp(v) >= current;
  if (incoming && usable(incoming)) {
    return {
      value: incoming,
      check: { label, date: stamp(incoming), via: "Meridian" },
    };
  }
  let failure =
    issue ||
    (incoming ? "risposta precedente o non valida" : "fonte incompleta");
  if (direct && !["HTTP 401", "HTTP 403", "HTTP 429"].includes(issue)) {
    try {
      const value = await direct();
      if (usable(value))
        return {
          value,
          check: { label, date: stamp(value), via: "Diretta", reason: failure },
        };
      failure += " · dati precedenti o non validi";
    } catch (error) {
      failure += ` · recupero: ${reason(error)}`;
    }
  }
  return {
    value: existing,
    check: { label, date: current, via: "Archivio", reason: failure },
  };
}

export async function loadSeries(
  previous: typeof ecb,
): Promise<Result<typeof ecb>> {
  let issue = "";
  const received = await publicData<MacroResponse>(
    "/api/macro",
    "series",
  ).catch((error) => {
    issue = reason(error);
    return null;
  });
  const results = await Promise.all(
    previous.map((item, i) => {
      const incoming = Array.isArray(received?.series)
        ? received.series.find((s) => s?.key === item.key)
        : undefined;
      return recover<(typeof ecb)[number]>(
        item.name,
        item,
        incoming,
        (s) =>
          s.unit === item.unit &&
          s.name === item.name &&
          Array.isArray(s.points) &&
          s.points.length >= 2 &&
          s.points.length <= 60 &&
          s.points.every(
            (p, j) =>
              validPoint(p, s.unit) && (!j || p.date > s.points[j - 1].date),
          ),
        (s) => s.points.at(-1)!.date,
        issue,
        () => downloadSeries(series[i]),
      );
    }),
  );
  return {
    data: results.map((r) => r.value),
    checks: results.map((r) => r.check),
  };
}

const press = {
  BCE: "https://www.ecb.europa.eu/",
  Fed: "https://www.federalreserve.gov/",
};
export async function loadNews(
  previous: typeof releases,
): Promise<Result<typeof releases>> {
  let issue = "";
  const received = await publicData<MacroResponse>("/api/macro", "news").catch(
    (error) => {
      issue = reason(error);
      return null;
    },
  );
  const results = await Promise.all(
    Object.entries(press).map(([name, origin]) => {
      const batch = Array.isArray(received?.news)
        ? received.news
            .filter(
              (n) =>
                n?.source === name &&
                typeof n.link === "string" &&
                n.link.startsWith(origin) &&
                typeof n.title === "string" &&
                typeof n.date === "string" &&
                Date.parse(n.date) <= Date.now(),
            )
            .sort((a, b) => b.date.localeCompare(a.date))
        : [];
      return recover(
        `Comunicati ${name}`,
        previous.filter((n) => n.source === name),
        batch.length ? batch : undefined,
        (rows) => rows.length > 0,
        (rows) => rows[0]?.date ?? "",
        issue,
      );
    }),
  );
  return {
    data: results
      .flatMap((r) => r.value)
      .sort((a, b) => b.date.localeCompare(a.date)),
    checks: results.map((r) => r.check),
  };
}

const labels: Record<Dataset, string> = {
  namq_10_gdp: "PIL reale",
  une_rt_m: "Disoccupazione",
  sts_inpr_m: "Produzione industriale",
};
export async function loadEconomy(
  previous: EurostatData,
): Promise<Result<EurostatData>> {
  let issue = "";
  const incoming = await publicData<EurostatData>("/api/eurostat").catch(
    (error) => {
      issue = reason(error);
      return null;
    },
  );
  const results = await Promise.all(
    datasets.map((code) =>
      recover<Table | null>(
        labels[code],
        previous[code],
        incoming?.[code],
        (t) =>
          !!t?.latest &&
          Number.isFinite(t.updated) &&
          t.updated <= t.retrieved &&
          t.retrieved <= Date.now() + 60000 &&
          Object.values(t.latest).length > 0 &&
          Object.values(t.latest).every(
            (p) =>
              Number.isFinite(p?.value) &&
              typeof p?.flag === "string" &&
              (code === "namq_10_gdp"
                ? /^\d{4}-Q[1-4]$/
                : /^\d{4}-(0[1-9]|1[0-2])$/
              ).test(p.period),
          ),
        (t) => (t ? new Date(t.updated).toISOString() : ""),
        issue,
        () => download(code),
      ),
    ),
  );
  const [gdp, jobs, output] = results;
  return {
    data: {
      namq_10_gdp: gdp.value,
      une_rt_m: jobs.value,
      sts_inpr_m: output.value,
    },
    checks: results.map((r) => r.check),
  };
}
