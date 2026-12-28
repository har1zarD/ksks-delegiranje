import { cacheLife, cacheTag } from "next/cache";
import { getCurrentUser, requireRole } from "@/lib/auth";
import { LIFE, TAG } from "@/lib/cache";
import { feedState, fetchCompetitionFeed, fetchFibaGame, fibaGameUrl, type FibaFeedGame, type FibaGame } from "@/lib/fiba";
import { FIBA_CLUBS, fibaClubBase, fibaClubName } from "@/lib/fiba-clubs";
import { seasonOf, seasonsOf } from "@/lib/fiba-stats";
import { A1_ZENE_FIXTURES, A1_ZENE_ID } from "@/lib/a1-zene-raspored";
import { A2_JUG_FIXTURES, A2_JUG_ID, type Fixture } from "@/lib/a2-jug-raspored";
import { isoToSarajevo, sarajevoToISO } from "@/lib/format";
import { LEAGUE_FIBA_CATEGORIES, leagueRound } from "@/lib/league-fiba";
import { computeStandings } from "@/lib/standings";
import type { WidgetLeague } from "@/lib/widgets";
import { createAdminClient } from "@/lib/supabase/admin";
import { row, rows } from "./db";

// FIBA LiveStats (omladinska liga KS): spisak utakmica = sve što je feed takmičenja ikad pokazao ili je uvezeno/dodano
// (fiba_games) + svježi feed. Veza s našom utakmicom je matches.fiba_game_id.
// Keširani čitači koriste servisni klijent; izvezene funkcije prvo provjere prijavu (vidi svaki prijavljeni korisnik).

const GAME_COLUMNS =
  "id, competition_id, category, starts_at, status, live, home_name, away_name, home_logo, away_logo, home_score, away_score, stream_key" as const;

const LINKED_MATCH = "id, number, starts_at, status, home_score, away_score, fiba_game_id, fiba_stream_key, fiba_swapped, competition:competitions!matches_competition_id_fkey ( name, short_name )" as const;

export type FibaGameRow = Omit<FibaFeedGame, "starts_at" | "competition_id"> & {
  starts_at: string | null;
  competition_id: number | null;
  category: string | null;
  stream_key?: string | null;
  /** "app": FIBA utakmicu nije zaključila, rezultat je iz naše povezane utakmice (bez FIBA statistike) */
  score_source?: "app";
};

/** PostgREST vraća najviše 1000 redova po upitu, pa se čita po stranicama (upit mora imati stabilan redoslijed) */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const PAGE = 1000;
  const all: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const data = rows(await page(offset, offset + PAGE - 1));
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

async function clubLogos(): Promise<Record<string, string>> {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.clubs);
  const clubs = rows(await createAdminClient().from("clubs").select("id, name, short_name, logo_url"));
  const byId = new Map(clubs.map((club) => [club.id, club.logo_url]));
  const storage = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/club-logos`;
  // Novi FIBA nazivi (nova sezona, uzrast, ekipa) se prepoznaju po osnovi naziva kluba; ista osnova kod klubova s različitim logom se preskače
  const auto = new Map<string, string | null>();
  for (const club of clubs) {
    if (!club.logo_url) continue;
    for (const base of new Set([club.name, club.short_name].filter(Boolean).map(fibaClubBase))) {
      auto.set(base, auto.has(base) && auto.get(base) !== club.logo_url ? null : club.logo_url);
    }
  }
  const logos: Record<string, string> = {};
  for (const [base, logo] of auto) if (logo) logos[`~${base}`] = logo;
  // Ručna lista ima prednost, i po tačnom nazivu i po osnovi
  for (const club of FIBA_CLUBS) {
    const logo = club.clubId ? byId.get(club.clubId) : club.logoPath ? `${storage}/${club.logoPath}` : null;
    if (!logo) continue;
    for (const name of club.names) {
      logos[fibaClubName(name)] = logo;
      logos[`~${fibaClubBase(name)}`] = logo;
    }
  }
  return logos;
}

/** Logo FIBA ekipe: tačan naziv s ručne liste, pa osnova naziva ("GEN U14" → GEN) */
function logoOf(logos: Record<string, string>, name: string): string | undefined {
  return logos[fibaClubName(name)] ?? logos[`~${fibaClubBase(name)}`];
}

function withClubLogos<T extends Pick<FibaGameRow, "home_name" | "away_name" | "home_logo" | "away_logo">>(
  game: T,
  logos: Record<string, string>,
): T {
  return {
    ...game,
    home_logo: logoOf(logos, game.home_name) ?? game.home_logo,
    away_logo: logoOf(logos, game.away_name) ?? game.away_logo,
  };
}

async function competitionRows() {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.fiba);
  return rows(await createAdminClient().from("fiba_competitions").select("id, name, sort, active, category").eq("active", true).order("sort"));
}

/**
 * Prave grupe omladinske lige iz naše baze (takmičenja te kategorije u sezoni, s ekipama): FIBA feed zna samo
 * trenutni krug, pa se tabela po samim FIBA utakmicama pogrešno dijeli na male grupe dok sve ekipe grupe ne odigraju
 * jedna s drugom. Prazno za seniorske kategorije (plbih, a1…) i ranije sezone — te nemamo kao takmičenja u svojoj bazi.
 */
async function youthGroupRows(category: string, season: string) {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.competitions, TAG.teams);
  const db = createAdminClient();
  const competitions = rows(
    await db
      .from("competitions")
      .select("id, name, short_name, sort, season:seasons!competitions_season_id_fkey!inner ( name )")
      .eq("category", category)
      .eq("season.name", season)
      .order("sort")
      .order("name"),
  );
  if (competitions.length === 0) return [];
  const teams = rows(
    await db
      .from("teams")
      .select("name, competition_id, club:clubs!teams_club_id_fkey ( logo_url )")
      .in("competition_id", competitions.map((c) => c.id)),
  );
  const byGroup = new Map<string, { name: string; logo: string | null }[]>();
  for (const t of teams) byGroup.set(t.competition_id, [...(byGroup.get(t.competition_id) ?? []), { name: t.name, logo: t.club?.logo_url ?? null }]);
  return competitions.map((c) => ({ label: c.short_name ?? c.name, teams: byGroup.get(c.id) ?? [] })).filter((g) => g.teams.length > 0);
}

/** Prave grupe omladinske lige jedne kategorije (vidi `youthGroupRows`); svaki prijavljeni korisnik */
export async function getYouthGroups(category: string, season: string) {
  await getCurrentUser();
  return youthGroupRows(category, season);
}

/** Svježi feed svih aktivnih takmičenja (FIBA vraća samo zadnji/trenutni krug); seniorske lige nose kategoriju takmičenja */
async function feedGames() {
  "use cache: remote";
  cacheLife(LIFE.fiba);
  cacheTag(TAG.fiba);
  const competitions = await competitionRows();
  const feeds = await Promise.all(
    competitions.map(async (c) => (await fetchCompetitionFeed(c.id).catch(() => [])).map((g) => ({ ...g, ...(c.category ? { category: c.category } : {}) }))),
  );
  return feeds.flat();
}

async function storedGames() {
  "use cache: remote";
  cacheLife(LIFE.fiba);
  cacheTag(TAG.fiba);
  const db = createAdminClient();
  return allPages((from, to) =>
    db.from("fiba_games").select(GAME_COLUMNS).order("starts_at", { ascending: false, nullsFirst: false }).order("id").range(from, to),
  );
}

/** Naše utakmice povezane s FIBA utakmicom */
async function linkedMatches() {
  "use cache: remote";
  cacheLife(LIFE.live);
  cacheTag(TAG.matches, TAG.competitions);
  return rows(await createAdminClient().from("matches").select(LINKED_MATCH).not("fiba_game_id", "is", null));
}

const FINAL_STATUSES = new Set(["COMPLETE", "FINISHED", "CONFIRMED"]);

export async function getFibaCompetitions() {
  await getCurrentUser();
  return competitionRows();
}

/**
 * Sve poznate FIBA utakmice (s našom utakmicom ako je povezana); svježi feed ima prednost.
 * U bazu feed upisuje samo pg_cron (sync_fiba_feed svake 2 minute): feed kasni i satima drži odigrane utakmice kao
 * SCHEDULED, pa bi upis odavde brisao rezultat koji je sync_fiba_stats uzeo iz same utakmice (tabela bez tih utakmica).
 */
export async function getFibaGames() {
  await getCurrentUser();
  return mergedGames();
}

async function mergedGames() {
  const [feed, stored, linked, logos] = await Promise.all([feedGames(), storedGames(), linkedMatches(), clubLogos()]);
  const byId = new Map<number, FibaGameRow>(stored.map((g) => [g.id, g]));
  for (const g of feed) {
    const known = byId.get(g.id);
    // Zakašnjeli feed ne vraća završenu utakmicu na "zakazana" ni na "u toku" 0:0 (kao sync_fiba_feed)
    if (known?.status === "COMPLETE" && !FINAL_STATUSES.has(g.status)) continue;
    // Kategorija iz baze ima prednost (feed takmičenja 50201 sve označi "a1", baza razdvaja A2 jug i A1 žene);
    // liga saveza zadržava naše nazive ekipa iz baze umjesto FIBA naziva ("LOKOMOTIVA" → "KK Lokomotiva")
    const league = Boolean(known?.category && LEAGUE_FIBA_CATEGORIES[known.category]);
    byId.set(g.id, {
      ...g,
      ...(league && known ? { home_name: known.home_name, away_name: known.away_name } : {}),
      category: known?.category ?? g.category ?? null,
      stream_key: known?.stream_key ?? null,
    });
  }
  const matchOf = new Map(linked.map((m) => [m.fiba_game_id!, m]));
  return [...byId.values()].map((g) => {
    const match = matchOf.get(g.id) ?? null;
    // FIBA utakmicu nikad nije zaključila (zapisničar nije završio LiveStats), a naša povezana utakmica ima rezultat:
    // rezultat iz aplikacije (FIBA domaćin je naš gost kad je fiba_swapped), da utakmica ne visi u rasporedu i uđe u tabelu
    const appScore = match?.status === "finished" && match.home_score != null && match.away_score != null && feedState(g.status, g.live, g.starts_at) !== "finished";
    const game: FibaGameRow = appScore
      ? {
          ...g,
          status: "COMPLETE",
          live: false,
          home_score: match.fiba_swapped ? match.away_score : match.home_score,
          away_score: match.fiba_swapped ? match.home_score : match.away_score,
          score_source: "app",
        }
      : g;
    return { ...withClubLogos(game, logos), match };
  });
}

// ───────── Javni widget (bez prijave, vidi src/lib/widgets.ts) ─────────

/** Ekipe našeg takmičenja: naziv i grb kluba */
async function widgetTeamRows(competitionId: string) {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.teams, TAG.clubs);
  return rows(await createAdminClient().from("teams").select("id, name, club:clubs!teams_club_id_fkey ( logo_url )").eq("competition_id", competitionId));
}

/** Naše utakmice takmičenja (rezultat koji je upisao komesar ili savez, i registrovani, npr. 20:0) */
async function widgetMatchRows(competitionId: string) {
  "use cache: remote";
  cacheLife(LIFE.live);
  cacheTag(TAG.matches, TAG.halls);
  return rows(
    await createAdminClient()
      .from("matches")
      .select("starts_at, status, kind, round, home_team_id, away_team_id, home_score, away_score, fiba_game_id, hall:halls!matches_hall_id_fkey ( name )")
      .eq("competition_id", competitionId),
  );
}

/** Ručno provjereni rezultati (manual_results): odigrane utakmice koje nisu vođene na FIBA LiveStats, s izvorom */
async function widgetManualRows(competitionId: string) {
  "use cache: remote";
  cacheLife(LIFE.live);
  cacheTag(TAG.matches);
  return rows(
    await createAdminClient()
      .from("manual_results")
      .select("starts_at, time_known, home_team_id, away_team_id, home_score, away_score")
      .eq("competition_id", competitionId),
  );
}

/** Prva riječ naziva kluba bez prefiksa i dijakritika: "UKK IUS FAMOS" i "KK IUS-Famos" → "ius", 'KK "TRAVNIK" TRAVNIK' → "travnik" */
const teamWord = (name: string) => fibaClubBase(name.replace(/[đĐ]/g, "dj")).split(/[^a-z0-9]+/).find(Boolean) ?? "";

export type WidgetTeam = { id: string; name: string; logo: string | null };

export type WidgetGame = {
  key: string;
  startsAt: string | null;
  state: FibaGame["state"];
  home: WidgetTeam;
  away: WidgetTeam;
  homeScore: number | null;
  awayScore: number | null;
  /** Utakmica na FIBA LiveStats (box score); null = rezultat samo iz naše baze */
  url: string | null;
  /** false: poznat samo datum (ručni rezultat, kolo iz rasporeda saveza), vrijeme se ne prikazuje */
  timeKnown: boolean;
  round: number | null;
  /** Dvorana: naša utakmica ili raspored saveza (FIBA je ne zna) */
  hall: string | null;
};

/** Službeni rasporedi saveza po našem takmičenju (kolo, datum, dvorana domaćina) */
const LEAGUE_FIXTURES: Record<string, Fixture[]> = { [A2_JUG_ID]: A2_JUG_FIXTURES, [A1_ZENE_ID]: A1_ZENE_FIXTURES };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Rezultati i tabela jedne lige za widget. Ekipe su naše ekipe takmičenja (naš naziv i grb); FIBA utakmica ulazi samo
 * ako su obje ekipe iz lige (FIBA 50201 miješa A1 s grupama A2 sjever i zapad, a ista ekipa ima više FIBA naziva).
 * Rezultat iz naše baze ima prednost nad FIBA (registrovan rezultat), a naša utakmica s rezultatom koje nema na FIBA
 * se dodaje. Tabela je computeStandings, ista kao na stranici Rezultati (FIBA pravila, međusobni omjer).
 */
export async function getWidgetData(league: WidgetLeague) {
  const [all, teamRows, matchRows, manualRows] = await Promise.all([
    mergedGames(),
    widgetTeamRows(league.competitionId),
    widgetMatchRows(league.competitionId),
    widgetManualRows(league.competitionId),
  ]);
  const teams = new Map(teamRows.map((t) => [t.id, { id: t.id, name: t.name, logo: t.club?.logo_url ?? null }]));
  // Riječ koju dijele dvije naše ekipe se ne veže (null)
  const byWord = new Map<string, string | null>();
  for (const t of teamRows) {
    const w = teamWord(t.name);
    byWord.set(w, byWord.has(w) ? null : t.id);
  }
  const teamId = (name: string) => byWord.get(teamWord(name)) ?? null;

  type Game = WidgetGame & { fibaId: number | null; homeId: string; awayId: string };
  const games: Game[] = [];
  /** Ista utakmica: isti par ekipa (domaćin i gost u bilo kom redu) najviše `days` dana razmaka */
  const samePair = (g: Game, a: string, b: string, at: string, days: number) =>
    ((g.homeId === a && g.awayId === b) || (g.homeId === b && g.awayId === a)) &&
    g.startsAt != null &&
    Math.abs(Date.parse(g.startsAt) - Date.parse(at)) <= days * DAY_MS;

  // 1. FIBA LiveStats: odigrane, uživo i zakazane (FIBA zakazuje nekoliko dana unaprijed, s tačnim terminom)
  const fiba = all.filter((g) => g.category === league.category);
  const season = seasonsOf(fiba)[0];
  for (const g of fiba) {
    if (seasonOf(g.starts_at) !== season) continue;
    const homeId = teamId(g.home_name);
    const awayId = teamId(g.away_name);
    if (!homeId || !awayId || homeId === awayId) continue;
    games.push({
      key: `f${g.id}`,
      fibaId: g.id,
      homeId,
      awayId,
      startsAt: g.starts_at,
      state: feedState(g.status, g.live, g.starts_at),
      home: teams.get(homeId)!,
      away: teams.get(awayId)!,
      homeScore: g.home_score,
      awayScore: g.away_score,
      url: fibaGameUrl(g.id),
      timeKnown: true,
      round: g.starts_at ? leagueRound(league.competitionId, teams.get(homeId)!.name, teams.get(awayId)!.name, g.starts_at) : null,
      hall: null,
    });
  }

  // 2. Naša baza i ručno provjereni rezultati. Rezultat iz baze ima prednost nad FIBA (registrovan rezultat); zakazana
  // naša utakmica (delegira je KSKS) daje tačan termin, kolo i dvoranu. Ista utakmica = veza ili isti par ±3 dana.
  const ours = [
    ...matchRows.map((m) => ({ ...m, timeKnown: true, hall: m.hall?.name ?? null })),
    ...manualRows.map((m) => ({ ...m, status: "finished" as const, kind: "league" as const, fiba_game_id: null, round: null, hall: null, timeKnown: m.time_known })),
  ];
  for (const m of ours) {
    if (m.kind !== "league" || !teams.has(m.home_team_id) || !teams.has(m.away_team_id)) continue;
    const finished = m.status === "finished" && m.home_score != null && m.away_score != null;
    if (!finished && m.status !== "scheduled") continue;
    const same = games.find((g) => (m.fiba_game_id != null && g.fibaId === m.fiba_game_id) || samePair(g, m.home_team_id, m.away_team_id, m.starts_at, 3));
    if (same) {
      if (finished) {
        const score = new Map([[m.home_team_id, m.home_score!], [m.away_team_id, m.away_score!]]);
        same.state = "finished";
        same.homeScore = score.get(same.homeId)!;
        same.awayScore = score.get(same.awayId)!;
      } else if (same.state === "scheduled") {
        same.startsAt = m.starts_at;
      }
      same.round ??= m.round;
      same.hall ??= m.hall;
      continue;
    }
    games.push({
      key: `m${m.home_team_id}${m.starts_at}`,
      fibaId: null,
      homeId: m.home_team_id,
      awayId: m.away_team_id,
      startsAt: m.starts_at,
      state: finished ? "finished" : "scheduled",
      home: teams.get(m.home_team_id)!,
      away: teams.get(m.away_team_id)!,
      homeScore: finished ? m.home_score : null,
      awayScore: finished ? m.away_score : null,
      url: null,
      timeKnown: m.timeKnown,
      round: m.round,
      hall: m.hall,
    });
  }

  // 3. Službeni raspored saveza (A2 jug, A1 žene): kolo i dvorana za poznate utakmice, a buduće kojih još nema ni na FIBA
  // ni kod nas se dodaju s terminom kola (bez sata dok ga savez ne objavi). Par koji je odigran ±45 dana nije budući.
  const today = isoToSarajevo(new Date().toISOString()).date;
  for (const f of LEAGUE_FIXTURES[league.competitionId] ?? []) {
    const homeId = teamId(f.home);
    const awayId = teamId(f.away);
    if (!homeId || !awayId) continue;
    const at = sarajevoToISO(f.date, f.time || "12:00");
    const same = games.find((g) => samePair(g, homeId, awayId, at, 45));
    if (same) {
      same.round ??= f.round;
      same.hall ??= same.homeId === homeId ? f.hall : null;
      continue;
    }
    if (f.date < today) continue;
    games.push({
      key: `r${f.number}`,
      fibaId: null,
      homeId,
      awayId,
      startsAt: at,
      state: "scheduled",
      home: teams.get(homeId)!,
      away: teams.get(awayId)!,
      homeScore: null,
      awayScore: null,
      url: null,
      timeKnown: Boolean(f.time),
      round: f.round,
      hall: f.hall,
    });
  }

  const standings = computeStandings(
    teamRows.map((t) => ({ id: t.id, name: t.name })),
    games.map((g) => ({ home_team_id: g.homeId, away_team_id: g.awayId, home_score: g.homeScore, away_score: g.awayScore, status: g.state })),
  ).map((r) => ({ ...r, logo: teams.get(r.teamId)?.logo ?? null }));

  return {
    teamCount: teamRows.length,
    games: games.map((g): WidgetGame => ({
      key: g.key,
      startsAt: g.startsAt,
      state: g.state,
      home: g.home,
      away: g.away,
      homeScore: g.homeScore,
      awayScore: g.awayScore,
      url: g.url,
      timeKnown: g.timeKnown,
      round: g.round,
      hall: g.hall,
    })),
    standings,
  };
}

async function liveGame(matchId: number, startsAt: string | null) {
  "use cache: remote";
  cacheLife(LIFE.fiba);
  cacheTag(TAG.fiba, `fiba:${matchId}`);
  return fetchFibaGame(matchId, startsAt);
}

async function storedGame(matchId: number) {
  "use cache: remote";
  cacheLife(LIFE.fiba);
  cacheTag(TAG.fiba);
  return row(await createAdminClient().from("fiba_games").select(GAME_COLUMNS).eq("id", matchId).maybeSingle());
}

/** Igrači završene utakmice iz baze: ID igrača, ime (s licence) i licenca, po strani i broju dresa */
async function storedPlayers(matchId: number) {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.fiba);
  return rows(
    await createAdminClient().from("fiba_player_games").select("side, number, player_id, first_name, family_name, license_id").eq("game_id", matchId),
  );
}

/** Cijela utakmica s FIBA LiveStats + zapis iz baze (termin, kategorija) + naša povezana utakmica */
export async function getFibaGame(matchId: number) {
  await getCurrentUser();
  const [stored, linked, logos, players] = await Promise.all([storedGame(matchId), linkedMatches(), clubLogos(), storedPlayers(matchId)]);
  const photos: Record<string, LicensePhoto> = await licensePhotos(players.map((p) => p.license_id));
  const game = await liveGame(matchId, stored?.starts_at ?? null);
  const logoFor = (name: string, storedName: string | undefined, fallback: string | null) =>
    logoOf(logos, name) ?? (storedName ? logoOf(logos, storedName) : undefined) ?? fallback;
  // Liga saveza: naziv ekipe kao u takmičenju; igrač s licencom: ime s licence, ID i fotografija (box score iz baze)
  const league = Boolean(stored?.category && LEAGUE_FIBA_CATEGORIES[stored.category]);
  const withStored = (team: FibaGame["home"], side: 1 | 2, storedName: string | undefined): FibaGame["home"] => ({
    ...team,
    name: league && storedName ? storedName : team.name,
    logo: logoFor(team.name, storedName, team.logo),
    players: team.players.map((p) => {
      const own = players.find((x) => x.side === side && x.number === p.number);
      if (!own) return p;
      const name = own.license_id ? [own.first_name, own.family_name].filter(Boolean).join(" ") : p.name;
      return { ...p, name, id: own.player_id, photo: own.license_id ? photos[own.license_id]?.photo ?? null : null };
    }),
  });
  return {
    game: game ? {
      ...game,
      home: withStored(game.home, 1, stored?.home_name),
      away: withStored(game.away, 2, stored?.away_name),
    } : null,
    stored: stored ? withClubLogos(stored, logos) : null,
    match: linked.find((m) => m.fiba_game_id === matchId) ?? null,
  };
}

const SENIOR_FIBA = new Set(["plbih", "a1", "a2"]);
const SENIOR_FIBA_Z = new Set(["plbih_z", "a1_z"]);

/**
 * Naše kategorije (competitions.category) koje odgovaraju jednoj FIBA kategoriji/takmičenju, za filter kandidata
 * u getLinkCandidates — bez ovoga se nudi BILO KOJA nepovezana utakmica u ±3 dana (npr. omladinska Pioniri utakmica
 * dobije kao kandidat seniorsku Premijer ligu Ž utakmicu koja slučajno pada u isti dan). `category` je često null
 * (nova FIBA utakmica još nema podatke), zato se oslanja i na FIBA competition_id (50399 = cijela omladinska liga).
 */
function ourCategoriesFor(category: string | null, competitionId: number | null): string[] | null {
  if (category) {
    if (SENIOR_FIBA.has(category)) return ["seniori"];
    if (SENIOR_FIBA_Z.has(category)) return ["seniorke"];
    return [category]; // omladinska liga: isti naziv kategorije kod nas i na FIBA
  }
  if (competitionId === 50399) return ["pioniri", "kadeti", "juniori", "pionirke", "kadetkinje"];
  if (competitionId === 50128 || competitionId === 50201) return ["seniori"];
  if (competitionId === 50228) return ["seniorke"];
  return null;
}

/** Admin: naše utakmice bez FIBA utakmice oko termina (±3 dana), suzeno na istu kategoriju (vidi ourCategoriesFor) */
export async function getLinkCandidates(startsAt: string | null, category: string | null, competitionId: number | null) {
  await requireRole("admin");
  const at = startsAt ? Date.parse(startsAt) : Date.now();
  const day = 24 * 60 * 60 * 1000;
  const all = rows(
    await createAdminClient()
      .from("matches")
      .select(
        "id, number, starts_at, competition:competitions!matches_competition_id_fkey ( short_name, name, category ), home:teams!matches_home_team_id_fkey ( name ), away:teams!matches_away_team_id_fkey ( name )",
      )
      .is("fiba_game_id", null)
      .gte("starts_at", new Date(at - 3 * day).toISOString())
      .lte("starts_at", new Date(at + 3 * day).toISOString())
      .order("starts_at"),
  );
  const allowed = ourCategoriesFor(category, competitionId);
  return allowed ? all.filter((m) => m.competition && allowed.includes(m.competition.category)) : all;
}

// ───────── Fotografije igrača liga saveza (licence) ─────────

/** Link fotografije s licence važi 2 sata (keš se osvježava svake minute) */
const PHOTO_SECONDS = 2 * 60 * 60;

/** `face`: okvir lica na izrezanoj fotografiji [x, y, w, h], 0–1 od gornjeg lijevog ugla */
export type LicensePhoto = { photo: string | null; cutout: string | null; face: number[] | null };

/**
 * Fotografije igrača s licencom (FIBA igrač vezan za licencu u bilo kojoj kategoriji): obična i izrezana (PNG bez
 * pozadine, za slike za objavu), privremeni linkovi jer je bucket licenci privatan. { [licenseId]: { photo, cutout } }
 */
async function licensePhotoRows(ids: string[]): Promise<Record<string, LicensePhoto>> {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.licenses);
  const db = createAdminClient();
  const list = [];
  for (let i = 0; i < ids.length; i += 150) {
    list.push(...rows(await db.from("licenses").select("id, photo_path, cutout_path, cutout_face").in("id", ids.slice(i, i + 150))));
  }
  const paths = [...new Set(list.flatMap((l) => [l.photo_path, l.cutout_path].filter((p): p is string => Boolean(p))))];
  const { data: signed } = paths.length ? await db.storage.from("licenses").createSignedUrls(paths, PHOTO_SECONDS) : { data: [] };
  const urls = new Map((signed ?? []).flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])));
  return Object.fromEntries(
    list.map((l) => [l.id, { photo: l.photo_path ? urls.get(l.photo_path) ?? null : null, cutout: l.cutout_path ? urls.get(l.cutout_path) ?? null : null, face: l.cutout_face }]),
  );
}

/** Fotografije igrača s datim licencama; zove je samo kod koji je prijavu već provjerio */
export async function licensePhotos(ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort();
  return unique.length ? licensePhotoRows(unique) : {};
}

// ───────── Statistika (box score završenih utakmica u bazi: fiba_player_games, fiba_team_games) ─────────

const LINE = "pts, fgm, fga, tpm, tpa, ftm, fta, oreb, dreb, reb, ast, stl, blk, tov, pf, eff" as const;
const TEAM_GAME = `game_id, side, team_name, club_key, coach, score, periods, ${LINE}, paint, fast_break, second_chance, from_turnovers, bench, biggest_lead, biggest_run, lead_changes, times_tied` as const;
const PLAYER_GAME = `game_id, side, player_id, team_name, first_name, family_name, number, position, starter, captain, seconds, ${LINE}, fd, plus_minus, license_id` as const;

/** Klubovi FIBA ekipa (ID igrača = klub + ime) */
async function teamAliases() {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.fiba);
  const data = rows(await createAdminClient().from("fiba_team_aliases").select("team_key, club_key"));
  return Object.fromEntries(data.map((a) => [a.team_key, a.club_key]));
}

/** Statistika ekipa svih završenih utakmica (četvrtine za listu, prosjeci ekipa) */
async function teamGames() {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.fiba);
  const db = createAdminClient();
  return allPages((from, to) => db.from("fiba_team_games").select(TEAM_GAME).order("game_id").order("side").range(from, to));
}

/** Prosjeci igrača jedne kategorije u sezoni (pogled fiba_player_season) */
async function seasonRows(category: string, season: string) {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.fiba);
  const db = createAdminClient();
  return allPages((from, to) =>
    db.from("fiba_player_season").select("*").eq("category", category).eq("season", season).order("player_id").range(from, to),
  );
}

/** Sve utakmice jednog igrača, najnovija prva */
async function playerLines(playerId: string) {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.fiba);
  return rows(
    await createAdminClient()
      .from("fiba_player_games")
      .select(`${PLAYER_GAME}, game:fiba_games!inner ( ${GAME_COLUMNS} )`)
      .eq("player_id", playerId),
  ).sort((a, b) => Date.parse(b.game.starts_at ?? "") - Date.parse(a.game.starts_at ?? ""));
}

/** Igrači jedne ekipe u kategoriji, po utakmici */
async function teamPlayerLines(category: string, teamName: string) {
  "use cache: remote";
  cacheLife(LIFE.reference);
  cacheTag(TAG.fiba);
  const db = createAdminClient();
  return allPages((from, to) =>
    db
      .from("fiba_player_games")
      .select(`${PLAYER_GAME}, game:fiba_games!inner ( id, category, starts_at )`)
      .eq("team_name", teamName)
      .eq("game.category", category)
      .order("game_id")
      .order("player_id")
      .range(from, to),
  );
}

export type FibaTeamGame = Awaited<ReturnType<typeof teamGames>>[number];
export type FibaSeasonRow = Awaited<ReturnType<typeof seasonRows>>[number];

/** Četvrtine i statistika ekipa po FIBA utakmici: { [gameId]: [domaćin, gost] } */
export async function getFibaTeamGames() {
  await getCurrentUser();
  const byGame = new Map<number, FibaTeamGame[]>();
  for (const t of await teamGames()) byGame.set(t.game_id, [...(byGame.get(t.game_id) ?? []), t].sort((a, b) => a.side - b.side));
  return byGame;
}

/** Igrači kategorije u sezoni (prosjeci) s logom ekipe i fotografijom s licence */
export async function getFibaSeason(category: string, seasonKey: string) {
  await getCurrentUser();
  const [season, logos] = await Promise.all([seasonRows(category, seasonKey), clubLogos()]);
  const photos: Record<string, LicensePhoto> = await licensePhotos(season.map((p) => p.license_id));
  return season.map((p) => ({ ...p, logo: logoOf(logos, p.team_name ?? "") ?? null, photo: p.license_id ? photos[p.license_id]?.photo ?? null : null }));
}

export async function getFibaAliases() {
  await getCurrentUser();
  return teamAliases();
}

/** Igrač: sve njegove utakmice (s rezultatom i protivnikom) i fotografija s licence */
export async function getFibaPlayer(playerId: string) {
  await getCurrentUser();
  const [lines, logos] = await Promise.all([playerLines(playerId), clubLogos()]);
  const photos: Record<string, LicensePhoto> = await licensePhotos(lines.map((l) => l.license_id));
  const license = lines.find((l) => l.license_id)?.license_id;
  return { lines: lines.map((l) => ({ ...l, game: withClubLogos(l.game, logos) })), photo: license ? photos[license]?.photo ?? null : null };
}

/** Igrači ekipe u kategoriji (po utakmici), s fotografijom s licence */
export async function getFibaTeamPlayers(category: string, teamName: string) {
  await getCurrentUser();
  const lines = await teamPlayerLines(category, teamName);
  const photos: Record<string, LicensePhoto> = await licensePhotos(lines.map((l) => l.license_id));
  return lines.map((l) => ({ ...l, photo: l.license_id ? photos[l.license_id]?.photo ?? null : null }));
}

/** Logo FIBA ekipe po nazivu */
export async function getFibaLogo(name: string) {
  await getCurrentUser();
  return logoOf(await clubLogos(), name) ?? null;
}
