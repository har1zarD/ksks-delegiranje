import { Suspense, type CSSProperties, type ReactNode } from "react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { Shield } from "lucide-react";
import { getWidgetData, type WidgetGame, type WidgetTeam } from "@/lib/data/fiba";
import { dayKey, formatDayHeading, formatDayMonth, formatTime, isoToSarajevo } from "@/lib/format";
import { AutoRefresh } from "@/components/auto-refresh";
import { Scroller } from "./scroller";
import { CompetitionLogo } from "@/components/competition-logo";
import { cx } from "@/components/ui";
import { DARK_DESIGNS, WIDGET_ACCENTS, WIDGET_THEMES, WIDGET_VIEWS, widgetLeague, widgetOptions, widgetPath, type WidgetLeague, type WidgetOptions } from "@/lib/widgets";

// Javni widget za ugradnju (iframe) na druge stranice: bez prijave (proxy ga preskače), smije u iframe s bilo kog sajta
// (bez X-Frame-Options i frame-ancestors, pa i iz HTML vodiča otvorenog s diska). Dizajni: lista, kartice, semafor, traka, minimal (vidi WIDGET_DESIGNS).
//
// Opterećenje: posjetioci tuđeg portala ne smiju rušiti aplikaciju. Cijeli widget (podaci i render) je u kešu servera,
// jedan zapis po ligi i opcijama (opcije su normalizovane, pa ih je konačno mnogo), isti za sve posjetioce. Posjetilac
// dobija keširani render; nakon 30 s sljedeći zahtjev pokrene osvježavanje u pozadini (stale-while-revalidate), pa niko
// ne čeka bazu ni FIBA. Grbovi idu kroz optimizator slika (sitne verzije, keš na disku) umjesto punih PNG-ova.

type Props = { params: Promise<{ liga: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const league = widgetLeague((await params).liga);
  return { title: league ? `${league.name} — KSKS` : "Widget — KSKS", robots: { index: false, follow: false } };
}

export default function WidgetPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Widget {...props} />
    </Suspense>
  );
}

type Data = Awaited<ReturnType<typeof getWidgetData>>;
type Standing = Data["standings"][number];

const time = (g: WidgetGame) => (g.startsAt ? Date.parse(g.startsAt) : 0);
/** Naziv bez oznake kluba ("KK Željo 1971" → "Željo 1971", "ŽKK Play Off" → "Play Off") */
const short = (name: string) => name.replace(/^(KK|ŽKK|OKK|HKK|UKK|KŽK|ŽOKK)\s+/, "");
const won = (g: WidgetGame, side: "home" | "away") =>
  g.state === "finished" && g.homeScore != null && g.awayScore != null && (side === "home" ? g.homeScore > g.awayScore : g.awayScore > g.homeScore);
const scored = (g: WidgetGame) => g.state !== "scheduled" && g.homeScore != null && g.awayScore != null;
/** Sat početka; null kad je poznat samo termin kola (raspored saveza) */
const kickoff = (g: WidgetGame) => (g.startsAt && g.timeKnown ? formatTime(g.startsAt) : null);
/** "3. kolo · Dvorana Mirza Delibašić · sat naknadno" (šta je poznato) */
const metaOf = (g: WidgetGame) =>
  [g.round ? `${g.round}. kolo` : null, g.hall, g.state === "scheduled" && !g.timeKnown ? "sat naknadno" : null].filter(Boolean).join(" · ");
/**
 * Tema widgeta na :root. Boje aplikacije su light-dark() koje Tailwind (lightningcss) pri buildu pretvara u varijable
 * --lightningcss-light / --lightningcss-dark, izračunate na :root: zato sam color-scheme (ili tema na omotaču) ne
 * mijenja boje, nego se postavljaju te dvije varijable, kao u globals.css za data-theme. !important nadjačava temu
 * aplikacije (data-theme) kad admin gleda pregled u istom browseru.
 */
function themeCss(scheme: string) {
  const light = "--lightningcss-light:initial !important;--lightningcss-dark: !important";
  const dark = "--lightningcss-light: !important;--lightningcss-dark:initial !important";
  if (scheme === "dark") return `:root{color-scheme:dark !important;${dark}}`;
  if (scheme === "light") return `:root{color-scheme:light !important;${light}}`;
  return `:root{color-scheme:light dark !important;${light}}@media (prefers-color-scheme:dark){:root{${dark}}}`;
}

/** Zakazana utakmica koja nije počela prije više od 3 sata (zakazana u prošlosti = nije odigrana na FIBA, ne nudi se) */
const UPCOMING_GRACE_MS = 3 * 60 * 60 * 1000;

async function Widget({ params, searchParams }: Props) {
  const [{ liga }, sp] = await Promise.all([params, searchParams]);
  const league = widgetLeague(liga);
  const o = widgetOptions(sp);
  if (!league) return <p className="grid min-h-dvh place-items-center p-6 text-center text-[14px] text-fg-muted">Widget ne postoji.</p>;
  return <CachedWidget slug={league.slug} o={o} />;
}

/** Keš servera: osvježava se u pozadini svakih 30 s; bez zahtjeva sat vremena, sljedeći čeka svjež render */
async function CachedWidget({ slug, o }: { slug: string; o: WidgetOptions }) {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 3600 });
  const league = widgetLeague(slug)!;
  const data = await getWidgetData(league);
  // Dva kola (jedno kolo = pola ekipa lige), uživo uvijek
  const perView = Math.max(4, 2 * Math.floor(data.teamCount / 2));
  const live = data.games.filter((g) => g.state === "live").sort((a, b) => time(a) - time(b));
  const finished = data.games.filter((g) => g.state === "finished").sort((a, b) => time(b) - time(a)).slice(0, perView);
  const recent = [...live, ...finished];
  const upcoming = data.games
    .filter((g) => g.state === "scheduled" && time(g) >= Date.now() - UPCOMING_GRACE_MS)
    .sort((a, b) => time(a) - time(b))
    .slice(0, perView);

  // Semafor traka/mreža: zlatni naglasak kao na portalu, osim kad je izabrana druga boja
  const portal = o.design === "semafor-traka" || o.design === "semafor-mreza";
  const accent = WIDGET_ACCENTS.find((a) => a.key === o.accent)!.color ?? (portal ? GOLD : null);
  const scheme = DARK_DESIGNS.includes(o.design) ? "dark" : WIDGET_THEMES.find((t) => t.key === o.theme)!.scheme;
  const style = {
    "--wa": accent ?? "var(--brand)",
    "--wa-ink": accent === GOLD ? "#1b1a17" : accent ? "#fff" : "var(--brand-ink)",
  } as CSSProperties;
  const ctx: Ctx = { tag: league.tag, codes: teamCodes(data.standings.map((s) => s.name)) };

  const empty = <Empty design={o.design}>Još nema odigranih utakmica.</Empty>;
  const body =
    o.view === "tabela" ? (
      data.standings.some((s) => s.played > 0) ? <Table design={o.design} rows={data.standings} ctx={ctx} /> : empty
    ) : o.view === "raspored" ? (
      upcoming.length ? <Results design={o.design} games={upcoming} ctx={ctx} /> : <Empty design={o.design}>Naredne utakmice još nisu objavljene.</Empty>
    ) : recent.length ? (
      <Results design={o.design} games={recent} ctx={ctx} />
    ) : (
      empty
    );

  return (
    <div style={style} className={cx("flex min-h-dvh flex-col", SHELL[o.design])}>
      <style>{themeCss(scheme)}</style>
      {/* Otvoren widget: svaku minutu dok se igra, inače svakih 5 minuta (samo dok je vidljiv) */}
      <AutoRefresh seconds={live.length ? 60 : 300} />
      <Header league={league} o={o} />
      <main className="min-h-0 flex-1">{body}</main>
      {o.design !== "traka" && o.design !== "semafor-traka" && <Footer design={o.design} />}
    </div>
  );
}

const SHELL: Record<WidgetOptions["design"], string> = {
  lista: "bg-panel text-fg",
  kartice: "bg-panel-2 text-fg",
  semafor: "bg-[#0b0d12] text-white",
  traka: "bg-panel text-fg",
  minimal: "bg-panel text-fg",
  "semafor-traka": "bg-[#1f1e1b] text-white",
  "semafor-mreza": "bg-[#1f1e1b] text-white",
};

/** Zlatna boja naglaska semafora na portalu (Semafor traka/mreža, kad nije izabrana druga boja) */
const GOLD = "#e3cb55";

/** Kratka oznaka lige na kartici ("Liga BiH") i troslovne oznake ekipa po nazivu ("Sloboda Energoinvest" → "SLO") */
type Ctx = { tag: string; codes: Record<string, string> };

/**
 * Troslovne oznake ekipa lige, jedinstvene: prva tri slova prve riječi bez oznake kluba i dijakritika ("Željo 1971" → ZEL,
 * "G-Stars" → GST); ista oznaka za dvije ekipe → prvo slovo + dva slova druge riječi, pa redni broj.
 */
function teamCodes(names: string[]) {
  const words = (n: string) =>
    short(n).replace(/[đĐ]/g, "D").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(" ");
  const first = (n: string) => {
    const w = words(n);
    return (w[0].length >= 3 ? w[0] : w.join("")).slice(0, 3);
  };
  const codes: Record<string, string> = {};
  const used = new Set<string>();
  const taken = new Map<string, number>();
  for (const n of names) taken.set(first(n), (taken.get(first(n)) ?? 0) + 1);
  for (const n of names) {
    const w = words(n);
    let code = first(n);
    if ((taken.get(code) ?? 0) > 1 && w[1]) code = (w[0][0] + w[1].slice(0, 2)).slice(0, 3);
    for (let i = 2; used.has(code); i++) code = `${code.slice(0, 2)}${i}`;
    used.add(code);
    codes[n] = code;
  }
  return codes;
}

/** "13. 12. 2026." */
const fullDate = (iso: string) => {
  const [y, m, d] = isoToSarajevo(iso).date.split("-").map(Number);
  return `${d}. ${m}. ${y}.`;
};

// ───────── Zaglavlje (naziv lige i prikaz) ─────────

function Tabs({ league, o, className, item }: { league: WidgetLeague; o: WidgetOptions; className?: string; item: (active: boolean) => string }) {
  return (
    <nav aria-label="Prikaz" className={className}>
      {WIDGET_VIEWS.map((v) => (
        <Link key={v.key} href={widgetPath(league.slug, { ...o, view: v.key })} aria-current={v.key === o.view ? "page" : undefined} className={item(v.key === o.view)}>
          {v.label}
        </Link>
      ))}
    </nav>
  );
}

function Header({ league, o }: { league: WidgetLeague; o: WidgetOptions }) {
  switch (o.design) {
    case "kartice":
      return (
        <header className="border-t-4 border-[var(--wa)] bg-panel px-4 pb-3 pt-3.5 shadow-panel">
          <div className="flex items-center gap-3">
            <CompetitionLogo name={league.name} size={44} />
            <h1 className="min-w-0 truncate text-[18px] font-bold leading-tight tracking-[-0.02em]">{league.name}</h1>
          </div>
          <Tabs
            league={league}
            o={o}
            className="mt-3 flex gap-1.5"
            item={(active) => cx("rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors", active ? "bg-[var(--wa)] text-[var(--wa-ink)]" : "bg-panel-2 text-fg-muted hover:text-fg")}
          />
        </header>
      );
    case "semafor":
      return (
        <header className="relative border-b border-white/10 bg-gradient-to-b from-white/[0.06] to-transparent px-4 pb-2.5 pt-3.5">
          <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-[var(--wa)]" />
          <h1 className="truncate font-mono text-[15px] font-bold uppercase tracking-[0.14em]">{league.name}</h1>
          <Tabs
            league={league}
            o={o}
            className="mt-2 flex gap-4"
            item={(active) => cx("border-b-2 pb-1 font-mono text-[12px] font-semibold uppercase tracking-[0.12em] transition-colors", active ? "border-[var(--wa)] text-white" : "border-transparent text-white/50 hover:text-white/80")}
          />
        </header>
      );
    case "traka":
      return (
        <header className="flex items-center gap-2.5 border-b border-line px-3 py-2">
          <CompetitionLogo name={league.name} size={24} />
          <h1 className="min-w-0 truncate text-[13px] font-bold">{league.name}</h1>
          <Tabs
            league={league}
            o={o}
            className="ml-auto flex shrink-0 gap-0.5 rounded-md bg-panel-2 p-0.5"
            item={(active) => cx("rounded px-2.5 py-1 text-[12px] font-semibold transition-colors", active ? "bg-[var(--wa)] text-[var(--wa-ink)]" : "text-fg-muted hover:text-fg")}
          />
        </header>
      );
    case "semafor-traka":
    case "semafor-mreza":
      return (
        <header className="px-4 pb-3 pt-4">
          <div className="flex items-center gap-3">
            <CompetitionLogo name={league.name} size={30} />
            <h1 className="shrink-0 truncate text-[17px] font-extrabold uppercase tracking-[0.03em]">{league.name}</h1>
            <span aria-hidden="true" className="h-[3px] min-w-6 flex-1 rounded-full bg-[var(--wa)]" />
          </div>
          <Tabs
            league={league}
            o={o}
            className="mt-3 flex flex-wrap gap-2"
            item={(active) =>
              cx(
                "rounded-full border-2 px-3.5 py-1 text-[13px] font-bold transition-colors",
                active ? "border-[var(--wa)] bg-[var(--wa)] text-[var(--wa-ink)]" : "border-white/15 text-white/70 hover:border-white/40 hover:text-white",
              )
            }
          />
        </header>
      );
    case "minimal":
      return (
        <header className="flex items-baseline justify-between gap-3 border-b border-line px-3 pb-2 pt-3">
          <h1 className="min-w-0 truncate text-[14px] font-bold">{league.name}</h1>
          <Tabs
            league={league}
            o={o}
            className="flex shrink-0 gap-3"
            item={(active) => cx("border-b-2 text-[12px] font-semibold transition-colors", active ? "border-[var(--wa)] text-fg" : "border-transparent text-fg-faint hover:text-fg-muted")}
          />
        </header>
      );
    default:
      return (
        <header className="border-b border-line">
          <div className="flex items-center gap-2.5 px-4 pb-3 pt-3.5">
            <CompetitionLogo name={league.name} size={36} />
            <h1 className="min-w-0 truncate text-[16px] font-semibold leading-tight tracking-[-0.02em]">{league.name}</h1>
          </div>
          <Tabs
            league={league}
            o={o}
            className="flex gap-0.5 bg-panel-2 p-1"
            item={(active) => cx("flex-1 rounded-md py-1.5 text-center text-[13px] font-semibold transition-colors", active ? "bg-panel text-[var(--wa)] shadow-segment" : "text-fg-muted hover:text-fg")}
          />
        </header>
      );
  }
}

function Footer({ design }: { design: WidgetOptions["design"] }) {
  return (
    <footer className={cx("flex items-center justify-between gap-3 px-4 py-2.5 text-[11px]", design === "semafor" ? "border-t border-white/10 font-mono uppercase tracking-[0.08em] text-white/40" : "border-t border-line text-fg-faint")}>
      <span>Izvor: FIBA LiveStats</span>
      <span className="font-medium">KS Kantona Sarajevo</span>
    </footer>
  );
}

function Empty({ design, children }: { design: WidgetOptions["design"]; children: ReactNode }) {
  return <p className={cx("px-4 py-10 text-center text-[14px]", design === "semafor" ? "font-mono text-white/50" : "text-fg-muted")}>{children}</p>;
}

// ───────── Zajednički dijelovi ─────────

function Logo({ src, size }: { src: string | null; size: number }) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      {src ? <Image src={src} alt="" width={size} height={size} className="size-full object-contain" /> : <Shield className="size-4/5 opacity-40" strokeWidth={1.5} />}
    </span>
  );
}

function Live({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 font-semibold uppercase tracking-[0.08em] text-crest", className)}>
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-crest opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-crest" />
      </span>
      Uživo
    </span>
  );
}

/** Link na box score (FIBA LiveStats) ili običan blok kad je rezultat samo iz naše baze */
function GameLink({ game, className, children }: { game: WidgetGame; className?: string; children: ReactNode }) {
  return game.url ? (
    <a href={game.url} target="_blank" rel="noopener" title="Statistika utakmice (FIBA LiveStats)" className={className}>
      {children}
    </a>
  ) : (
    <div className={className}>{children}</div>
  );
}

/** Utakmice po danu (sarajevsko vrijeme); uživo zasebno na vrhu */
function byDay(games: WidgetGame[]) {
  const days = new Map<string, WidgetGame[]>();
  for (const g of games) {
    const day = g.state === "live" ? "live" : g.startsAt ? dayKey(g.startsAt) : "";
    days.set(day, [...(days.get(day) ?? []), g]);
  }
  return [...days];
}

const dayLabel = (day: string) => (day === "live" ? "Uživo" : day ? formatDayHeading(day) : "Bez termina");

// ───────── Rezultati ─────────

function Results({ design, games, ctx }: { design: WidgetOptions["design"]; games: WidgetGame[]; ctx: Ctx }) {
  if (design === "semafor-traka") {
    return (
      <div className="px-2 pb-3">
        <Scroller arrowClass="rounded-sm bg-[#2c2b27] text-white/80 hover:text-white">
          {games.map((g) => (
            <li key={g.key} className="w-[172px] shrink-0 snap-start">
              <PortalCard game={g} ctx={ctx} />
            </li>
          ))}
        </Scroller>
      </div>
    );
  }
  if (design === "semafor-mreza") {
    return (
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(172px,1fr))] gap-2 px-3 pb-3">
        {games.map((g) => (
          <li key={g.key}>
            <PortalCard game={g} ctx={ctx} />
          </li>
        ))}
      </ul>
    );
  }
  if (design === "traka") {
    return (
      <ul className="flex snap-x gap-2 overflow-x-auto px-3 py-3 [scrollbar-width:thin]">
        {games.map((g) => (
          <li key={g.key} className="snap-start">
            <GameLink game={g} className="flex w-[188px] flex-col gap-1.5 rounded-lg border border-line bg-panel px-3 py-2.5 transition-colors hover:border-[var(--wa)]">
              <span className="truncate text-[11px] font-semibold text-fg-faint">
                {g.state === "live" ? <Live /> : g.startsAt ? `${formatDayMonth(g.startsAt)}${g.timeKnown ? ` ${formatTime(g.startsAt)}` : ""}${g.round ? ` · ${g.round}. kolo` : ""}` : ""}
              </span>
              {(["home", "away"] as const).map((side) => (
                <span key={side} className="flex items-center gap-2 text-[13px] leading-5">
                  <Logo src={g[side].logo} size={20} />
                  <span className={cx("min-w-0 flex-1 truncate", won(g, side) && "font-bold")}>{short(g[side].name)}</span>
                  <span className={cx("scoreboard", won(g, side) ? "font-bold text-[var(--wa)]" : "text-fg-muted")}>{side === "home" ? g.homeScore : g.awayScore}</span>
                </span>
              ))}
            </GameLink>
          </li>
        ))}
      </ul>
    );
  }

  return byDay(games).map(([day, list]) => (
    <section key={day} className={design === "kartice" ? "px-3 pt-3 last:pb-3" : undefined}>
      <DayHeading design={design} day={day} />
      {design === "kartice" ? (
        <ul className="grid gap-2 min-[560px]:grid-cols-2">
          {list.map((g) => (
            <li key={g.key}>
              <Card game={g} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className={design === "semafor" ? "divide-y divide-white/10" : "divide-y divide-line"}>
          {list.map((g) => (
            <li key={g.key}>{design === "semafor" ? <ScoreboardRow game={g} /> : design === "minimal" ? <MinimalRow game={g} /> : <ListRow game={g} />}</li>
          ))}
        </ul>
      )}
    </section>
  ));
}

function DayHeading({ design, day }: { design: WidgetOptions["design"]; day: string }) {
  const label = day === "live" ? <Live /> : dayLabel(day);
  if (design === "kartice") return <h2 className="mb-2 px-1 text-[12px] font-bold uppercase tracking-[0.08em] text-fg-muted">{label}</h2>;
  if (design === "semafor") return <h2 className="bg-white/[0.04] px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--wa)]">{label}</h2>;
  if (design === "minimal") return <h2 className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-faint">{label}</h2>;
  return <h2 className="flex items-center gap-2 bg-panel-2 px-4 py-1.5 text-[12px] font-semibold text-fg-muted">{label}</h2>;
}

function ListRow({ game: g }: { game: WidgetGame }) {
  return (
    <GameLink game={g} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-panel-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {(["home", "away"] as const).map((side) => (
          <span key={side} className="flex min-w-0 items-center gap-2 text-[14px] leading-5">
            <Logo src={g[side].logo} size={22} />
            <span className={cx("truncate", won(g, side) && "font-semibold")} title={g[side].name}>{short(g[side].name)}</span>
          </span>
        ))}
        {g.state === "scheduled" && metaOf(g) && <span className="truncate pl-[30px] text-[11px] text-fg-faint">{metaOf(g)}</span>}
      </div>
      {g.state === "scheduled" && <span className="scoreboard shrink-0 text-[15px] font-semibold">{kickoff(g) ?? "—"}</span>}
      {scored(g) && (
        <div className={cx("scoreboard flex shrink-0 flex-col items-end gap-1.5 text-[15px] leading-5", g.state === "live" && "text-crest")}>
          {(["home", "away"] as const).map((side) => (
            <span key={side} className={cx("flex items-center gap-1.5", won(g, side) ? "font-bold" : g.state !== "live" && "text-fg-muted")}>
              {side === "home" ? g.homeScore : g.awayScore}
              <span aria-hidden="true" className={cx("size-0 border-y-[4px] border-r-[5px] border-y-transparent", won(g, side) ? "border-r-[var(--wa)]" : "border-r-transparent")} />
            </span>
          ))}
        </div>
      )}
    </GameLink>
  );
}

function Card({ game: g }: { game: WidgetGame }) {
  const team = (side: "home" | "away") => (
    <span className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
      <Logo src={g[side].logo} size={44} />
      <span className={cx("line-clamp-2 text-[13px] leading-tight", won(g, side) ? "font-bold" : "text-fg-muted")}>{short(g[side].name)}</span>
    </span>
  );
  return (
    <GameLink game={g} className="flex flex-col gap-2 rounded-xl border border-line bg-panel px-3 pb-3 pt-2.5 shadow-panel transition-colors hover:border-[var(--wa)]">
      <span className="flex items-center justify-between gap-2 text-[11px] font-semibold text-fg-faint">
        {g.state === "live" ? <Live /> : <span>{kickoff(g) ?? ""}</span>}
        {g.state === "finished" ? <span className="uppercase tracking-[0.08em]">Kraj</span> : g.round ? <span>{g.round}. kolo</span> : null}
      </span>
      <span className="flex items-start gap-2">
        {team("home")}
        {g.state === "scheduled" ? (
          <span className="flex shrink-0 flex-col items-center gap-0.5 pt-2.5">
            <span className="scoreboard text-[22px] font-bold leading-none tracking-[-0.03em]">{kickoff(g) ?? "—"}</span>
            {!g.timeKnown && <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-faint">sat naknadno</span>}
          </span>
        ) : (
          <span className={cx("scoreboard flex shrink-0 items-center gap-1.5 pt-2.5 text-[26px] font-bold leading-none tracking-[-0.03em]", g.state === "live" && "text-crest")}>
            <span className={cx(!won(g, "home") && g.state === "finished" && "text-fg-faint")}>{g.homeScore ?? "–"}</span>
            <span className="text-[18px] text-fg-faint">:</span>
            <span className={cx(!won(g, "away") && g.state === "finished" && "text-fg-faint")}>{g.awayScore ?? "–"}</span>
          </span>
        )}
        {team("away")}
      </span>
      {g.state === "scheduled" && g.hall && <span className="truncate text-center text-[11px] text-fg-faint">{g.hall}</span>}
    </GameLink>
  );
}

function ScoreboardRow({ game: g }: { game: WidgetGame }) {
  return (
    <GameLink game={g} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.04]">
      <span className={cx("w-11 shrink-0 font-mono", g.state === "scheduled" ? "text-[13px] font-bold text-white" : "text-[11px] text-white/45")}>
        {g.state === "live" ? <Live className="text-[10px]" /> : (kickoff(g) ?? (g.state === "scheduled" ? "--:--" : ""))}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {(["home", "away"] as const).map((side) => (
          <span key={side} className="flex min-w-0 items-center gap-2.5">
            <Logo src={g[side].logo} size={22} />
            <span className={cx("min-w-0 flex-1 truncate font-mono text-[13px] uppercase tracking-[0.04em]", won(g, side) ? "font-bold text-white" : "text-white/60")}>{short(g[side].name)}</span>
            {g.state !== "scheduled" && (
              <span
                className={cx(
                  "w-12 rounded bg-white/[0.06] py-0.5 text-center font-mono text-[18px] font-bold tabular-nums leading-6",
                  g.state === "live" ? "text-crest" : won(g, side) ? "text-[var(--wa)]" : "text-white/70",
                )}
              >
                {(side === "home" ? g.homeScore : g.awayScore) ?? "–"}
              </span>
            )}
          </span>
        ))}
        {g.state === "scheduled" && metaOf(g) && <span className="truncate pl-[32px] font-mono text-[10px] uppercase tracking-[0.06em] text-white/45">{metaOf(g)}</span>}
      </div>
    </GameLink>
  );
}

function MinimalRow({ game: g }: { game: WidgetGame }) {
  return (
    <GameLink game={g} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-1.5 text-[13px] transition-colors hover:bg-panel-2">
      <span className={cx("truncate text-right", won(g, "home") ? "font-semibold" : "text-fg-muted")}>{short(g.home.name)}</span>
      <span className={cx("scoreboard whitespace-nowrap px-1 text-center font-semibold", g.state === "live" && "text-crest", g.state === "scheduled" && "text-fg-muted")}>
        {g.state === "scheduled" ? (kickoff(g) ?? "–") : `${g.homeScore ?? "–"}:${g.awayScore ?? "–"}`}
      </span>
      <span className={cx("truncate", won(g, "away") ? "font-semibold" : "text-fg-muted")}>{short(g.away.name)}</span>
    </GameLink>
  );
}

// ───────── Tabela ─────────

function Table({ design, rows, ctx }: { design: WidgetOptions["design"]; rows: Standing[]; ctx: Ctx }) {
  if (design === "semafor-traka") {
    return (
      <div className="px-2 pb-3">
        <Scroller arrowClass="rounded-sm bg-[#2c2b27] text-white/80 hover:text-white">
          {rows.map((r, i) => (
            <li key={r.teamId} className="w-[172px] shrink-0 snap-start">
              <PortalStanding row={r} rank={i + 1} ctx={ctx} />
            </li>
          ))}
        </Scroller>
      </div>
    );
  }
  if (design === "traka") {
    return (
      <ol className="flex snap-x gap-2 overflow-x-auto px-3 py-3 [scrollbar-width:thin]">
        {rows.map((r, i) => (
          <li key={r.teamId} className="flex w-[188px] shrink-0 snap-start items-center gap-2.5 rounded-lg border border-line bg-panel px-3 py-2.5">
            <span className={cx("scoreboard w-6 shrink-0 text-[20px] font-bold", i < 4 ? "text-[var(--wa)]" : "text-fg-faint")}>{i + 1}</span>
            <Logo src={r.logo} size={28} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] font-semibold">{short(r.name)}</span>
              <span className="scoreboard text-[12px] text-fg-muted">{r.won}–{r.lost} · {r.points} b</span>
            </span>
          </li>
        ))}
      </ol>
    );
  }

  if (design === "minimal") {
    return (
      <>
        <ol className="py-1.5">
          {rows.map((r, i) => (
            <li key={r.teamId} className="flex items-center gap-2 px-3 py-1 text-[13px]">
              <span className={cx("scoreboard w-5 text-right font-semibold", i < 4 ? "text-[var(--wa)]" : "text-fg-faint")}>{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate">{short(r.name)}</span>
              <span className="scoreboard text-fg-muted">{r.won}–{r.lost}</span>
              <span className="scoreboard w-7 text-right font-bold">{r.points}</span>
            </li>
          ))}
        </ol>
        <Note design={design} />
      </>
    );
  }

  const dark = design === "semafor" || design === "semafor-mreza";
  const portal = design === "semafor-mreza";
  const card = design === "kartice";
  // Poravnanje odvojeno (text-left i text-right u istoj klasi: pobijedi onaj koji je kasnije u CSS-u)
  const thBase = cx("px-1.5 py-2 text-[11px] font-semibold", dark ? "font-mono uppercase tracking-[0.08em] text-white/40" : "text-fg-faint");
  const th = cx(thBase, "text-right");
  const td = cx("scoreboard px-1.5 py-2 text-right", dark ? "font-mono text-[13px]" : "text-[13px]");
  return (
    <div className={card ? "p-3" : undefined}>
      <div className={card ? "overflow-hidden rounded-xl border border-line bg-panel shadow-panel" : undefined}>
        {/* table-fixed: brojevi u uskim kolonama fiksne širine, sva ostala širina ide nazivu ekipe */}
        <table className="w-full table-fixed border-collapse">
          <thead className={dark ? "border-b border-white/10" : "border-b border-line"}>
            <tr>
              <th className={cx(th, "w-9 pl-3")}>#</th>
              <th className={cx(thBase, "text-left")}>Ekipa</th>
              {/* Uski widget (bočna traka): bez U i +/−, da naziv ekipe stane */}
              <th className={cx(th, "w-8 max-[400px]:hidden")} title="Utakmice">U</th>
              <th className={cx(th, "w-8")} title="Pobjede">P</th>
              <th className={cx(th, "w-8")} title="Porazi">I</th>
              <th className={cx(th, "w-12 max-[400px]:hidden")} title="Koš razlika">+/−</th>
              <th className={cx(th, "w-11 pr-3")} title="Bodovi (pobjeda 2, poraz 1)">B</th>
            </tr>
          </thead>
          <tbody className={dark ? "divide-y divide-white/10" : "divide-y divide-line"}>
            {rows.map((r, i) => (
              <tr key={r.teamId} className={cx(card && i < 4 && "bg-[color-mix(in_srgb,var(--wa)_6%,transparent)]")}>
                <td className={cx(td, "relative pl-3 font-bold", i < 4 ? "text-[var(--wa)]" : dark ? "text-white/40" : "text-fg-faint")}>
                  {i < 4 && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-[var(--wa)]" />}
                  {i + 1}
                </td>
                <td className="overflow-hidden px-1.5 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <Logo src={r.logo} size={card ? 26 : 20} />
                    <span className={cx("truncate", portal ? "text-[14px] font-bold uppercase tracking-[0.02em]" : dark ? "font-mono text-[13px] uppercase tracking-[0.04em]" : "text-[14px]", card && "font-semibold")} title={r.name}>
                      {short(r.name)}
                    </span>
                  </span>
                </td>
                <td className={cx(td, "max-[400px]:hidden", dark ? "text-white/60" : "text-fg-muted")}>{r.played}</td>
                <td className={td}>{r.won}</td>
                <td className={td}>{r.lost}</td>
                <td className={cx(td, "max-[400px]:hidden", dark ? "text-white/60" : "text-fg-muted")}>{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
                <td className={cx(td, "pr-3 text-[14px] font-bold")}>{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note design={design} />
    </div>
  );
}

function Note({ design }: { design: WidgetOptions["design"] }) {
  return (
    <p className={cx("px-4 py-2.5 text-[11px] leading-relaxed", design === "semafor" ? "text-white/40" : "text-fg-faint", design === "kartice" && "px-1")}>
      Pobjeda 2 boda, poraz 1. Kod istog broja bodova odlučuju međusobne utakmice.
    </p>
  );
}

// ───────── Semafor traka / mreža (tamne kartice sa zlatnim naglaskom, kao semafor na portalu) ─────────

/** Kartica utakmice: liga i stanje, dvije uokvirene ekipe (grb, oznaka, rezultat), datum i "Detalji" (FIBA box score) */
function PortalCard({ game: g, ctx }: { game: WidgetGame; ctx: Ctx }) {
  const status =
    // Sat koji još nije objavljen: zaglavlje ostaje kratko (naziv lige se ne odsijeca), kolo je u donjoj traci
    g.state === "live" ? <Live className="text-[10.5px]" /> : g.state === "finished" ? "Kraj" : kickoff(g);
  const footer = g.state === "scheduled" ? [g.round ? `${g.round}. kolo` : null, g.hall].filter(Boolean).join(" · ") : null;
  return (
    <GameLink game={g} className="group flex h-full flex-col overflow-hidden rounded-[3px] bg-[#2c2b27] transition-colors hover:bg-[#33322d]">
      <span className="flex items-center justify-between gap-2 px-2.5 pb-1.5 pt-2 text-[10.5px] font-bold uppercase tracking-[0.04em] text-white/90">
        <span className="truncate">{ctx.tag}</span>
        <span className="shrink-0">{status}</span>
      </span>
      <span className="flex flex-col gap-1.5 px-2.5 pb-2.5">
        {(["home", "away"] as const).map((side) => (
          <span key={side} className="flex items-center gap-2 border-[1.5px] border-white/85 px-2 py-[5px]" title={g[side].name}>
            <Logo src={g[side].logo} size={22} />
            <span className="min-w-0 flex-1 text-[17px] font-extrabold leading-6 tracking-[0.05em] text-[#c3cffc]">{ctx.codes[g[side].name] ?? short(g[side].name).slice(0, 3).toUpperCase()}</span>
            {g.state !== "scheduled" && (
              <span className={cx("text-[17px] font-extrabold tabular-nums leading-6", g.state === "live" ? "text-crest" : won(g, side) ? "text-white" : "text-white/70")}>
                {side === "home" ? g.homeScore : g.awayScore}
              </span>
            )}
          </span>
        ))}
      </span>
      <span className="mt-auto flex items-center justify-between gap-2 bg-[#3b3a35] px-2.5 py-1.5 text-[11px] font-bold">
        <span className="shrink-0">{g.startsAt ? fullDate(g.startsAt) : ""}</span>
        {g.url ? (
          <span className="shrink-0 uppercase tracking-[0.04em] group-hover:text-[var(--wa)]">Detalji ›</span>
        ) : (
          footer && <span className="truncate text-white/70">{footer}</span>
        )}
      </span>
    </GameLink>
  );
}

/** Kartica tabele u traci: mjesto i bodovi, ekipa (grb, oznaka, pobjede–porazi), puni naziv */
function PortalStanding({ row: r, rank, ctx }: { row: Standing; rank: number; ctx: Ctx }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[3px] bg-[#2c2b27]">
      <span className="flex items-center justify-between gap-2 px-2.5 pb-1.5 pt-2 text-[10.5px] font-bold uppercase tracking-[0.04em] text-white/90">
        <span className={rank <= 4 ? "text-[var(--wa)]" : undefined}>{rank}. mjesto</span>
        <span>{r.points} bod.</span>
      </span>
      <span className="px-2.5 pb-2.5">
        <span className={cx("flex items-center gap-2 border-[1.5px] px-2 py-[5px]", rank <= 4 ? "border-[var(--wa)]" : "border-white/85")} title={r.name}>
          <Logo src={r.logo} size={22} />
          <span className="min-w-0 flex-1 text-[17px] font-extrabold leading-6 tracking-[0.05em] text-[#c3cffc]">{ctx.codes[r.name]}</span>
          <span className="text-[15px] font-extrabold tabular-nums leading-6">{r.won}–{r.lost}</span>
        </span>
      </span>
      <span className="mt-auto truncate bg-[#3b3a35] px-2.5 py-1.5 text-[11px] font-bold">{short(r.name)}</span>
    </div>
  );
}
