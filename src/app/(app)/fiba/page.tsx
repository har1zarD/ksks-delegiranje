import { Suspense } from "react";
import Link from "next/link";
import { BarChart3, ChevronRight, CircleSlash, Hash, Radio, Shield, Trophy, X } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getFibaCompetitions, getFibaGames, getFibaSeason, getFibaTeamGames, getYouthGroups, type FibaGameRow } from "@/lib/data/fiba";
import { FIBA_CATEGORIES, feedState, fibaCategoryLabel } from "@/lib/fiba";
import { avg, fibaStandings, fmt1, matchFibaTeamNames, seasonOf, seasonsOf, type FibaStandingRow } from "@/lib/fiba-stats";
import { dayKey, formatDayHeading, matchNo, slug } from "@/lib/format";
import { LEAGUE_FIBA_CATEGORIES, leagueRound } from "@/lib/league-fiba";
import { pageParam, pageRange, paginateDays } from "@/lib/paginate";
import { MatchLine, type MatchSummary } from "@/components/match-line";
import { Bone, MatchRowsSkeleton, SectionTitleSkeleton, SegmentsSkeleton, Skeleton, StandingsSkeleton, times } from "@/components/skeleton";
import { ClubLogo } from "@/components/team-name";
import { FilterContent, FilterLink, FilterNavProvider, FilterSegment, FilterSegments, FilterSelect } from "@/components/filter-nav";
import { CARD, cx, Empty, PageHeader, Rows, SectionTitle, Status } from "@/components/ui";
import { AddFibaGame } from "./add-game";
import { FibaStandings } from "./standings";
import { Leaders, PlayersTable, seasonPlayer, teamAverages, TeamStatsTable } from "./stats-view";
import { SyncFibaButton } from "./sync-button";
import { BigStat, FormDots, Pager, teamHref } from "./ui";

export const metadata = { title: "FIBA uživo — KSKS" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const VIEWS = [
  { key: undefined, label: "Utakmice" },
  { key: "tabela", label: "Tabela" },
  { key: "statistika", label: "Statistika" },
  { key: "igraci", label: "Igrači" },
] as const;

type View = (typeof VIEWS)[number]["key"];

export default function FibaPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader icon={<Radio />} title="FIBA uživo" subtitle="Premijer liga BiH, A1 liga i omladinska liga KS na FIBA LiveStats: rezultati uživo, tabela, box score, lideri i statistika igrača.">
        <SyncFibaButton />
      </PageHeader>
      <Suspense fallback={<FibaSkeleton />}>
        <Fiba searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** FIBA utakmica kao naša u listi (MatchLine) */
function fibaSummary(g: FibaGameRow, withCategory: boolean): MatchSummary {
  return {
    starts_at: g.starts_at ?? "",
    round: null,
    home_score: g.home_score,
    away_score: g.away_score,
    competition: withCategory ? { name: fibaCategoryLabel(g.category), short_name: null } : null,
    home: { name: g.home_name, club: { logo_url: g.home_logo } },
    away: { name: g.away_name, club: { logo_url: g.away_logo } },
    hall: null,
  };
}

type Games = Awaited<ReturnType<typeof getFibaGames>>;
type Href = (p: Record<string, string | number | null | undefined>) => string;

const DAY = 24 * 60 * 60 * 1000;
const time = (g: FibaGameRow) => (g.starts_at ? Date.parse(g.starts_at) : 0);
const stateOf = (g: FibaGameRow) => feedState(g.status, g.live, g.starts_at);
/** Zakazana, a prošao je dan od termina bez rezultata: nije odigrana ili nije vođena na FIBA LiveStats */
const isStale = (g: FibaGameRow) => stateOf(g) === "scheduled" && g.starts_at != null && Date.now() - Date.parse(g.starts_at) > DAY;
const plays = (g: FibaGameRow, team: string) => g.home_name === team || g.away_name === team;

async function Fiba({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const view: View = VIEWS.find((v) => v.key === sp.prikaz)?.key;
  const all = await getFibaGames();
  const categories = FIBA_CATEGORIES.filter((c) => all.some((g) => g.category === c.key));
  // Tabela i statistika su uvijek za jednu kategoriju (prva ako nije izabrana)
  const selected = categories.find((c) => c.key === sp.kategorija)?.key ?? (view ? categories[0]?.key : undefined) ?? null;
  // Kategorija je po sezoni (najnovija ako nije izabrana)
  const inCategory = selected ? all.filter((g) => g.category === selected) : [];
  const seasons = seasonsOf(inCategory);
  const season = seasons.find((s) => s === sp.sezona) ?? seasons[0] ?? null;
  const inSeason = inCategory.filter((g) => !g.starts_at || seasonOf(g.starts_at) === season);

  // Ekipe kategorije u sezoni (filter "Ekipa"), s brojem utakmica
  const teamCounts = new Map<string, number>();
  for (const g of inSeason) for (const t of [g.home_name, g.away_name]) teamCounts.set(t, (teamCounts.get(t) ?? 0) + 1);
  const teams = [...teamCounts].sort(([a], [b]) => a.localeCompare(b, "bs"));
  const team = teams.find(([name]) => slug(name) === sp.ekipa)?.[0] ?? null;

  // Kolo (samo lige saveza s rasporedom: A2 jug, A1 žene)
  const leagueId = selected ? LEAGUE_FIBA_CATEGORIES[selected] : undefined;
  const roundOf = (g: FibaGameRow) => (leagueId && g.starts_at ? leagueRound(leagueId, g.home_name, g.away_name, g.starts_at) : null);
  const roundCounts = new Map<number, number>();
  for (const g of inSeason) {
    const r = roundOf(g);
    if (r != null && (!team || plays(g, team))) roundCounts.set(r, (roundCounts.get(r) ?? 0) + 1);
  }
  const rounds = [...roundCounts].sort(([a], [b]) => a - b);
  const round = rounds.find(([r]) => String(r) === sp.kolo)?.[0] ?? null;

  // Filteri ostaju pri promjeni prikaza; nova kategorija ih briše (ekipe i kola su drugi)
  const keep = { ekipa: team ? slug(team) : null, kolo: round, sezona: sp.sezona && season ? season : null };
  const href = (p: { prikaz?: string; kategorija?: string | null } & Record<string, string | number | null | undefined>) => {
    const q = new URLSearchParams();
    const v = "prikaz" in p ? p.prikaz : view;
    const k = "kategorija" in p ? p.kategorija : selected;
    if (v) q.set("prikaz", v);
    if (k) q.set("kategorija", k);
    const params = { ...(k === selected ? keep : {}), ...p };
    for (const [key, value] of Object.entries(params)) {
      if (key !== "prikaz" && key !== "kategorija" && value != null && value !== "" && !(key === "strana" && value === 1)) q.set(key, String(value));
    }
    const s = q.toString();
    return `/fiba${s ? `?${s}` : ""}`;
  };
  const filtered = Boolean(team || round);

  return (
    <FilterNavProvider>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <FilterSegments>
            {VIEWS.map((v) => (
              <FilterSegment key={v.label} href={href({ prikaz: v.key, kategorija: v.key || sp.kategorija ? selected : null })} active={view === v.key}>
                {v.label}
              </FilterSegment>
            ))}
          </FilterSegments>
          <FilterSegments>
            {!view && (
              <FilterSegment href={href({ kategorija: null })} active={!selected}>
                Sve
              </FilterSegment>
            )}
            {categories.map((c) => (
              <FilterSegment key={c.key} href={href({ kategorija: c.key, sezona: null })} active={selected === c.key}>
                {c.label}
              </FilterSegment>
            ))}
          </FilterSegments>
          {selected && (
            <div className="flex flex-wrap items-center gap-2">
              {teams.length > 0 && (
                <FilterSelect
                  param="ekipa"
                  value={team ? slug(team) : ""}
                  label="Ekipa"
                  icon={<Shield aria-hidden="true" />}
                  options={[
                    { value: "", label: "Sve ekipe", href: href({ ekipa: null, kolo: null, strana: null }) },
                    ...teams.map(([name, count]) => ({ value: slug(name), label: name, hint: String(count), href: href({ ekipa: slug(name), kolo: null, strana: null }) })),
                  ]}
                />
              )}
              {!view && rounds.length > 0 && (
                <FilterSelect
                  param="kolo"
                  value={round != null ? String(round) : ""}
                  label="Kolo"
                  icon={<Hash aria-hidden="true" />}
                  options={[
                    { value: "", label: "Sva kola", href: href({ kolo: null, strana: null }) },
                    ...rounds.map(([r, count]) => ({ value: String(r), label: `${r}. kolo`, hint: String(count), href: href({ kolo: r, strana: null }) })),
                  ]}
                />
              )}
              {seasons.length > 1 &&
                seasons.map((s) => (
                  <FilterLink
                    key={s}
                    href={href({ sezona: s === seasons[0] ? null : s, ekipa: null, kolo: null, strana: null })}
                    className={cx(
                      "inline-flex h-9 items-center rounded-md border px-2.5 text-[13px] font-semibold transition-colors sm:h-8",
                      season === s ? "border-fg bg-fg text-bg" : "border-line bg-panel text-fg-muted hover:border-line-hover hover:text-fg",
                    )}
                  >
                    Sezona {s}
                  </FilterLink>
                ))}
              {filtered && (
                <FilterLink href={href({ ekipa: null, kolo: null, strana: null })} className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-[13px] font-semibold text-fg-muted transition-colors hover:text-fg sm:h-8">
                  <X className="size-3.5" aria-hidden="true" /> Poništi filtere
                </FilterLink>
              )}
            </div>
          )}
        </div>

        <FilterContent fallback={<ContentSkeleton view={view} />}>
          {!view ? (
            <GamesView
              all={selected ? inSeason : all}
              selected={selected}
              season={season}
              team={team}
              round={round}
              roundOf={roundOf}
              sp={sp}
              href={href}
            />
          ) : !selected || !season ? (
            <Empty icon={<Trophy />}>Još nema utakmica.</Empty>
          ) : view === "tabela" ? (
            <Table games={inSeason} category={selected} season={season} team={team} />
          ) : (
            <Stats view={view} category={selected} season={season} games={inSeason} team={team} sp={sp} href={(p) => href({ sezona: sp.sezona ? season : null, ...p })} />
          )}
        </FilterContent>
      </div>
    </FilterNavProvider>
  );
}

/** Grupisanje po danu (sarajevsko vrijeme), redom kojim su utakmice date */
function byDay<T extends FibaGameRow>(games: T[]) {
  const days = new Map<string, T[]>();
  for (const g of games) {
    const day = g.starts_at ? dayKey(g.starts_at) : "";
    days.set(day, [...(days.get(day) ?? []), g]);
  }
  return [...days];
}

/** Logo po nazivu ekipe iz utakmica kategorije */
function logosOf(games: Games) {
  const logos: Record<string, string | null> = {};
  for (const g of games) {
    logos[g.home_name] ??= g.home_logo;
    logos[g.away_name] ??= g.away_logo;
  }
  return logos;
}

/**
 * Tabela kategorije po grupama. Omladinska liga: prave grupe iz naše baze (FIBA feed zna samo trenutni krug, pa se
 * inače pogrešno dijeli na male lažne grupe). Naziv i redoslijed grupe iz naše baze (po najviše zajedničkih ekipa s
 * FIBA grupom); seniorske kategorije nemaju naše grupe pa ostaju po broju ekipa (jedina tabela).
 */
async function categoryStandings(category: string, games: Games) {
  const ourGroups = await getYouthGroups(category);
  const hintTeams = matchFibaTeamNames(ourGroups.map((g) => g.teams.map((t) => t.name)), games.flatMap((g) => [g.home_name, g.away_name]));
  const groups = fibaStandings(games.map((g) => ({ ...g, finished: stateOf(g) === "finished" })), hintTeams);
  // Logo ekipe koja još nema FIBA utakmicu (nije u logosOf) dolazi direktno iz kluba u našoj bazi
  const ourLogos = Object.fromEntries(ourGroups.flatMap((g) => g.teams.map((t) => [t.name, t.logo])));
  const logos = { ...ourLogos, ...logosOf(games) };
  const indexOf = (teamNames: string[]) => {
    let best = -1;
    let bestCount = 0;
    hintTeams.forEach((hint, gi) => {
      const count = hint.filter((n) => teamNames.includes(n)).length;
      if (count > bestCount) { bestCount = count; best = gi; }
    });
    return best;
  };
  const ordered = groups
    .map((rows) => ({ rows, index: indexOf(rows.map((r) => r.name)) }))
    .sort((a, b) => (a.index === -1 ? Infinity : a.index) - (b.index === -1 ? Infinity : b.index))
    .map(({ rows, index }, i) => ({ rows, label: groups.length > 1 ? (ourGroups[index]?.label ?? `Grupa ${i + 1}`) : null }));
  return { groups: ordered, logos };
}

async function GamesView({ all, selected, season, team, round, roundOf, sp, href }: {
  all: Games;
  selected: string | null;
  season: string | null;
  team: string | null;
  round: number | null;
  roundOf: (g: FibaGameRow) => number | null;
  sp: Record<string, string | string[] | undefined>;
  href: Href;
}) {
  const [user, competitions, teamGames, standings] = await Promise.all([
    getCurrentUser(),
    getFibaCompetitions(),
    getFibaTeamGames(),
    selected ? categoryStandings(selected, all) : null,
  ]);
  const games = all.filter((g) => (!team || plays(g, team)) && (round == null || roundOf(g) === round));
  const live = games.filter((g) => stateOf(g) === "live");
  const scheduled = games.filter((g) => stateOf(g) === "scheduled" && !isStale(g)).sort((a, b) => time(a) - time(b));
  const stale = games.filter(isStale).sort((a, b) => time(b) - time(a));
  const finished = games.filter((g) => stateOf(g) === "finished").sort((a, b) => time(b) - time(a));

  // Sve kategorije zajedno idu po stranicama; jedna kategorija (sezona) se prikazuje cijela
  const pages = selected ? [byDay(finished)] : paginateDays(byDay(finished));
  const page = pageParam(sp.strana, pages.length);

  const row = (g: Games[number], badge?: React.ReactNode) => {
    const [home, away] = teamGames.get(g.id) ?? [];
    const periods = home && away ? home.periods.map((h, i) => ({ period: i + 1, home_points: h, away_points: away.periods[i] ?? 0 })) : undefined;
    const r = roundOf(g);
    const meta = [
      r != null && `${r}. kolo`,
      g.match && [matchNo(g.match.number), g.match.competition?.short_name ?? g.match.competition?.name].filter(Boolean).join(", "),
      g.score_source === "app" && "rezultat iz aplikacije, bez FIBA statistike",
    ].filter(Boolean);
    return (
      <li key={g.id}>
        <Link href={`/fiba/${g.id}`} className="-mx-4 flex px-4 py-3.5 transition-colors hover:bg-panel-2 sm:-mx-6 sm:px-6">
          <MatchLine
            match={fibaSummary(g, !selected)}
            hideDate={!g.starts_at}
            showScore
            periods={periods}
            badge={badge}
            meta={meta.length > 0 && <span className="text-fg-muted">{meta.join(" · ")}</span>}
          />
        </Link>
      </li>
    );
  };

  const days = (list: [string, Games][]) =>
    list.map(([day, items]) => (
      <div key={day} className="flex flex-col gap-2">
        <h3 className="text-[14px] font-semibold text-fg-muted">{day ? formatDayHeading(day) : "Bez termina"}</h3>
        <Rows>{items.map((g) => row(g))}</Rows>
      </div>
    ));

  const group = team ? standings?.groups.find((x) => x.rows.some((r) => r.teamId === team)) : undefined;
  const teamRow = group?.rows.find((r) => r.teamId === team);

  return (
    <div className="flex flex-col gap-10">
      {user.role === "admin" && <AddFibaGame competitions={competitions} />}
      {selected && team ? (
        <TeamHeader
          name={team}
          logo={standings?.logos[team] ?? null}
          category={selected}
          season={season}
          row={teamRow}
          place={group && teamRow ? { rank: group.rows.indexOf(teamRow) + 1, of: group.rows.length, label: group.label } : null}
          remaining={scheduled.length}
        />
      ) : (
        selected && !round && <Overview finished={all.filter((g) => stateOf(g) === "finished")} scheduled={all.filter((g) => stateOf(g) === "scheduled" && !isStale(g)).length} />
      )}
      {games.length === 0 && (
        <Empty icon={<Radio />}>
          {team || round != null
            ? "Nema utakmica za izabrane filtere."
            : "Još nema utakmica. Spisak se puni sam čim FIBA objavi utakmice takmičenja; admin može dodati utakmicu FIBA linkom."}
        </Empty>
      )}
      {live.length > 0 && (
        <section>
          <SectionTitle count={live.length}>Uživo</SectionTitle>
          <Rows>{live.map((g) => row(g, <Status tone="crest" pulse>Uživo</Status>))}</Rows>
        </section>
      )}
      {scheduled.length > 0 && (
        <section>
          <SectionTitle count={scheduled.length}>Raspored</SectionTitle>
          <div className="flex flex-col gap-6">{days(byDay(scheduled))}</div>
        </section>
      )}
      {finished.length > 0 && (
        <section className="flex flex-col gap-6">
          <SectionTitle count={finished.length}>Rezultati</SectionTitle>
          <div className="-mt-3 flex flex-col gap-6">{days(pages[page - 1] ?? [])}</div>
          {!selected && (
            <Pager pages={pages.map((p) => { const dated = p.filter(([d]) => d); return dated.length ? pageRange(dated) : null; })} page={page} href={(n) => href({ strana: n })} label="Stranice rezultata" />
          )}
        </section>
      )}
      {stale.length > 0 && (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-[14px] font-semibold text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
            <CircleSlash className="size-4" aria-hidden="true" />
            Bez rezultata ({stale.length})
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden="true" />
          </summary>
          <p className="mt-2 text-[13px] leading-relaxed text-fg-faint">Termin je prošao, a FIBA LiveStats nema rezultat: utakmica nije odigrana ili nije vođena na LiveStats.</p>
          <div className="mt-4">
            <Rows>{stale.map((g) => row(g))}</Rows>
          </div>
        </details>
      )}
    </div>
  );
}

/** Pregled kategorije: odigrano, raspored, koševi po utakmici i najveća pobjeda */
function Overview({ finished, scheduled }: { finished: Games; scheduled: number }) {
  if (finished.length === 0) return null;
  const scored = finished.filter((g) => g.home_score != null && g.away_score != null);
  const points = scored.reduce((s, g) => s + g.home_score! + g.away_score!, 0);
  const biggest = scored.reduce<Games[number] | null>((best, g) => (!best || Math.abs(g.home_score! - g.away_score!) > Math.abs(best.home_score! - best.away_score!) ? g : best), null);
  return (
    <dl className={cx(CARD, "grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4 [&>div]:bg-panel")}>
      <BigStat label="Odigrano" value={finished.length} />
      <BigStat label="U rasporedu" value={scheduled} />
      <BigStat label="Koševa po utakmici" value={scored.length ? fmt1(avg(points, scored.length)) : "—"} />
      <BigStat
        label="Najveća razlika"
        value={biggest ? `+${Math.abs(biggest.home_score! - biggest.away_score!)}` : "—"}
        sub={biggest && <span className="block truncate" title={`${biggest.home_name} – ${biggest.away_name}`}>{biggest.home_score}:{biggest.away_score}, {biggest.home_score! > biggest.away_score! ? biggest.home_name : biggest.away_name}</span>}
      />
    </dl>
  );
}

/** Izabrana ekipa: plasman, omjer, koševi po utakmici, forma i link na stranicu ekipe */
function TeamHeader({ name, logo, category, season, row, place, remaining }: {
  name: string;
  logo: string | null;
  category: string;
  season: string | null;
  row: FibaStandingRow | undefined;
  place: { rank: number; of: number; label: string | null } | null;
  remaining: number;
}) {
  return (
    <section className={cx(CARD, "overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-4 border-b border-line px-4 py-4 sm:px-5">
        <span className="grid size-14 shrink-0 place-items-center rounded-lg border border-line bg-panel-2">
          <ClubLogo src={logo} eager />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-[22px] font-semibold leading-tight tracking-[-0.03em]">{name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-fg-muted">
            <span>{fibaCategoryLabel(category)}{season && `, ${season}`}</span>
            {row && row.form.length > 0 && <FormDots form={row.form} />}
          </p>
        </div>
        <Link href={teamHref(category, name, season)} className="inline-flex items-center gap-1 text-[14px] font-semibold text-fg-muted hover:text-fg">
          Stranica ekipe <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <dl className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4 [&>div]:bg-panel">
        <BigStat label="Plasman" value={place ? `${place.rank}.` : "—"} sub={place && `od ${place.of}${place.label ? `, ${place.label}` : ""}`} />
        <BigStat label="Pobjede–porazi" value={row ? `${row.won}–${row.lost}` : "0–0"} sub={remaining > 0 ? `${remaining} u rasporedu` : undefined} />
        <BigStat label="Daje po utakmici" value={row?.played ? fmt1(avg(row.pointsFor, row.played)) : "—"} />
        <BigStat
          label="Prima po utakmici"
          value={row?.played ? fmt1(avg(row.pointsAgainst, row.played)) : "—"}
          sub={row?.played ? `razlika ${row.diff > 0 ? "+" : ""}${row.diff}` : undefined}
        />
      </dl>
    </section>
  );
}

async function Table({ games, category, season, team }: { games: Games; category: string; season: string; team: string | null }) {
  const { groups, logos } = await categoryStandings(category, games);
  if (groups.length === 0) return <Empty icon={<Trophy />}>Još nema odigranih utakmica u ovoj kategoriji.</Empty>;
  return (
    <div className="flex flex-col gap-8">
      {groups.map(({ rows, label }, i) => (
        <section key={i}>
          <SectionTitle count={rows.length}>{label ?? `${fibaCategoryLabel(category)}, ${season}`}</SectionTitle>
          <FibaStandings rows={rows} category={category} season={season} logos={logos} highlight={team ?? undefined} />
        </section>
      ))}
      <p className="text-[12px] leading-relaxed text-fg-faint">
        Pobjeda 2 boda, poraz 1. Kod istog broja bodova odlučuju međusobne utakmice (FIBA, Dodatak D). Grupe su ekipe koje igraju jedna protiv druge. Tabela je iz utakmica na FIBA LiveStats; utakmica koju FIBA nije zaključila broji se po rezultatu iz aplikacije.
      </p>
    </div>
  );
}

async function Stats({ view, category, season, games, team, sp, href }: { view: "statistika" | "igraci"; category: string; season: string; games: Games; team: string | null; sp: Record<string, string | string[] | undefined>; href: Href }) {
  const [rows, teamGames] = await Promise.all([getFibaSeason(category, season), getFibaTeamGames()]);
  const players = rows.map(seasonPlayer).filter((p) => !team || p.team === team);
  if (players.length === 0) return <Empty icon={<BarChart3 />}>{team ? "Ekipa još nema statistiku igrača u ovoj sezoni." : "Statistika se pojavi poslije prve završene utakmice u kategoriji."}</Empty>;
  if (view === "igraci") return <PlayersTable players={players} category={category} sp={sp} href={href} />;

  const ids = new Set(games.map((g) => g.id));
  const lines = [...teamGames.values()].flat().filter((t) => ids.has(t.game_id));
  return (
    <div className="flex flex-col gap-10">
      <Leaders players={players} category={category} allHref={href({ prikaz: "igraci" })} />
      <TeamStatsTable teams={teamAverages(lines, teamGames, logosOf(games))} category={category} season={season} />
    </div>
  );
}

function ContentSkeleton({ view }: { view: View }) {
  if (view === "tabela") return <StandingsSkeleton />;
  if (view) {
    return (
      <Skeleton className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {times(6, (i) => <Bone key={i} className="h-56 rounded-lg" />)}
      </Skeleton>
    );
  }
  return (
    <section>
      <SectionTitleSkeleton count />
      <MatchRowsSkeleton score />
    </section>
  );
}

function FibaSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <SegmentsSkeleton widths={["w-20", "w-14", "w-20", "w-14"]} />
        <SegmentsSkeleton widths={["w-10", "w-24", "w-24", "w-16", "w-16", "w-16"]} />
      </div>
      <ContentSkeleton view={undefined} />
    </div>
  );
}
