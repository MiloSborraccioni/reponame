import { XMLParser } from "fast-xml-parser";
import { downloadSeries, series } from "../src/ecbSeries.ts";

// Snapshot generation requires every source. The interactive dashboard can
// retain the last dated readings for individual sources that failed.
async function collect(requests, partial) {
  if (!partial) return Promise.all(requests);
  const results = await Promise.allSettled(requests);
  return results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
}

export function readSeries(partial = false) {
  return collect(
    series.map((meta) => downloadSeries(meta, partial ? 7000 : 30000)),
    partial,
  );
}

const feeds = [
  ["BCE", "https://www.ecb.europa.eu/rss/press.html"],
  ["Fed", "https://www.federalreserve.gov/feeds/press_monetary.xml"],
];
export async function readNews(partial = false) {
  const batches = await collect(
    feeds.map(async ([source, url]) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!res.ok) throw Error(source);
      const items = new XMLParser({ processEntities: false }).parse(
        await res.text(),
      ).rss.channel.item;
      const batch = [items]
        .flat()
        .flatMap((item) => {
          const link = URL.parse(item?.link, url);
          const date = Date.parse(item?.pubDate);
          if (
            !item?.link ||
            !item.title ||
            link?.origin !== new URL(url).origin ||
            !(date <= Date.now())
          )
            return [];
          return [
            {
              source,
              title: String(item.title).trim().replaceAll("&amp;", "&"),
              link: link.href,
              date: new Date(date).toISOString(),
            },
          ];
        })
        .slice(0, 12);
      if (!batch.length) throw Error(source);
      return batch;
    }),
    partial,
  );
  return batches.flat().sort((a, b) => b.date.localeCompare(a.date));
}

// A stalled yield curve must not hold back monetary policy releases (or vice versa).
function cached(load, complete) {
  let pending,
    until = 0;
  return () => {
    if (Date.now() >= until) {
      until = Date.now() + 60_000;
      pending = load(true).then((rows) => {
        if (complete(rows)) until = Date.now() + 900_000;
        return rows.length ? rows : null;
      });
    }
    return pending;
  };
}
const values = cached(readSeries, (rows) => rows.length === series.length);
const releases = cached(readNews, (rows) =>
  feeds.every(([name]) => rows.some((item) => item.source === name)),
);
export async function macroData(scope) {
  const [series, news] = await Promise.all([
    scope === "news" ? null : values(),
    scope === "series" ? null : releases(),
  ]);
  return { series, news };
}
