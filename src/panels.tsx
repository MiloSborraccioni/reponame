import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ArrowUpDown,
  ChartNoAxesCombined,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
  TriangleAlert,
} from "lucide-react";
import {
  type Analysis,
  type Book,
  type Position,
  fmt,
  dateLabel,
  eur,
  pct,
  signed,
  stress,
  tone,
  total,
} from "./book";
import { Logo, Spark } from "./visuals";
import { PriceOrigin } from "./priceOrigin";
import { blank, saveFile } from "./forms";
import { pathFor } from "./sample";
import type ecb from "./ecb.json";
import type releases from "./news.json";
import { MacroIntel } from "./macroIntel";
import { MacroScope } from "./macroScope";
import { StressMap } from "./stressMap";
import { Events } from "./markets";
import { Calendar } from "./calendar";
import { Eurostat, SourceChecks } from "./eurostat";
import type { Check } from "./macroRecovery";
import { device, nativeAction } from "./ios";
import { cashMonths, contributions, type Driver } from "./flows";
import { AnalystNote } from "./analystNote";
import { contributionNote, riskNote, thesisNote } from "./portfolioNotes";
import { HistoryJournal } from "./lotHistory";
import { ThesisDeck } from "./thesisDeck";
import { ShockFlow } from "./shockFlow";
import { Replay } from "./journalReplay";
import { flag } from "./priorities";
import "./holdings.css";

type View = { book: Book; stats: Analysis; open: (s: Position) => void };
const earnings = (s: Position) => (s.currency === "EUR" ? "€" : "$");
export function Instrument({ s, book }: { s: Position; book?: Book }) {
  return (
    <div className="instrument">
      <Logo s={s.symbol} />
      <b>
        {s.name}
        <small>
          {s.symbol} <em>·</em> {s.exchange}
        </small>
        {book && s.opened && <small>Dal {dateLabel(s.opened)}</small>}
        {book && <PriceOrigin s={s} book={book} />}
      </b>
    </div>
  );
}
export function Alerts({
  book,
  stats,
  open,
}: {
  book: Book;
  stats: Analysis;
  open: (s: Position) => void;
}) {
  const entries = stats.rows.filter((s) => flag(s, book.theses[s.id]));
  if (!entries.length)
    return (
      <p>
        Nessun avviso attivo. Imposta soglie e date di revisione nei dossier.
      </p>
    );
  return (
    <div>
      {entries.map((s) => (
        <button key={s.id} className="alert-item" onClick={() => open(s)}>
          <Logo s={s.symbol} />
          <span>
            {s.name}
            <small>{flag(s, book.theses[s.id])}</small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  );
}
const positionLabels = {
  name: "Titolo",
  quantity: "Quantità",
  cost: "Carico",
  price: "Prezzo",
  change: "Var. 1G",
  value: "Valore",
  weight: "Peso",
  pl: "P/L",
  ret: "P/L %",
} as const;
type PositionKey = keyof typeof positionLabels;
const positionColumns = Object.keys(positionLabels) as PositionKey[];
const positionMetrics = ["value", "pl", "weight", "price"] as const;
type PositionMetric = (typeof positionMetrics)[number];

function metricForSort(key: PositionKey): PositionMetric {
  if (key === "quantity" || key === "cost" || key === "price") return "price";
  if (key === "pl" || key === "ret") return "pl";
  return key === "weight" ? "weight" : "value";
}

function positionFigures(s: Position) {
  return {
    quantity: s.quantity.toLocaleString("it-IT", { maximumFractionDigits: 8 }),
    cost: `${fmt(s.cost, 3)} ${earnings(s)}`,
    price: `${fmt(s.price)} ${earnings(s)}`,
    change:
      s.change == null ? (
        <abbr
          className="holding-missing"
          title="Variazione non disponibile"
          aria-label="Non disponibile"
        >
          n.d.
        </abbr>
      ) : (
        <span className={tone(s.change)}>{pct(s.change)}</span>
      ),
    value: eur(s.value),
    weight: `${fmt(s.weight, 1)}%`,
    pl: <span className={tone(s.pl)}>{signed(s.pl)} €</span>,
    ret: <span className={tone(s.ret)}>{pct(s.ret)}</span>,
  };
}

export function Positions({
  book,
  stats,
  open,
  more,
}: { more?: () => void } & View) {
  const [term, setTerm] = useState(""),
    [sector, setSector] = useState("Tutti");
  const [metric, setMetric] = useState<PositionMetric>("value");
  const [driver, filter] = useState<Driver>("Tutti");
  const [day, setDay] = useState(false);
  const [sort, setSort] = useState<PositionKey>("value"),
    [dir, setDir] = useState(-1);
  const columns = more
    ? positionColumns.filter(
        (key) => key !== "quantity" && key !== "cost" && key !== "ret",
      )
    : positionColumns;
  const query = term.trim().toLowerCase();
  const matching = stats.rows.filter(
    (s) =>
      (sector === "Tutti" || sector === s.sector) &&
      `${s.name} ${s.id}`.toLowerCase().includes(query),
  );
  const flow = contributions(matching, day);
  const { groups, gains, losses, share, missing } = flow;
  const results = groups[driver].sort((a, b) => {
    if (sort === "name") return dir * a.name.localeCompare(b.name);
    const left = a[sort],
      right = b[sort];
    if (left == null || right == null)
      return Number(left == null) - Number(right == null);
    return dir * (left - right);
  });
  function orderBy(key: PositionKey) {
    setDir(sort === key ? -dir : key === "name" ? 1 : -1);
    setSort(key);
  }
  function head(key: PositionKey) {
    const Icon = sort === key ? (dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <th
        key={key}
        scope="col"
        aria-sort={
          sort === key ? (dir === 1 ? "ascending" : "descending") : undefined
        }
      >
        <button onClick={() => orderBy(key)}>
          {positionLabels[key]}
          <Icon
            size={13}
            aria-hidden="true"
            opacity={sort === key ? 1 : 0.55}
          />
        </button>
      </th>
    );
  }
  const Direction = dir === 1 ? ArrowUp : ArrowDown;
  return (
    <section className={"panel positions " + (more ? "compact" : "")}>
      <div className="panel-title">
        <h2>
          Posizioni{" "}
          <span className="count" aria-live="polite" aria-atomic="true">
            {results.length === stats.rows.length
              ? results.length
              : `${results.length} di ${stats.rows.length}`}
          </span>
        </h2>
        {more ? (
          <button className="text-button" onClick={more}>
            Vedi tutte <ArrowRight />
          </button>
        ) : (
          <button
            className="text-button"
            onClick={() => (device ? nativeAction("print") : window.print())}
          >
            Stampa report <FileText />
          </button>
        )}
      </div>
      {!more && (
        <div className="filters">
          <label className="quick">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Filtra posizioni"
              placeholder="Filtra per titolo o ticker"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
          <select
            aria-label="Settore"
            value={sector}
            onChange={(e) => setSector(e.target.value)}
          >
            {["Tutti", ...new Set(stats.rows.map((s) => s.sector))].map((s) => (
              <option key={s} value={s}>
                {s === "Tutti" ? "Tutti i settori" : s}
              </option>
            ))}
          </select>
          <select
            className="holding-sort"
            aria-label="Ordina per"
            value={sort}
            onChange={(e) => {
              const key = e.target.value as PositionKey;
              orderBy(key);
              if (key !== "name") setMetric(metricForSort(key));
            }}
          >
            {columns.map((key) => (
              <option key={key} value={key}>
                {positionLabels[key]}
              </option>
            ))}
          </select>
          <button
            className="holding-direction"
            aria-label={
              dir === 1
                ? "Ordine crescente. Ordina in senso decrescente"
                : "Ordine decrescente. Ordina in senso crescente"
            }
            onClick={() => setDir(-dir)}
          >
            <Direction size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      {!more && (
        <div className="flow-panel">
          <div
            className="flow-tabs"
            role="group"
            aria-label="Contributi al risultato"
          >
            {["Dal carico", "Seduta"].map((label, i) => (
              <button
                key={label}
                aria-pressed={day === !!i}
                onClick={() => {
                  setDay(!!i);
                  filter("Tutti");
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flow-meter" aria-hidden="true">
            <i style={{ width: `${share}%` }} />
            <i style={{ width: `${losses ? 100 - share : 0}%` }} />
          </div>
          <div
            className="flow-tabs"
            role="group"
            aria-label="Filtra per contributo"
          >
            {(["Positivi", "Negativi", "Tutti"] as const).map((key, i) => (
              <button
                key={key}
                aria-pressed={driver === key}
                onClick={() => filter(key)}
              >
                <span>
                  {key} · {groups[key].length}
                </span>
                <b className={i === 0 ? "green" : i === 1 ? "red" : ""}>
                  {missing && (i === 2 || missing === matching.length)
                    ? "—"
                    : `${signed([gains, losses, gains + losses][i])} €`}
                </b>
              </button>
            ))}
          </div>
          <small>
            {missing ? `${missing} senza dato di seduta. ` : ""}Tocca un
            contributo per filtrare la lista. Barre in proporzione agli importi
            assoluti.
          </small>
        </div>
      )}
      <div
        className="holding-metrics"
        role="group"
        aria-label="Dati per posizione"
      >
        {positionMetrics.map((key) => (
          <button
            key={key}
            aria-pressed={metric === key}
            onClick={() => setMetric(key)}
          >
            {positionLabels[key]}
          </button>
        ))}
      </div>
      <div className="table-wrap">
        <table aria-label="Posizioni">
          <thead>
            <tr>
              {columns.map(head)}
              {day && <th scope="col">Seduta €</th>}
              {book.demo && <th scope="col">30G demo</th>}
            </tr>
          </thead>
          <tbody>
            {results.slice(0, more ? 6 : undefined).map((s) => {
              const figures = positionFigures(s);
              return (
                <tr key={s.id} onClick={() => open(s)}>
                  <td>
                    <button>
                      <Instrument s={s} book={book} />
                      <span className="holding-figures">
                        <span className="holding-main">
                          <span className="holding-sr">
                            {positionLabels[metric]}{" "}
                          </span>
                          {figures[metric]}
                        </span>
                        {metric === "value" && <span>1G {figures.change}</span>}
                        {day && (
                          <span>
                            Seduta {s.dayEUR == null ? "—" : eur(s.dayEUR)}
                          </span>
                        )}
                        {metric === "pl" && figures.ret}
                        {metric === "weight" && (
                          <>
                            <span className="holding-bar" aria-hidden="true">
                              <span style={{ width: `${s.weight}%` }} />
                            </span>
                            <span>{figures.value}</span>
                          </>
                        )}
                        {metric === "price" && (
                          <>
                            <span>Carico {figures.cost}</span>
                            <span>Qtà {figures.quantity}</span>
                          </>
                        )}
                      </span>
                    </button>
                  </td>
                  {columns.map(
                    (key) =>
                      key !== "name" && (
                        <td key={key} data-field={key}>
                          {figures[key]}
                        </td>
                      ),
                  )}
                  {day && (
                    <td className={tone(s.dayEUR ?? 0)}>
                      {s.dayEUR == null ? "—" : eur(s.dayEUR)}
                    </td>
                  )}
                  {book.demo && (
                    <td>
                      <Spark
                        data={pathFor(
                          s.name.charCodeAt(0) * s.name.length,
                          30,
                          Math.sign(s.change ?? s.pl) * 0.08,
                        )}
                        up={(s.change ?? s.pl) >= 0}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!results.length && (
        <p className="empty">Nessun titolo in questa selezione.</p>
      )}
      {!more && (
        <p className="caption">
          P/L di prezzo al cambio corrente impostato, senza effetto cambio
          storico né fiscalità. 1G: variazione della seduta di riferimento del
          prezzo indicato.
        </p>
      )}
      {!more && <AnalystNote {...contributionNote(flow, day, driver)} />}
    </section>
  );
}
export function Drivers({ book, stats, open }: View) {
  const [alerts, setAlerts] = useState(false);
  const day = stats.day != null;
  const measure = (s: Position) => (day ? s.dayEUR! : s.pl);
  const ranked = stats.rows
    .slice()
    .sort((a, b) => Math.abs(measure(b)) - Math.abs(measure(a)))
    .slice(0, 6);
  const peak = Math.max(...ranked.map((s) => Math.abs(measure(s))), 1);
  return (
    <>
      <section className="panel movers">
        <div className="panel-title">
          <h2>
            {alerts
              ? "Avvisi tesi"
              : day
                ? "Impatto di seduta"
                : "Impatto dal carico"}
          </h2>
          <button className="text-button" onClick={() => setAlerts(!alerts)}>
            {alerts ? "Contributi" : "Avvisi"} <ArrowRight />
          </button>
        </div>
        {alerts ? (
          <Alerts book={book} stats={stats} open={open} />
        ) : (
          <>
            {ranked.map((s) => (
              <button key={s.id} onClick={() => open(s)} className="driver">
                <span>{s.symbol}</span>
                <div>
                  <i
                    className={measure(s) < 0 ? "negative" : ""}
                    style={{ width: (100 * Math.abs(measure(s))) / peak + "%" }}
                  />
                </div>
                <b className={tone(measure(s))}>{signed(measure(s))} €</b>
              </button>
            ))}
            <p className="caption">
              Prime {ranked.length} posizioni per contributo assoluto in euro.
            </p>
          </>
        )}
      </section>
      {!alerts && (
        <AnalystNote
          {...contributionNote(contributions(stats.rows, day), day, "Tutti")}
          context={`Intero portafoglio · ${day ? "Seduta" : "Dal carico · seduta incompleta"}`}
        />
      )}
    </>
  );
}
export function Metric({
  name,
  value,
  note,
}: {
  name: string;
  value: ReactNode;
  note?: string;
}) {
  return (
    <div className="metric">
      <small>{name}</small>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}
export function ThesisList({ book, stats, open }: View) {
  const [filter, setFilter] = useState("Tutte");
  const [query, search] = useState("");
  const [order, sort] = useState("Peso");
  const matchesState = (s: Position, state: string) =>
    state === "Tutte" ||
    (state === "Avvisi"
      ? !!flag(s, book.theses[s.id])
      : (book.theses[s.id]?.state ?? blank.state) === state);
  const matches = stats.rows.filter((s) => {
    const t = book.theses[s.id];
    return (
      matchesState(s, filter) &&
      [
        s.name,
        s.id,
        s.isin,
        s.sector,
        t?.strategy,
        t?.idea,
        t?.watch,
        t?.invalid,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    );
  });
  if (order === "Scadenza")
    matches.sort((a, b) =>
      (book.theses[a.id]?.review || "9999").localeCompare(
        book.theses[b.id]?.review || "9999",
      ),
    );
  if (order === "Da pianificare")
    matches.sort(
      (a, b) =>
        Number(!!book.theses[a.id]?.review) -
        Number(!!book.theses[b.id]?.review),
    );
  return (
    <>
      <div className="panel filters dossier-filters">
        <input
          type="search"
          aria-label="Cerca nei dossier"
          placeholder="Titolo, tesi, indicatore o rischio…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Ordine dossier"
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          <option value="Peso">Peso maggiore</option>
          <option value="Scadenza">Prima scadenza</option>
          <option value="Da pianificare">Prima senza data</option>
        </select>
        <small>
          {matches.length} di {stats.rows.length} ·{" "}
          {fmt(total(matches.map((s) => s.weight)), 1)}% del totale
        </small>
      </div>
      <ThesisDeck
        key={`${filter}:${query}:${order}`}
        book={book}
        rows={matches}
        open={open}
        flag={flag}
      />
      <section className="panel">
        <div className="panel-title">
          <h2>Dossier di investimento</h2>
          <small aria-live="polite">
            {filter} · {matches.length}
          </small>
        </div>
        <div
          className="thesis-strip"
          aria-label="Esposizione per stato della tesi"
          role="group"
        >
          {[
            "Tutte",
            "Avvisi",
            "Da definire",
            "In revisione",
            "Valida",
            "Invalidata",
          ].map((state) => {
            const list = stats.rows.filter((s) => matchesState(s, state));
            const weight = total(list.map((s) => s.weight));
            return (
              <button
                key={state}
                aria-pressed={filter === state}
                onClick={() => setFilter(state)}
              >
                {state} · {list.length}
                <strong>{fmt(weight, 1)}%</strong>
                <span>
                  <i style={{ width: `${weight}%` }} />
                </span>
              </button>
            );
          })}
        </div>
        <small className="flow-hint">
          Pesi sull’intero portafoglio, prima della ricerca · gli avvisi possono
          riguardare qualsiasi stato.
        </small>
        {matches.map((s) => {
          const th = book.theses[s.id] ?? blank;
          return (
            <button key={s.id} className="thesis" onClick={() => open(s)}>
              <Instrument s={s} />
              <span className="idea">
                {th.idea || "Definisci la tesi per questo titolo"}
                <small>{th.watch || s.sector}</small>
              </span>
              <span>
                {th.strategy}
                <small>
                  {th.review
                    ? "Revisione: " + dateLabel(th.review)
                    : "Nessuna scadenza"}
                </small>
              </span>
              <span
                className={
                  "tag " +
                  (flag(s, th) ? "amber" : th.state === "Valida" ? "green" : "")
                }
              >
                {flag(s, th) || th.state}
              </span>
              <ChevronRight size={16} />
            </button>
          );
        })}
        {!matches.length && (
          <p className="empty">Nessuna tesi per questo filtro.</p>
        )}
        <AnalystNote {...thesisNote(matches, book.theses, filter, flag)} />
      </section>
    </>
  );
}
export function Risk({
  stats,
  open,
  initial,
}: View & { initial?: { sector: string; move: number } }) {
  const [shock, setShock] = useState(initial?.move ?? -15),
    [usd, setUsd] = useState(initial ? 0 : -5),
    [sector, setSector] = useState(initial?.sector ?? "Tutti");
  const rows = stress(stats.rows, sector, shock, usd);
  const impact = total(rows.map((s) => s.impact));
  // Sum both scenarios in portfolio order, independent of their display rankings.
  rows.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  const [baseline, pin] = useState<{
    sector: string;
    shock: number;
    usd: number;
  }>();
  const reference =
    baseline &&
    total(
      stress(stats.rows, baseline.sector, baseline.shock, baseline.usd).map(
        (s) => s.impact,
      ),
    );
  const delta = impact - (reference ?? impact);
  return (
    <>
      <ShockFlow
        {...{ stats, sector, shock, usd, open }}
        onMove={(price, dollar) => {
          setShock(price);
          setUsd(dollar);
        }}
      />
      <div className="metrics panel">
        <Metric
          name="Prime 3 posizioni"
          value={fmt(stats.top, 1) + "%"}
          note={stats.rows
            .slice(0, 3)
            .map((s) => s.symbol)
            .join(" · ")}
        />
        <Metric
          name="Titoli quotati in USD"
          value={eur(stats.usd)}
          note="Esposizione di quotazione"
        />
        <Metric
          name="Impatto simulato"
          value={<span className={tone(impact)}>{signed(impact)} €</span>}
          note={stats.nav ? pct((impact / stats.nav) * 100) : "—"}
        />
        <Metric name="Valore dopo lo shock" value={eur(stats.nav + impact)} />
      </div>
      <div className="split risk-lab">
        <section className="panel pad">
          <h2>
            <TriangleAlert /> Stress test
          </h2>
          <label>
            Settore colpito
            <select value={sector} onChange={(e) => setSector(e.target.value)}>
              {Array.from(
                new Set(["Tutti", ...stats.rows.map((s) => s.sector)]),
              ).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <StressMap
            {...{ stats, sector, shock, usd, impact }}
            onMove={(price, dollar) => {
              setShock(price);
              setUsd(dollar);
            }}
          />
          <label>
            Shock sui prezzi locali · {pct(shock)}
            <input
              type="range"
              min="-60"
              max="60"
              step="0.5"
              value={shock}
              onChange={(e) => setShock(+e.target.value)}
            />
          </label>
          <label>
            Valore del dollaro in EUR · {pct(usd)}
            <input
              type="range"
              min="-30"
              max="30"
              step="0.5"
              value={usd}
              onChange={(e) => setUsd(+e.target.value)}
            />
          </label>
          <p>
            Lo shock valutario si applica a tutti i titoli in USD, anche fuori
            dal settore selezionato. Gli effetti sono moltiplicativi. Nessuna
            copertura o esposizione indiretta inclusa.
          </p>
          {baseline && reference !== undefined && (
            <div className="execution-preview" role="status">
              <strong>
                A · {baseline.sector} {pct(baseline.shock)} · USD{" "}
                {pct(baseline.usd)}
              </strong>
              <div>
                Impatto A <b>{eur(reference)}</b>
              </div>
              <div>
                B · {sector} {pct(shock)} · USD {pct(usd)} <b>{eur(impact)}</b>
              </div>
              <div>
                Differenza B − A{" "}
                <b className={tone(delta)}>
                  {signed(delta)} €
                  {stats.nav > 0 &&
                    ` · ${signed((100 * delta) / stats.nav)} pp`}
                </b>
              </div>
              <small>
                Stessi titoli e prezzi per entrambi. Confronto valido finché
                resti nella vista.
              </small>
              <div>
                <button
                  className="text-button"
                  onClick={() => {
                    setSector(baseline.sector);
                    setShock(baseline.shock);
                    setUsd(baseline.usd);
                  }}
                >
                  Ripristina A
                </button>
                <button className="text-button" onClick={() => pin(undefined)}>
                  Rimuovi A
                </button>
              </div>
            </div>
          )}
          <div className="statusrow">
            <button
              className="secondary"
              disabled={!stats.nav}
              onClick={() => pin({ sector, shock, usd })}
            >
              {baseline ? "Sostituisci A" : "Fissa scenario A"}
            </button>
            <button
              className="secondary"
              onClick={() => {
                setShock(0);
                setUsd(0);
                setSector("Tutti");
              }}
            >
              Azzera scenario
            </button>
          </div>
        </section>
        <section className="panel">
          <div className="panel-title">
            <h2>Impatto per posizione</h2>
          </div>
          {rows.map((s) => (
            <button
              className="risk-row"
              key={s.id}
              onClick={() => open(s)}
              style={{
                backgroundImage: `linear-gradient(to right, ${s.impact < 0 ? "#fb557625" : "#39efba25"} ${(100 * Math.abs(s.impact)) / (Math.abs(rows[0].impact) || 1)}%, transparent 0)`,
              }}
            >
              <Instrument s={s} />
              <b className={tone(s.impact)}>{signed(s.impact)} €</b>
              <span>{eur(s.value + s.impact)}</span>
            </button>
          ))}
        </section>
      </div>
      <AnalystNote {...riskNote(rows, sector, shock, usd, impact)} />
    </>
  );
}
export function Macro({
  series,
  checks,
  macroKey,
  setMacroKey,
  refresh,
  status,
  stats,
  news,
  economic,
  calendar,
}: {
  series: typeof ecb;
  checks: Check[];
  macroKey?: string;
  setMacroKey: (key: string) => void;
  refresh: () => void;
  status: string;
  stats: Analysis;
  news: typeof releases;
  economic: boolean;
  calendar: boolean;
}) {
  const [source, setSource] = useState("Tutte");
  const [refreshId, retry] = useState(0);
  return (
    <>
      <section className="panel pad macro-desk">
        <div className="statusrow">
          <h2>BCE e Fed · {status}</h2>
          {(device || location.protocol !== "file:") && (
            <button
              className="secondary"
              onClick={() => {
                refresh();
                retry((n) => n + 1);
              }}
              disabled={status === "Aggiornamento…"}
            >
              <RefreshCw />
              Aggiorna tutto
            </button>
          )}
        </div>
        <SourceChecks checks={checks} />
        <small>
          Rilevazioni ufficiali, non prezzi intraday. Archivio = ultimo dato
          conservato, non riconfermato. Cambi del portafoglio modificabili solo
          da Dati.
        </small>
      </section>
      <MacroScope
        {...{ series, stats }}
        selected={macroKey}
        setSelected={setMacroKey}
      />
      <MacroIntel {...{ series, news, stats, refreshId }} />
      {!device && location.protocol !== "file:" && (
        <>
          <Eurostat refreshId={refreshId} />
          <Calendar enabled={calendar} />
        </>
      )}
      {economic && <Events />}
      <section className="panel lower">
        <div className="panel-title">
          <h2>Comunicati ufficiali</h2>
          <select
            aria-label="Banca centrale"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option>Tutte</option>
            <option>BCE</option>
            <option>Fed</option>
          </select>
        </div>
        {news
          .filter((n) => source === "Tutte" || n.source === source)
          .map((n) => (
            <a
              className="news"
              key={n.link}
              href={n.link}
              target="_blank"
              rel="noreferrer"
            >
              <b>{n.source}</b>
              <span>
                {n.title}
                <small>
                  {new Date(n.date).toLocaleString("it-IT", {
                    timeZone: "Europe/Rome",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · Roma
                </small>
              </span>
              <ExternalLink size={15} />
            </a>
          ))}
      </section>
    </>
  );
}
type JournalProps = { book: Book; trade: () => void };
export function Journal({
  manual,
  ...props
}: JournalProps & { manual: boolean }) {
  const { activity } = props.book;
  const register = (
    <>
      <Replay key={props.book.trades.length} book={props.book} manual />
      <ManualJournal {...props} />
    </>
  );
  if (!activity) return register;
  return (
    <HistoryJournal
      key={props.book.trades.length}
      activity={activity}
      replay={<Replay book={props.book} manual={false} />}
      manual={manual}
      download={(data) => saveFile("storico-posizioni.json", data)}
    >
      {register}
    </HistoryJournal>
  );
}
function ManualJournal({ book, trade }: JournalProps) {
  const [month, setMonth] = useState(""),
    [tactical, setTactical] = useState(false);
  const [instrument, select] = useState("");
  const [kind, setKind] = useState("");
  const [metric, measure] = useState<"cash" | "realized">("cash");
  const scope = book.trades.filter(
    (t) =>
      (!tactical || t.tactical) &&
      (!instrument || t.symbol === instrument) &&
      (!kind || kind === t.type),
  );
  const months = cashMonths(scope, metric);
  const peak = Math.max(1, ...months.map(([, cash]) => Math.abs(cash)));
  const trades = scope.filter((t) => t.date.startsWith(month));
  return (
    <>
      <div className="metrics panel">
        {["Flusso di cassa", "P/L vendite", "Dividendi netti dei costi"].map(
          (label, i) => (
            <Metric
              key={label}
              name={label}
              value={eur(
                total(
                  trades.map((t) =>
                    i === 0
                      ? t.cash
                      : t.type === (i === 1 ? "Vendita" : "Dividendo")
                        ? t.realized
                        : 0,
                  ),
                ),
              )}
            />
          ),
        )}
        <Metric name="Operazioni" value={trades.length} />
      </div>
      <section className="panel">
        {!!book.trades.length && (
          <div className="filters">
            <select
              aria-label="Titolo del diario"
              value={instrument}
              onChange={(e) => {
                select(e.target.value);
                setMonth("");
              }}
            >
              <option value="">Tutti i titoli</option>
              {[...new Set(book.trades.map((t) => t.symbol))]
                .sort()
                .map((id) => (
                  <option key={id}>{id}</option>
                ))}
            </select>
            <select
              aria-label="Tipo di eseguito"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setMonth("");
              }}
            >
              <option value="">Tutte le operazioni</option>
              <option>Acquisto</option>
              <option>Vendita</option>
              <option>Dividendo</option>
            </select>
            <select
              aria-label="Indicatore mensile"
              value={metric}
              onChange={(e) =>
                measure(e.target.value === "cash" ? "cash" : "realized")
              }
            >
              <option value="cash">Flusso mensile</option>
              <option value="realized">P/L vendite + dividendi</option>
            </select>
          </div>
        )}
        {months.length > 0 && (
          <div
            className="cash-strip"
            role="group"
            aria-label={
              metric === "cash"
                ? "Flussi mensili in euro"
                : "Risultati mensili in euro"
            }
          >
            {months.map(([key, cash]) => (
              <button
                key={key}
                aria-pressed={month === key}
                onClick={() => setMonth(month === key ? "" : key)}
              >
                <small>{key}</small>
                <span>
                  <i
                    className={tone(cash)}
                    style={{
                      height: `${(Math.abs(cash) / peak) * 50}%`,
                      bottom: cash >= 0 ? "50%" : "auto",
                      top: cash < 0 ? "50%" : "auto",
                    }}
                  />
                </span>
                {signed(cash)} €
              </button>
            ))}
          </div>
        )}
        <div className="filters">
          <select
            aria-label="Mese"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          >
            <option value="">Tutti i mesi</option>
            {months.map(([m]) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <label className="check">
            <input
              type="checkbox"
              checked={tactical}
              onChange={(e) => {
                setTactical(e.target.checked);
                setMonth("");
              }}
            />
            Solo tattiche
          </label>
          <button
            className="text-button"
            disabled={!trades.length}
            onClick={() =>
              saveFile("diario.json", JSON.stringify(trades, null, 2))
            }
          >
            <Download />
            Esporta selezione
          </button>
        </div>
        {trades.map((t, index) => (
          <div key={index} className="journal">
            <span>
              {dateLabel(t.date)}
              <small>{t.tactical ? "Tattica" : "Portafoglio"}</small>
            </span>
            <span>
              {t.type} · {t.name}
              <small>
                {t.qty} × {t.price} {t.currency} · Costi {fmt(t.fee)} · {t.note}
              </small>
            </span>
            <span className={tone(t.cash)}>
              {signed(t.cash)} €
              <small>
                {t.type !== "Acquisto" && `Risultato ${eur(t.realized)}`}
              </small>
            </span>
          </div>
        ))}
        {!trades.length && (
          <div className="empty">
            <ChartNoAxesCombined size={32} />
            <h2>Nessuna operazione registrata per la selezione</h2>
            <p>
              {book.activity
                ? "Qui compaiono solo le operazioni inserite a mano."
                : "Una fotografia delle posizioni non contiene lo storico degli eseguiti."}
            </p>
            <button className="secondary" onClick={trade}>
              Registra operazione
            </button>
          </div>
        )}
        <p className="caption">
          Il flusso include il capitale restituito dalle vendite. Il P/L usa il
          costo medio e converte il risultato al cambio dell’operazione. Nessuna
          imposta calcolata.
        </p>
      </section>
    </>
  );
}
