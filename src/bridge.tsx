import {
  memo,
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Cloud,
  Cpu,
  Database,
  Eye,
  EyeOff,
  FileCheck2,
  Landmark,
  Radar,
  RadioTower,
  ShieldCheck,
  Globe2,
  ChartCandlestick,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  X,
  LayoutGrid,
} from "lucide-react";
import {
  dateLabel,
  eur,
  fmt,
  signed,
  pct,
  tone,
  type Analysis,
  type Book,
  type Position,
} from "./book";
import { SessionSummary, type Session } from "./sessionDesk";
import { capitalSlices, filament, type Slice } from "./capitalMap";
import { Logo } from "./visuals";
import type { Quotes } from "./quotes";
import type { useVault } from "./vaultDesk";
import type { Services } from "./procurement";
import "./bridgeFocus.css";

type Props = {
  book: Book;
  stats: Analysis;
  feed: Pick<Quotes, "coverage" | "freshCount" | "requested" | "changed">;
  vault: Pick<
    ReturnType<typeof useVault>,
    "attention" | "active" | "available"
  >;
  services: Services;
  hidden: boolean;
  toggle: () => void;
  go: (page: number, tab?: string) => void;
  open: (position: Position) => void;
  quality: () => void;
  sync: () => void;
  alerts: number;
  macro: string;
  session: Session;
  showSession: () => void;
  ask: () => void;
  chart: (id: string) => void;
};

const colors = ["#50f8df", "#3fc7ff", "#829fff", "#c39aff", "#97add5"];
const weightLabel = (weight: number) =>
  weight < 0.05
    ? "<0,1%"
    : weight >= 99.95 && weight < 100
      ? ">99,9%"
      : `${fmt(weight, 1)}%`;

// The path through the middle of each bundle and its light particles
// are decoration. The band widths and end labels share the same weights.
const CapitalFlow = memo(function CapitalFlow({
  slices,
  select,
  activate,
}: {
  slices: Slice[];
  select: (i: number) => void;
  activate: (s: Slice) => void;
}) {
  return (
    <svg
      className="flow-art"
      aria-hidden="true"
      viewBox="0 0 480 240"
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        <filter id="silk-halo" x="-20%" y="-100%" width="140%" height="300%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
        {colors.map((color, i) => (
          <linearGradient key={i} id={`silk-${i}`} x1="0%" x2="100%">
            <stop stopColor={color} stopOpacity="0" />
            <stop offset=".26" stopColor={color} stopOpacity=".24" />
            <stop offset=".51" stopColor={color} />
            <stop
              offset=".71"
              stopColor={i === 4 ? "#97aee3" : "#ecffff"}
              stopOpacity=".9"
            />
            <stop offset=".9" stopColor={color} stopOpacity=".75" />
            <stop offset="1" stopColor={color} />
          </linearGradient>
        ))}
      </defs>
      {slices.map((slice, i) => {
        const path = (f: number) => filament(slice, i, slices.length, f);
        const lines = Math.max(5, Math.ceil(slice.weight * 1.12));
        return (
          <g
            key={i}
            data-stream={i}
            stroke={`url(#silk-${i})`}
            onPointerEnter={() => select(i)}
            onClick={() => activate(slice)}
          >
            <path
              filter="url(#silk-halo)"
              opacity=".42"
              d={path(0.5)}
              strokeWidth={Math.min(45, slice.weight * 1.6)}
            />
            {Array.from({ length: lines + 1 }, (_, j) => (
              <path
                key={j}
                d={path(j / lines)}
                strokeWidth={j === 0 ? 1.3 : 0.8}
                opacity={j === 0 || j === lines ? 0.95 : i === 4 ? 0.36 : 0.68}
              />
            ))}
            <path
              d={path(0.42)}
              className="flow-flash"
              pathLength="100"
              stroke={colors[i]}
              style={{ animationDelay: `-${i * 1.7}s` }}
            />
            <path d={path(0.55)} stroke="transparent" strokeWidth="25" />
          </g>
        );
      })}
    </svg>
  );
});

function CapitalMap({ stats, open }: Pick<Props, "stats" | "open">) {
  const [sectors, group] = useState(false);
  const [focus, select] = useState(-1);
  const [expanded, expand] = useState<string>();
  const slices = useMemo(
    () => capitalSlices(stats.rows, sectors),
    [stats.rows, sectors],
  );
  const members = slices.find((s) => s.positions[0].id === expanded)?.positions;
  const activate = useCallback(
    (slice: Slice) => {
      select(-1);
      if (slice.positions.length === 1) open(slice.positions[0]);
      else expand(slice.positions[0].id);
    },
    [open],
  );
  if (!slices.length) return null;
  return (
    <div
      className="capital-map"
      aria-label="Distribuzione del capitale"
      role="group"
      onKeyDown={(e) => {
        if (e.key === "Escape") expand(undefined);
      }}
    >
      <div className="flow-controls">
        <span>Distribuzione</span>
        <div>
          {["Titoli", "Settori"].map((label, i) => (
            <button
              key={label}
              aria-pressed={sectors === !!i}
              onClick={() => {
                group(!!i);
                select(-1);
                expand(undefined);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        className="flow-body"
        data-focus={focus}
        onPointerLeave={() => select(-1)}
        onBlur={() => select(-1)}
      >
        <CapitalFlow slices={slices} select={select} activate={activate} />
        <div className="flow-docks" aria-live="polite" inert={!!members}>
          {slices.map((slice, i) => (
            <button
              key={i}
              onFocus={() => select(i)}
              onPointerEnter={() => select(i)}
              onClick={() => activate(slice)}
              title={`${slice.name} · ${weightLabel(slice.weight)} · ${eur((stats.nav * slice.weight) / 100)}`}
              style={{ "--light": colors[i] } as CSSProperties}
            >
              <i />
              <span>{slice.name}</span>
              <b>{weightLabel(slice.weight)}</b>
            </button>
          ))}
        </div>
        {members && (
          <div className="flow-members">
            <button autoFocus onClick={() => expand(undefined)}>
              <X size={15} /> Torna alla distribuzione
            </button>
            {members.map((s) => (
              <button key={s.id} onClick={() => open(s)}>
                {s.name}
                <b>{weightLabel(s.weight)}</b>
                <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Leaders({
  stats,
  session,
  open,
  go,
}: Pick<Props, "stats" | "session" | "open" | "go">) {
  const [daily, choose] = useState<boolean>();
  const day = daily ?? session.moves.size > 0;
  return (
    <section className="leaders" aria-label="Posizioni principali">
      <div className="leaders-head">
        <button onClick={() => go(1)}>
          Posizioni <ArrowUpRight size={17} />
        </button>
        <div>
          {["Seduta", "Dal carico"].map((name, i) => (
            <button
              key={name}
              aria-pressed={day === !i}
              onClick={() => choose(!i)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="leader leader-labels">
        <span>Titolo</span>
        <span>Valore</span>
        <span>Peso</span>
        <span>{day ? "Seduta" : "Dal carico"}</span>
      </div>
      {stats.rows.slice(0, 5).map((s) => {
        const move = session.moves.get(s.id);
        const value = day ? move?.change : s.ret;
        return (
          <button key={s.id} className="leader" onClick={() => open(s)}>
            <span>
              <Logo s={s.symbol} />
              <span>
                {s.symbol}
                <small>{s.name}</small>
              </span>
            </span>
            <span>{eur(s.value)}</span>
            <span>
              <i>
                <em style={{ width: `${s.weight}%` }} />
              </i>
              {weightLabel(s.weight)}
            </span>
            <span
              title={
                day
                  ? (move?.source ?? session.gaps.get(s.id))
                  : "A cambi costanti"
              }
              className={tone(value ?? 0)}
            >
              {value != null &&
                value !== 0 &&
                (value > 0 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
              {value == null ? "—" : pct(value)}
            </span>
          </button>
        );
      })}
      <button className="leader-all" onClick={() => go(1)}>
        Portafoglio completo · {stats.rows.length} <ArrowRight size={15} />
      </button>
    </section>
  );
}

export function Bridge({
  book,
  stats,
  feed,
  vault,
  services,
  hidden,
  toggle,
  go,
  open,
  quality,
  sync,
  alerts,
  macro,
  session,
  showSession,
  ask,
  chart,
}: Props) {
  const n = stats.rows.length;
  const [impact, showImpact] = useState(false);
  const byAmount = impact && !hidden && session.amount != null;
  const prices = n ? `${feed.freshCount}/${n} entro 15 min` : "Nessun titolo";
  const mode = book.demo ? "demo" : (feed.coverage?.mode ?? "archive");
  const label = {
    demo: "Simulazione",
    current: "Intraday",
    mixed: "Stima mista",
    archive: "Archivio",
  }[mode];
  const source = book.demo
    ? "Prezzi illustrativi"
    : feed.changed
      ? "Riconferma i codici"
      : feed.requested || !n
        ? prices
        : book.quoteDate
          ? `Rilevazione · ${dateLabel(book.quoteDate)}`
          : "Prezzi senza data";
  const amount = hidden ? "••••••" : eur(stats.nav);
  const closings = book.accounting?.closings.length ?? 0;
  const actions = [
    [Database, "Qualità dati", book.demo ? "Esempio" : prices, quality],
    [
      Cpu,
      "Comitato AI",
      services.ai ? "8 analisti + CIO" : "Modalità locale",
      () => go(8),
    ],
    [
      FileCheck2,
      "Tesi",
      alerts
        ? `${alerts} ${alerts === 1 ? "avviso" : "avvisi"}`
        : "Apri dossier",
      () => go(2),
    ],
    [Radar, "Opportunità", "5 strategie", () => go(7, "Opportunità")],
    [
      Landmark,
      "Contabilità",
      closings ? `${closings} chiusure` : "Banca Sella",
      () => go(10),
    ],
    [ShieldCheck, "Rischio", "VaR · Monte Carlo", () => go(3)],
    [RadioTower, "Intelligence", "Briefing e radar", () => go(9)],
    [
      Cloud,
      "Archivio",
      vault.attention
        ? "Verifica copie"
        : vault.active
          ? "Collegato"
          : !vault.available || book.demo
            ? "Locale"
            : "Sincronizza",
      sync,
    ],
  ] as const;
  const ranked = stats.rows
    .flatMap((s) => {
      const move = session.moves.get(s.id);
      return move
        ? [{ s, move, value: byAmount ? move.amount! : move.change }]
        : [];
    })
    .sort((a, b) => b.value - a.value);
  const movers =
    ranked.length > 4 ? [...ranked.slice(0, 2), ...ranked.slice(-2)] : ranked;
  const scale = Math.max(0.01, ...movers.map(({ value }) => Math.abs(value)));
  const up = ranked.filter(({ move }) => move.change > 0).length;
  const down = ranked.filter(({ move }) => move.change < 0).length;
  const flat = ranked.length - up - down;
  return (
    <div className="bridge-focus">
      <section className="bridge" aria-label="Regia della holding">
        <div className="flow-hero">
          <div className="flow-value">
            <div>
              Valore titoli
              <button
                onClick={toggle}
                aria-label={hidden ? "Mostra importi" : "Nascondi importi"}
              >
                {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            <strong data-long={amount.length > 12}>{amount}</strong>
            <div className="flow-return">
              {!hidden && (
                <>
                  <b className={tone(stats.pl)}>{signed(stats.pl)} €</b>
                  {stats.basis > 0 && (
                    <span className={tone(stats.pl)}>
                      {pct((stats.pl / stats.basis) * 100)}
                    </span>
                  )}
                </>
              )}
              <small title="A cambi costanti">Dal carico</small>
            </div>
            <button
              className="capital-source"
              data-mode={mode}
              onClick={() => go(7, "Quotazioni")}
            >
              <i />
              {label} · {source}
              {!book.demo &&
                feed.coverage?.marked &&
                ` · ${feed.coverage.sources.join(" · ")}`}
              <ChevronRight size={14} />
            </button>
            <button className="session-jump" onClick={showSession}>
              Seduta <ArrowUpRight size={15} />
              {session.moves.size ? (
                <SessionSummary session={session} hidden={hidden} />
              ) : (
                <span>
                  {session.busy
                    ? "Verifica in corso…"
                    : session.canLoad
                      ? "Recupera i dati"
                      : "Controlla le fonti"}
                </span>
              )}
            </button>
          </div>
          {!hidden && <CapitalMap stats={stats} open={open} />}
        </div>
        <div className="flight-links">
          <button className="ask-meridian" onClick={ask}>
            <i /> Chiedi a Meridian <ArrowRight size={16} />
          </button>
          <button onClick={() => go(7, "Europa")}>
            <Globe2 size={17} />
            Listini europei
          </button>
          <button onClick={() => go(7, "Radar")}>
            <BookOpen size={17} />
            Storico e bilanci
          </button>
        </div>
        {!hidden && n > 0 && <Leaders {...{ stats, session, open, go }} />}
        <div className="session-card">
          <div className="leaders-head">
            <button onClick={showSession}>
              {movers.length ? "Movimenti" : "Seduta"}{" "}
              <ArrowUpRight size={17} />
            </button>
            {session.amount != null && !hidden ? (
              <div>
                <button
                  aria-pressed={!byAmount}
                  onClick={() => showImpact(false)}
                >
                  Var. %
                </button>
                <button
                  aria-pressed={byAmount}
                  onClick={() => showImpact(true)}
                >
                  Impatto €
                </button>
              </div>
            ) : (
              <small>
                {movers.length
                  ? `${ranked.length}/${n} titoli`
                  : session.busy
                    ? "Recupero…"
                    : "Nessuna variazione disponibile"}
              </small>
            )}
          </div>
          {movers.length ? (
            <div
              className="session-movers"
              role="group"
              aria-label="Variazioni più alte e più basse"
            >
              {session.amount != null ? (
                <div className="session-breadth">
                  <div aria-hidden="true">
                    <i style={{ flex: up }} />
                    <i style={{ flex: flat }} />
                    <i style={{ flex: down }} />
                  </div>
                  <span>
                    <b className="green">{up}</b> in rialzo
                  </span>
                  <span>
                    <b className="red">{down}</b> in calo
                  </span>
                  {flat > 0 && (
                    <span>
                      {flat} {flat === 1 ? "invariato" : "invariati"}
                    </span>
                  )}
                </div>
              ) : (
                <small className="session-gap">
                  {session.partial
                    ? `Parziale · ${session.partial.count}/${n} titoli${hidden ? "" : ` · ${signed(session.partial.amount)} €`}`
                    : `Totale sospeso · ${!session.date && !session.demo ? "Sedute di date diverse" : session.reasons[0]}`}
                </small>
              )}
              {movers.map(({ s, move, value }) => {
                const display = byAmount ? `${signed(value)} €` : pct(value);
                const info = `${move.source}${!session.demo ? ` · ${dateLabel(move.date)}` : ""}`;
                return (
                  <button
                    key={s.id}
                    className={tone(value)}
                    onClick={() => chart(s.id)}
                    aria-label={`Grafico ${s.symbol} · ${display} · ${info}`}
                    title={info}
                  >
                    <span>{s.symbol}</span>
                    <i aria-hidden="true">
                      <em
                        style={{
                          width: `${(Math.abs(value) * 49) / scale}%`,
                          [value < 0 ? "right" : "left"]: "50%",
                        }}
                      />
                    </i>
                    <b>{display}</b>
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <p>
                {!n
                  ? "Nessun titolo in portafoglio."
                  : session.canLoad
                    ? "Apri Seduta per verificare le fonti e recuperare le variazioni dalla chiusura precedente."
                    : session.enabled
                      ? "Verifica i codici e i listini disponibili in Quotazioni."
                      : "Apri Seduta per verificare l’accesso e le fonti disponibili."}
              </p>
              {n > 0 && (
                <div className="flow-gaps">
                  {stats.rows.slice(0, 4).map((s) => {
                    const change = session.tradeComparisons.get(s.id);
                    const info = session.observations.get(s.id);
                    return (
                      <button key={s.id} onClick={showSession}>
                        <b>{s.symbol}</b>
                        <small>
                          {change != null
                            ? `Tra scambi · ≈${pct(change)}`
                            : info?.book
                              ? "Solo denaro e lettera"
                              : info?.trade
                                ? "Solo scambio"
                                : session.standalone.has(s.id)
                                  ? "Prezzo senza confronto"
                                  : session.attempted
                                    ? "Da verificare"
                                    : s.exchange}
                        </small>
                        <ChevronRight size={14} />
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
          <div className="session-buttons">
            <button onClick={showSession}>
              {session.busy
                ? "Recupero…"
                : session.canLoad && session.gaps.size
                  ? "Recupera seduta"
                  : session.amount == null
                    ? "Dettagli seduta"
                    : "Tutti i movimenti"}
            </button>
            <button onClick={() => go(12)}>
              <ChartCandlestick size={16} />
              Grafici
            </button>
          </div>
        </div>
      </section>
      <button className="capital-macro" onClick={() => go(4)}>
        <Globe2 size={16} /> Macro <span>{macro}</span>
        <ArrowUpRight size={15} />
      </button>
      <details className="all-tools">
        <summary>
          <LayoutGrid size={17} />
          {actions.length} strumenti
          <small>
            {alerts
              ? `${alerts} ${alerts === 1 ? "avviso" : "avvisi"}`
              : "Dati, tesi, rischio e altro"}
          </small>
        </summary>
        <div className="bridge-actions">
          {actions.map(([Icon, title, detail, run], i) => (
            <button
              key={title}
              onClick={run}
              style={{ "--ink": colors[i] } as CSSProperties}
            >
              <Icon size={20} />
              <span>
                {title}
                <small>{detail}</small>
              </span>
              <ArrowUpRight size={14} />
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
