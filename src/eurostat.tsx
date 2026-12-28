import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ChartNoAxesColumn, ExternalLink, RefreshCw } from "lucide-react";
import type { EurostatData } from "./eurostatData";
import economy from "./economy.json";
import { loadEconomy, type Check } from "./macroRecovery";
import { AnalystNote, type Note } from "./analystNote";
import "./eurostat.css";

const indicators = [
  ["namq_10_gdp", "PIL reale", "Variazione % sul trimestre precedente"],
  ["une_rt_m", "Disoccupazione", "% della forza lavoro · mensile"],
  ["sts_inpr_m", "Produzione industriale", "Variazione % sul mese precedente"],
] as const;
const areas = [
  ["EA21", "Area euro"],
  ["IT", "Italia"],
  ["DE", "Germania"],
  ["FR", "Francia"],
] as const;
const flags: Record<string, string> = {
  p: "Provvisorio",
  e: "Stimato",
  i: "Imputato",
  b: "Interruzione di serie",
  d: "Definizione diversa",
  u: "Bassa affidabilità",
  f: "Previsione",
  s: "Stima Eurostat",
};
const timestamp = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  dateStyle: "short",
  timeStyle: "short",
});
function periodLabel(period: string) {
  if (period.includes("Q"))
    return `${period.slice(-1)}° trim. ${period.slice(0, 4)}`;
  return new Date(period + "-01T12:00Z").toLocaleDateString("it-IT", {
    timeZone: "Europe/Rome",
    month: "short",
    year: "numeric",
  });
}

export function eurostatNote(data: EurostatData): Note | null {
  if (!indicators.some(([code]) => data[code])) return null;
  const positives: string[] = [];
  const risks: string[] = [];
  let title = "";
  let limit = "";
  for (const [code, label] of indicators) {
    const latest = data[code]?.latest;
    const it = latest?.IT;
    const euro = latest?.EA21;
    if (!it || !euro) {
      limit ||= `${label}: manca almeno uno dei due dati.`;
      continue;
    }
    if (it.period !== euro.period) {
      limit = `${label}: periodi diversi per Italia (${periodLabel(it.period)}) e area euro (${periodLabel(euro.period)}).`;
      continue;
    }
    if (it.flag || euro.flag) {
      limit ||= `${label}: confronto sospeso per le segnalazioni Eurostat del periodo ${periodLabel(it.period)}.`;
      continue;
    }
    const period = periodLabel(it.period);
    const metric =
      code === "une_rt_m"
        ? label
        : `${label}, variazione ${code === "namq_10_gdp" ? "trimestrale" : "mensile"}`;
    title ||= `${metric} (${period}): Italia ${it.value.toLocaleString("it-IT")}%, area euro ${euro.value.toLocaleString("it-IT")}%.`;
    const gap = +(it.value - euro.value).toFixed(3);
    if (!gap) continue;
    const favorable = code === "une_rt_m" ? gap < 0 : gap > 0;
    const points =
      Math.abs(gap) === 1
        ? "1 punto percentuale"
        : `${Math.abs(gap).toLocaleString("it-IT")} punti percentuali`;
    const line = `${label} (${period}): ${points} ${gap > 0 ? "sopra" : "sotto"} il dato dell’area euro.`;
    if (favorable) positives.push(line);
    else risks.push(line);
  }
  return {
    context: "Eurostat · Italia rispetto all’area euro",
    title: title || "Manca un confronto omogeneo tra Italia e area euro.",
    positives,
    risks,
    watch:
      limit ||
      "Il divario di disoccupazione non misura la variazione sul mese precedente.",
  };
}

export function EurostatIndicators({ data }: { data: EurostatData }) {
  return (
    <div className="estat-grid">
      {indicators.map(([code, title, unit]) => {
        const table = data[code];
        return (
          <section key={code}>
            <h3>
              <a
                href={`https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=en`}
                target="_blank"
                rel="noreferrer"
              >
                {title} <ExternalLink size={14} />
              </a>
            </h3>
            <small>{unit}</small>
            {!table ? (
              <p className="amber">
                Serie non disponibile. Riprova tra un minuto.
              </p>
            ) : (
              <>
                <dl>
                  {areas.map(([area, name]) => {
                    const point = table.latest[area];
                    return (
                      <div key={area}>
                        <dt>{name}</dt>
                        <dd>
                          {point ? (
                            <>
                              <small>{periodLabel(point.period)}</small>
                              <b>
                                {point.value.toLocaleString("it-IT", {
                                  minimumFractionDigits: 1,
                                  maximumFractionDigits: 3,
                                  signDisplay:
                                    code === "une_rt_m" ? "auto" : "exceptZero",
                                })}
                                %
                              </b>
                              {point.flag && (
                                <small className="amber">
                                  {point.flag
                                    .replaceAll(" ", "")
                                    .split("")
                                    .map((f) => flags[f] ?? `Codice ${f}`)
                                    .join(" · ")}
                                </small>
                              )}
                            </>
                          ) : (
                            <small>Dato assente</small>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
                <small>
                  Dataset aggiornato: {timestamp.format(table.updated)} · Roma
                </small>
                <small>
                  Consultato: {timestamp.format(table.retrieved)} · Roma
                </small>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function SourceChecks({ checks }: { checks: Check[] }) {
  if (!checks.length) return null;
  return (
    <div className="source-checks">
      {checks.map((c) => (
        <div key={c.label}>
          <span>{c.label}</span>
          <b className={c.via === "Archivio" ? "amber" : "green"}>
            {c.via === "Diretta" ? "Fonte diretta" : c.via}
          </b>
          <small>
            {c.date
              ? c.date.includes("T")
                ? `${timestamp.format(new Date(c.date))} Roma`
                : c.date
              : "Nessuna data"}
          </small>
          {c.reason && (
            <small>
              {c.reason === "HTTP 401"
                ? "Verifica la sessione di Meridian"
                : c.reason}
            </small>
          )}
        </div>
      ))}
    </div>
  );
}

export function Eurostat({ refreshId = 0 }: { refreshId?: number }) {
  const [data, setData] = useState<EurostatData>(economy);
  const [checks, report] = useState<Check[]>([]);
  const inFlight = useRef(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const onlineVersion = ["https:", "http:"].includes(
    globalThis.location?.protocol,
  );
  const note = eurostatNote(data);
  async function load() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const result = await loadEconomy(data);
      setData(result.data);
      report(result.checks);
    } catch {
      report([]);
      setFailed(true);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }
  const update = useEffectEvent(load);
  useEffect(() => {
    if (onlineVersion) void update();
  }, [onlineVersion, refreshId]);
  return (
    <section className="panel estat">
      <div className="estat-head">
        <div>
          <h2>
            <ChartNoAxesColumn size={18} /> Economia reale · Eurostat
          </h2>
          <p>
            Area euro a 21, Italia, Germania e Francia · PIL, disoccupazione e
            produzione industriale.
          </p>
        </div>
        {onlineVersion ? (
          <button
            type="button"
            className="secondary"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw />{" "}
            {loading
              ? "Caricamento…"
              : checks.length
                ? "Aggiorna Eurostat"
                : "Carica Eurostat"}
          </button>
        ) : (
          <small>Disponibile nella versione web di Meridian.</small>
        )}
      </div>
      <div role="status">
        {(!checks.length ||
          failed ||
          checks.some((c) => c.via === "Archivio")) && (
          <p className="amber">
            Archivio datato ·{" "}
            {loading
              ? "controllo in corso"
              : "aggiornamento non confermato per le serie in archivio"}
          </p>
        )}
        <SourceChecks checks={checks} />
      </div>
      {data && (
        <>
          <EurostatIndicators data={data} />
          {note && <AnalystNote {...note} />}
          <p>
            Ultimo dato disponibile per area, destagionalizzato e soggetto a
            revisioni. Verifica i periodi prima del confronto. Cache del server:
            un’ora.
          </p>
          <details>
            <summary>Unità e qualità dei dati</summary>
            PIL a prezzi di mercato in volumi concatenati e produzione in volume
            (NACE B–D, escluse le costruzioni) sono corretti anche per il
            calendario. Disoccupazione: totale per età e sesso, senza correzione
            di calendario. In ambra le segnalazioni Eurostat: un dato imputato
            sostituisce un valore mancante. L’assenza di segnalazioni non indica
            un dato definitivo. I titoli aprono i dataset originali.
          </details>
        </>
      )}
    </section>
  );
}
