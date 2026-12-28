import test from "node:test";
import assert from "node:assert/strict";
import { loadSeries, loadEconomy, loadNews } from "../src/macroRecovery.ts";
import ecb from "../src/ecb.json" with { type: "json" };
import economy from "../src/economy.json" with { type: "json" };
import news from "../src/news.json" with { type: "json" };

test("BCE: recupera soltanto la serie mancante, senza credenziali o referrer", async (t) => {
  const [fx, ...rest] = ecb;
  const calls = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      if (url === "/api/macro") return Response.json({ series: rest });
      assert.equal(options.credentials, "omit");
      assert.equal(options.referrerPolicy, "no-referrer");
      assert.equal(new URL(url).hostname, "data-api.ecb.europa.eu");
      assert.ok(url.includes(fx.key));
      return new Response(
        "KEY,TIME_PERIOD,OBS_VALUE\n" +
          fx.points
            .slice(-2)
            .map((p) => `${fx.key.replace("/", ".")},${p.date},${p.value}`)
            .join("\n"),
      );
    },
  );
  const result = await loadSeries(ecb);
  assert.equal(calls.mock.callCount(), 2);
  assert.equal(result.checks[0].via, "Diretta");
  assert.deepEqual(result.data[0].points, fx.points.slice(-2));
  assert.ok(result.checks.slice(1).every((c) => c.via === "Meridian"));
});

test("un errore di sessione non scatena richieste esterne e non cancella le tre tabelle", async (t) => {
  const calls = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 401 }),
  );
  const result = await loadEconomy(economy);
  assert.deepEqual(result.data, economy);
  assert.ok(
    result.checks.every((c) => c.via === "Archivio" && c.reason === "HTTP 401"),
  );
  assert.equal(calls.mock.callCount(), 1);
});

test("Eurostat: un aggiornamento parziale non cancella le osservazioni della produzione", async (t) => {
  const calls = t.mock.method(globalThis, "fetch", async (url: string | URL) =>
    typeof url === "string"
      ? Response.json({ ...economy, sts_inpr_m: null })
      : new Response(null, { status: 503 }),
  );
  const result = await loadEconomy(economy);
  assert.deepEqual(result.data, economy);
  assert.equal(calls.mock.callCount(), 2);
  assert.deepEqual(
    result.checks.map((c) => c.via),
    ["Meridian", "Meridian", "Archivio"],
  );
});

test("comunicati: isola una fonte in errore e rifiuta origini non ufficiali", async (t) => {
  const incoming = news.map((n) =>
    n.source === "Fed" ? { ...n, link: "https://example.com/" } : n,
  );
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ news: incoming }),
  );
  const result = await loadNews(news);
  assert.deepEqual(
    result.checks.map((c) => c.via),
    ["Meridian", "Archivio"],
  );
  assert.deepEqual(
    result.data.filter((n) => n.source === "Fed"),
    news.filter((n) => n.source === "Fed"),
  );
});
