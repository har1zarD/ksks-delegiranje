import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Shield } from "lucide-react";
import { getWidgetGames } from "@/lib/data/fiba";
import { feedState, fibaGameUrl } from "@/lib/fiba";
import { fibaStandings } from "@/lib/fiba-stats";
import { dayKey, formatDayHeading, formatTime } from "@/lib/format";
import { AutoRefresh } from "@/components/auto-refresh";
import { CompetitionLogo } from "@/components/competition-logo";
import { cx, Status } from "@/components/ui";
import { WIDGET_THEMES, WIDGET_VIEWS, widgetLeague, widgetPath, widgetTheme, widgetView, type WidgetView } from "@/lib/widgets";

// Javni widget za ugradnju (iframe) na druge stranice: bez prijave (proxy ga preskače), smije u iframe s bilo kog sajta
// (frame-ancestors u next.config.ts). Podaci samo s FIBA LiveStats, koji je ionako javan.

type Props = { params: Promise<{ liga: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const league = widgetLeague((await params).liga);
  return { title: league ? `${league.name} — KSKS` : "Widget — KSKS", robots: { index: false, follow: false } };
}

export default function WidgetPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-panel" />}>
      <Widget {...props} />
    </Suspense>
  );
}

type Games = Awaited<ReturnType<typeof getWidgetGames>>;
type Game = Games[number];

const stateOf = (g: Game) => feedState(g.status, g.live, g.starts_at);
const time = (g: Game) => (g.starts_at ? Date.parse(g.starts_at) : 0);

async function Widget({ params, searchParams }: Props) {
  const [{ liga }, sp] = await Promise.all([params, searchParams]);
  const league = widgetLeague(liga);
  const view = widgetView(sp.prikaz);
  const theme = widgetTheme(sp.tema);
  const scheme = WIDGET_THEMES.find((t) => t.key === theme)!.scheme;

  if (!league) {
    return (
      <div style={{ colorScheme: scheme }} className="grid min-h-dvh place-items-center bg-panel p-6 text-center text-[14px] text-fg-muted">
        Widget ne postoji.
      </div>
    );
  }

  const games = await getWidgetGames(league.category);
  // Jedno kolo = pola ekipa lige; prikazuju se dva kola
  const teams = new Set(games.flatMap((g) => [g.home_name, g.away_name])).size;
  const perView = Math.max(4, 2 * Math.floor(teams / 2));

  return (
    <div style={{ colorScheme: scheme }} className="flex min-h-dvh flex-col bg-panel text-fg">
      <AutoRefresh seconds={60} />
      <header className="flex items-center gap-2.5 border-b border-line px-4 pb-3 pt-3.5">
        <CompetitionLogo name={league.name} size={36} />
        <h1 className="min-w-0 truncate text-[16px] font-semibold leading-tight tracking-[-0.02em]">{league.name}</h1>
      </header>
      <nav className="flex gap-0.5 border-b border-line bg-panel-2 p-1" aria-label="Prikaz">
        {WIDGET_VIEWS.map((v) => (
          <Link
            key={v.key}
            href={widgetPath(league.slug, v.key, theme)}
            aria-current={v.key === view ? "page" : undefined}
            className={cx(
              "flex-1 rounded-md py-1.5 text-center text-[13px] font-semibold transition-colors",
              v.key === view ? "bg-panel text-fg shadow-segment" : "text-fg-muted hover:text-fg",
            )}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      <main className="flex-1">
        <Content view={view} games={games} perView={perView} />
      </main>
      <footer className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-[11px] text-fg-faint">
        <span>Izvor: FIBA LiveStats</span>
        <span className="font-medium">Košarkaški savez Kantona Sarajevo</span>
      </footer>
    </div>
  );
}

function Content({ view, games, perView }: { view: WidgetView; games: Games; perView: number }) {
  if (view === "tabela") return <Table games={games} />;

  if (view === "raspored") {
    const upcoming = games.filter((g) => stateOf(g) === "scheduled").sort((a, b) => time(a) - time(b)).slice(0, perView);
    return upcoming.length ? <Days games={upcoming} /> : <Empty>Naredne utakmice još nisu objavljene.</Empty>;
  }

  const live = games.filter((g) => stateOf(g) === "live").sort((a, b) => time(a) - time(b));
  const finished = games.filter((g) => stateOf(g) === "finished").sort((a, b) => time(b) - time(a)).slice(0, perView);
  if (!live.length && !finished.length) return <Empty>Još nema odigranih utakmica.</Empty>;
  return (
    <>
      {live.length > 0 && <Days games={live} live />}
      <Days games={finished} />
    </>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-10 text-center text-[14px] text-fg-muted">{children}</p>;
}

/** Utakmice po danu (sarajevsko vrijeme), redom kojim su date */
function Days({ games, live }: { games: Games; live?: boolean }) {
  const days = new Map<string, Games>();
  for (const g of games) {
    const day = g.starts_at ? dayKey(g.starts_at) : "";
    days.set(day, [...(days.get(day) ?? []), g]);
  }
  return [...days].map(([day, list]) => (
    <section key={`${live ? "live" : ""}${day}`}>
      <h2 className="flex items-center gap-2 bg-panel-2 px-4 py-1.5 text-[12px] font-semibold text-fg-muted">
        {live ? <Status tone="crest" pulse>Uživo</Status> : day ? formatDayHeading(day) : "Bez termina"}
      </h2>
      <ul className="divide-y divide-line">
        {list.map((g) => (
          <li key={g.id}>
            <GameRow game={g} />
          </li>
        ))}
      </ul>
    </section>
  ));
}

function GameRow({ game: g }: { game: Game }) {
  const state = stateOf(g);
  const scored = state !== "scheduled" && g.home_score != null && g.away_score != null;
  const homeWon = state === "finished" && scored && g.home_score! > g.away_score!;
  const awayWon = state === "finished" && scored && g.away_score! > g.home_score!;
  return (
    <a href={fibaGameUrl(g.id)} target="_blank" rel="noopener" className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-panel-2" title="Statistika utakmice na FIBA LiveStats">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Team name={g.home_name} logo={g.home_logo} strong={homeWon} />
        <Team name={g.away_name} logo={g.away_logo} strong={awayWon} />
      </div>
      {scored ? (
        <div className={cx("scoreboard flex shrink-0 flex-col items-end gap-1.5 text-[15px] leading-5", state === "live" && "text-crest")}>
          <span className={cx(homeWon ? "font-bold" : "text-fg-muted")}>{g.home_score}</span>
          <span className={cx(awayWon ? "font-bold" : "text-fg-muted")}>{g.away_score}</span>
        </div>
      ) : (
        g.starts_at && <span className="scoreboard shrink-0 text-[14px] font-semibold text-fg-muted">{formatTime(g.starts_at)}</span>
      )}
    </a>
  );
}

function Team({ name, logo, strong }: { name: string; logo: string | null; strong?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-[14px] leading-5">
      <Logo src={logo} />
      <span className={cx("truncate", strong && "font-semibold")} title={name}>{name}</span>
    </span>
  );
}

function Logo({ src }: { src: string | null }) {
  return (
    <span aria-hidden="true" className="inline-flex size-5 shrink-0 items-center justify-center">
      {src ? <Image src={src} alt="" width={20} height={20} unoptimized className="size-full object-contain" /> : <Shield className="size-4 text-fg-faint" strokeWidth={1.5} />}
    </span>
  );
}

function Table({ games }: { games: Games }) {
  const groups = fibaStandings(games.map((g) => ({ ...g, finished: stateOf(g) === "finished" })));
  if (groups.length === 0) return <Empty>Još nema odigranih utakmica.</Empty>;
  const logos: Record<string, string | null> = {};
  for (const g of games) {
    logos[g.home_name] ??= g.home_logo;
    logos[g.away_name] ??= g.away_logo;
  }
  const th = "px-1.5 py-2 text-right text-[11px] font-semibold text-fg-faint";
  const td = "scoreboard px-1.5 py-2 text-right text-[13px]";
  return (
    <>
      {groups.map((rows, i) => (
        <section key={i}>
          {groups.length > 1 && <h2 className="bg-panel-2 px-4 py-1.5 text-[12px] font-semibold text-fg-muted">Grupa {i + 1}</h2>}
          <table className="w-full border-collapse">
            <thead className="border-b border-line">
              <tr>
                <th className={cx(th, "w-8 pl-4")}>#</th>
                <th className={cx(th, "text-left")}>Ekipa</th>
                <th className={th} title="Utakmice">U</th>
                <th className={th} title="Pobjede">P</th>
                <th className={th} title="Porazi">I</th>
                <th className={th} title="Koš razlika">+/−</th>
                <th className={cx(th, "pr-4")} title="Bodovi (pobjeda 2, poraz 1)">B</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, rank) => (
                <tr key={r.teamId}>
                  <td className={cx(td, "pl-4 font-semibold text-fg-muted")}>{rank + 1}</td>
                  <td className="max-w-0 px-1.5 py-2">
                    <Team name={r.name} logo={logos[r.name] ?? null} />
                  </td>
                  <td className={cx(td, "text-fg-muted")}>{r.played}</td>
                  <td className={td}>{r.won}</td>
                  <td className={td}>{r.lost}</td>
                  <td className={cx(td, "text-fg-muted")}>{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
                  <td className={cx(td, "pr-4 font-bold")}>{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p className="px-4 py-2.5 text-[11px] leading-relaxed text-fg-faint">Pobjeda 2 boda, poraz 1. Tabela je iz utakmica odigranih na FIBA LiveStats.</p>
    </>
  );
}
