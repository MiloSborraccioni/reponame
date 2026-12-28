import { useEffect, useState } from "react";
import {
  Activity,
  CalendarDays,
  ExternalLink,
  Radar,
  SlidersHorizontal,
} from "lucide-react";
import { AnalystNote, type Note } from "./analystNote";
import {
  type Analysis,
  dateLabel,
  fmt,
  pct,
  signed,
  today,
  tone,
} from "./book";
import type ecb from "./ecb.json";
import type releases from "./news.json";
import {
  daysBetween,
  priorities,
  signals,
  transmission,
  type Extras,
  type Shocks,
} from "./macroSignals";
import "./macroIntel.css";

type Props = { series: typeof ecb; news: typeof releases; stats: Analysis };
type Snapshot = ReturnType<typeof signals>;
const bp = (value: number) =>
  `${value >= 0.5 ? "+" : ""}${fmt(Math.round(value) || 0, 0)} pb`;
const money = (value: number) =>
  signed(Math.abs(value) < 0.005 ? 0 : value) + " €";
const period = (date: string) =>
  date.length === 7
    ? new Date(date + "-01T12:00Z").toLocaleDateString("it-IT", {
        month: "short",
        year: "numeric",
        timeZone: "Europe/Rome",
      })
    : dateLabel(date);

export function curveNote(
  { metrics }: Snapshot,
  lag: number,
  day: string,
): Note | null {
  const curves = metrics.filter((m) => m.unit === "pb");
  const readings = curves.length
    ? curves
    : metrics.filter((m) => m.name === "AAA euro 10A");
  if (!readings.length) return null;
  const title = readings.map(({ name, last, base, delta, unit }) => {
    const spread = last!.value * 100;
    const move = delta == null ? "storico insufficiente" : `Δ ${bp(delta)}`;
    const date = period(last!.date);
    if (unit !== "pb")
      return `${name}: ${fmt(last!.value)}% al ${date}, ${move}.`;
    let shape =
      spread < 0
        ? "curva invertita"
        : spread > 0
          ? "pendenza positiva"
          : "curva piatta";
    if (base && base.value >= 0 && spread < 0)
      shape = "il biennale ha superato il decennale";
    if (base && base.value < 0 && spread >= 0) shape = "inversione rientrata";
    const level =
      spread && Math.abs(spread) < 0.5
        ? "meno di 1 pb in valore assoluto"
        : bp(spread);
    return `${name}: ${shape} al ${date} (${level}, ${move}).`;
  });
  const risks = [];
  if (readings.some((m) => daysBetween(m.last!.date, day) > 7))
    risks.push("Almeno un rendimento risale a oltre sette giorni fa.");
  if (!curves.length)
    risks.push("Il solo decennale non indica se la curva è invertita.");
  const inverted = curves.find((m) => m.last!.value < 0);
  return {
    context: `Rendimenti · Δ su ${lag} osservazioni`,
    title: title.join(" "),
    positives: [],
    risks,
    watch: inverted
      ? `${inverted.name}: il biennale rende più del decennale. Verifica se lo scarto torna almeno a zero.`
      : curves.length
        ? "Se lo scarto si riduce, confronta le due scadenze: può salire il biennale o scendere il decennale."
        : "Per misurare la pendenza serve il rendimento AAA euro a due anni della stessa data.",
  };
}

function Monitor({
  snapshot,
  lag,
  change,
}: {
  snapshot: Snapshot;
  lag: number;
  change: (n: number) => void;
}) {
  const { metrics, regime, policy, decomposition } = snapshot;
  const day = today();
  const note = curveNote(snapshot, lag, day);
  return (
    <section className="panel mi-monitor">
      <div className="mi-heading">
        <h2>
          <Activity size={18} /> Regime area euro
        </h2>
        <div
          className="mi-switch"
          role="group"
          aria-label="Variazione in sedute"
        >
          {[5, 20, 40].map((n) => (
            <button key={n} aria-pressed={lag === n} onClick={() => change(n)}>
              {n}G
            </button>
          ))}
        </div>
      </div>
      <strong className="mi-value">{regime}</strong>
      {policy.last && (
        <small>
          Depositi BCE {fmt(policy.last.value)}% · ultima variazione{" "}
          {policy.delta != null && bp(policy.delta)} del{" "}
          {period(policy.last.date)}
        </small>
      )}
      <div className="mi-table">
        <div className="mi-line">
          <span>Indicatore</span>
          <span>Ultimo</span>
          <span>Δ {lag}G</span>
          <span>Percentile</span>
        </div>
        {metrics.map(
          ({ name, last, unit, percentile, delta, count, first, base }) => {
            if (!last) return null;
            const monthly = last.date.length === 7;
            const stale = !monthly && daysBetween(last.date, day) > 7;
            return (
              <div key={name} className="mi-line">
                <span>
                  {name}
                  <small className={stale ? "amber" : ""}>
                    {period(last.date)}
                  </small>
                </span>
                <b>
                  {unit === "fx"
                    ? fmt(last.value, 4)
                    : unit === "pb"
                      ? bp(last.value * 100)
                      : fmt(last.value) + "%"}
                </b>
                <span title={base && `Dal ${period(base.date)}`}>
                  {delta == null ? "—" : unit === "fx" ? pct(delta) : bp(delta)}
                  {monthly && <small>su 3 mesi</small>}
                </span>
                <span
                  className="mi-rank"
                  title={`${count} dati dal ${period(first.date)}`}
                >
                  {percentile == null ? (
                    "—"
                  ) : (
                    <>
                      <i aria-hidden="true">
                        <i style={{ left: `${percentile}%` }} />
                      </i>
                      {percentile}°
                    </>
                  )}
                </span>
              </div>
            );
          },
        )}
      </div>
      {decomposition && (
        <p className="mi-explain">
          <b>
            10A USA · {lag}G al {period(decomposition.to)}
          </b>{" "}
          · {bp(decomposition.real + decomposition.inflation)}:{" "}
          {bp(decomposition.real)} di tasso reale e{" "}
          {bp(decomposition.inflation)} di inflazione implicita.
        </p>
      )}
      {note && <AnalystNote {...note} />}
      <details>
        <summary>Come leggere curve e percentili</summary>
        IPCA annuo rispetto al 2% e a tre mesi prima. Altri Δ su {lag}{" "}
        osservazioni; 100 pb = 1 punto percentuale. Percentile sullo storico
        disponibile (fino a 59 dati precedenti, parità a metà peso). Date
        giornaliere in ambra oltre 7 giorni. Le curve 10A − 2A sono invertite
        sotto zero; un Δ positivo indica un aumento della pendenza. Il
        break-even USA a 10 anni è il rendimento nominale meno quello reale
        (TIPS) a pari data: include premi per rischio e liquidità.
        <div className="mi-links">
          <a
            href="https://data.ecb.europa.eu/data/datasets/YC/YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y"
            target="_blank"
            rel="noreferrer"
          >
            BCE · spot AAA <ExternalLink size={12} />
          </a>
          <a
            href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve"
            target="_blank"
            rel="noreferrer"
          >
            Treasury · nominale <ExternalLink size={12} />
          </a>
          <a
            href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_real_yield_curve"
            target="_blank"
            rel="noreferrer"
          >
            TIPS <ExternalLink size={12} />
          </a>
        </div>
      </details>
    </section>
  );
}

export function scenarioNote(
  result: ReturnType<typeof transmission>,
  duration: number,
  context: string,
): Note {
  const legs = [
    { name: "Tassi euro", value: result.euro },
    { name: "Tassi USA", value: result.usa },
    { name: "Cambio EUR/USD", value: result.exchange },
  ];
  const describe = (leg: (typeof legs)[number]) =>
    `${leg.name}: ${money(leg.value)}.`;
  const positives = legs.filter((leg) => leg.value >= 0.005).map(describe);
  const risks = legs.filter((leg) => leg.value <= -0.005).map(describe);
  return {
    context,
    title:
      positives.length && risks.length
        ? `I contributi si compensano ${Math.abs(result.impact) < 0.005 ? "per intero" : "in parte"}: saldo ${money(result.impact)}.`
        : positives.length || risks.length
          ? `Solo contributi ${positives.length ? "positivi" : "negativi"}: saldo ${money(result.impact)}.`
          : "Nessun effetto apprezzabile sui valori attuali.",
    positives,
    risks,
    watch:
      Math.abs(result.exchange) >= 0.005
        ? `A cambio invariato, i soli tassi darebbero ${money(result.euro + result.usa)} con sensibilità uniforme del ${duration}% per 100 pb.`
        : duration
          ? `Con metà della sensibilità ipotizzata (${fmt(duration / 2, 1)}% per 100 pb), i soli tassi varrebbero ${money((result.euro + result.usa) / 2)}.`
          : "La sensibilità è a zero: variazioni dei tassi non incidono sul valore simulato.",
  };
}

function Scenario({
  stats,
  replay,
  lag,
}: {
  stats: Analysis;
  replay: Snapshot["replay"];
  lag: number;
}) {
  const [manual, setManual] = useState<Shocks | null>(null);
  const [duration, setDuration] = useState(5);
  const shocks = manual ?? replay?.shocks ?? { euro: 50, usa: 50, fx: 0 };
  const historical = replay && !manual;
  const result = transmission(stats, shocks, duration);
  return (
    <section className="panel mi-scenario">
      <div className="mi-heading">
        <h2>
          <SlidersHorizontal size={17} /> Impatto simulato
        </h2>
        {replay && (
          <div className="mi-switch" role="group" aria-label="Tipo di shock">
            <button aria-pressed={!!historical} onClick={() => setManual(null)}>
              {lag}G
            </button>
            <button
              aria-pressed={!historical}
              onClick={() => setManual(manual ?? { euro: 50, usa: 50, fx: 0 })}
            >
              Ipotesi
            </button>
          </div>
        )}
      </div>
      {!stats.nav ? (
        <p>Aggiungi posizioni per simulare l’effetto di tassi e cambio.</p>
      ) : (
        <>
          <strong
            className={"mi-value " + tone(result.impact)}
            aria-live="polite"
          >
            {money(result.impact)}{" "}
            <span>{pct((100 * result.impact) / stats.nav)}</span>
          </strong>
          <small>
            {historical
              ? `Movimenti comuni · ${period(replay.from)} – ${period(replay.to)}`
              : "Shock ipotetici · modifica le leve"}
            {" · "}
            {fmt((stats.usd / stats.nav) * 100, 1)}% in USD
          </small>
          <div className="mi-legs">
            {(["euro", "usa", "fx"] as const).map((key, i) => {
              const effect = key === "fx" ? result.exchange : result[key];
              const bound = key === "fx" ? 20 : 200;
              return (
                <label key={key}>
                  <span>{["10A euro", "10A USA", "EUR/USD"][i]}</span>
                  <b>
                    {key === "fx"
                      ? pct(shocks.fx)
                      : historical
                        ? signed(shocks[key]) + " pb"
                        : bp(shocks[key])}
                  </b>
                  {!historical && (
                    <input
                      type="range"
                      min={-bound}
                      max={bound}
                      step={key === "fx" ? 1 : 5}
                      value={shocks[key]}
                      onChange={(e) =>
                        setManual({ ...shocks, [key]: +e.target.value })
                      }
                    />
                  )}
                  <span className={tone(effect)}>{money(effect)}</span>
                </label>
              );
            })}
          </div>
          <label className="mi-duration">
            <span>Sensibilità ipotizzata · {duration}% per 100 pb</span>
            <input
              type="range"
              min="0"
              max="12"
              value={duration}
              onChange={(e) => setDuration(+e.target.value)}
            />
          </label>
          <small className="mi-drivers">
            Impatto maggiore
            {result.rows
              .filter((r) => Math.abs(r.impact) >= 0.005)
              .slice(0, 2)
              .map((r, i) => (
                <b key={i}>
                  {r.symbol}{" "}
                  <span className={tone(r.impact)}>{money(r.impact)}</span>
                </b>
              ))}
            {!result.rows.some((r) => Math.abs(r.impact) >= 0.005) && " —"}
          </small>
          <AnalystNote
            {...scenarioNote(
              result,
              duration,
              historical ? `Simulazione · ${lag}G` : "Simulazione · ipotesi",
            )}
          />
          <details>
            <summary>Ipotesi e formula</summary>
            Sui valori attuali: variazione locale = −{duration} × Δ del
            decennale in punti percentuali, in base alla valuta di quotazione.
            Il valore USD così ottenuto è diviso per (1 + variazione relativa
            EUR/USD). La voce cambio include l’interazione. Sensibilità
            uniforme, non stimata dai prezzi. Nessuna copertura o esposizione
            dei ricavi. Lo scenario storico usa {lag} intervalli con date comuni
            ai tre fattori, che possono differire dalle singole serie. Non è un
            rendimento storico né una previsione.
          </details>
        </>
      )}
    </section>
  );
}

const agendas = {
  BCE: "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html",
  Fed: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
};

function Agenda({ extras }: { extras: Extras | null }) {
  const day = today();
  return (
    <section className="panel mi-agenda">
      <h2>
        <CalendarDays size={17} /> Prossime riunioni
      </h2>
      <div>
        {(["BCE", "Fed"] as const).map((source) => {
          const event = extras?.events.find(
            (e) => e.source === source && e.date >= day,
          );
          const days = event && daysBetween(day, event.date);
          return (
            <a
              key={source}
              href={agendas[source]}
              target="_blank"
              rel="noreferrer"
            >
              <span>
                <b>{source}</b> {event ? dateLabel(event.date) : "Calendario"}{" "}
                <ExternalLink size={12} />
              </span>
              <small>
                {event
                  ? `${days ? `Tra ${days} g` : "Oggi"}${event.projections ? " · Proiezioni" : ""}`
                  : "Verifica la data"}
              </small>
            </a>
          );
        })}
      </div>
      <small>Giorno conclusivo · Roma · date soggette a conferma</small>
    </section>
  );
}

function Watch({ news, stats }: Pick<Props, "news" | "stats">) {
  const [source, setSource] = useState("Tutte");
  const items = priorities(news, stats, Date.now()).filter(
    (n) => source === "Tutte" || n.source === source,
  );
  return (
    <section className="panel mi-watch">
      <div className="mi-heading">
        <h2>
          <Radar size={18} /> Da seguire
        </h2>
        <div className="mi-switch" role="group" aria-label="Filtra priorità">
          {["Tutte", "BCE", "Fed"].map((s) => (
            <button
              key={s}
              aria-pressed={source === s}
              onClick={() => setSource(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="mi-news">
        {items.slice(0, 3).map((n, i) => (
          <a key={n.link} href={n.link} target="_blank" rel="noreferrer">
            <small>
              <b>
                0{i + 1} · {n.source} / {n.topic.label}
              </b>{" "}
              {new Date(n.date).toLocaleString("it-IT", {
                timeZone: "Europe/Rome",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              Roma <ExternalLink size={12} />
            </small>
            <strong>{n.title}</strong>
            <p>{n.topic.action}</p>
          </a>
        ))}
      </div>
      {!items.length && <p>Nessun titolo pertinente negli ultimi 60 giorni.</p>}
      <details>
        <summary>Criteri di priorità</summary>
        Filtro per parole chiave nei titoli degli ultimi 60 giorni. Tassi 5
        punti, prezzi e proiezioni 4, verbali 3; fino a +1 per il peso in EUR
        (BCE) o USD (Fed), −1 per settimana trascorsa. Un titolo per fonte e
        tema. Sono spunti di verifica, non interpretazioni dei comunicati.
      </details>
    </section>
  );
}

export function MacroIntel({
  series,
  news,
  stats,
  refreshId,
}: Props & { refreshId?: number }) {
  const [lag, setLag] = useState(20);
  const [extras, setExtras] = useState<Extras | null>(null);
  const [loading, setLoading] = useState(true);
  const [issue, report] = useState("");
  useEffect(() => {
    if (!/^https?:$/.test(location.protocol)) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    report("");
    fetch("/api/signals", {
      cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    })
      .then((r) => {
        if (!r.ok) throw Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (
          ![data?.us, data?.tips, data?.eur2, data?.events].every(Array.isArray)
        )
          throw Error();
        const missing = [
          !data.us.length && "Treasury",
          !data.tips.length && "TIPS",
          !data.eur2.length && "Euro 2A",
          ...["BCE", "Fed"]
            .filter(
              (name) =>
                !data.events.some(
                  (e: Extras["events"][number]) => e.source === name,
                ),
            )
            .map((name) => `agenda ${name}`),
        ].filter(Boolean);
        if (missing.length) report(`Non confermati: ${missing.join(", ")}.`);
        setExtras(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          report(
            `Curve e agenda · ${/^HTTP \d+$/.test(error.message) ? error.message : "risposta non ricevuta o non valida"}. Eventuali dati precedenti sono di archivio.`,
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refreshId]);
  const snapshot = signals(series, extras, lag);
  return (
    <div className="mi">
      <Monitor snapshot={snapshot} lag={lag} change={setLag} />
      <div className="mi-side">
        <Scenario stats={stats} replay={snapshot.replay} lag={lag} />
        <Agenda extras={extras} />
      </div>
      {(loading || issue) && (
        <small className="mi-status" role="status">
          {loading ? "Aggiornamento curve e agenda…" : issue}
        </small>
      )}
      <Watch news={news} stats={stats} />
    </div>
  );
}
