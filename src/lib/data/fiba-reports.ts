import { getFibaGame, getFibaGames, getFibaPlayer, getFibaSeason, getFibaTeamGames, getFibaTeamPlayers, getYouthGroups, type FibaGameRow } from "@/lib/data/fiba";
import { FIBA_CATEGORIES } from "@/lib/fiba";
import { seasonOf, seasonsOf } from "@/lib/fiba-stats";
import { gamesOverview, groupStandings, logosOf, playerReport, seasonLeaders, seasonPlayer, splitGames, teamAverages, teamRoster, teamSums } from "@/lib/fiba-report";
import { slug } from "@/lib/format";

// Sastavljeni podaci FIBA izvještaja (stranica ekipe i PDF-ovi). Prijavu provjeravaju čitači iz data/fiba.

/** Tabela kategorije po grupama, s pravim grupama omladinske lige iz naše baze */
export async function getCategoryStandings(category: string, season: string | null, games: FibaGameRow[]) {
  return groupStandings(games, season ? await getYouthGroups(category, season) : []);
}

/** Igrač: null = nema ga */
export async function getPlayerReport(id: string) {
  if (!/^[0-9a-f]{12}$/.test(id)) return null;
  const { lines, photo } = await getFibaPlayer(id);
  return lines.length > 0 ? { ...playerReport(lines), lines, photo } : null;
}

/** Ekipa u kategoriji, u izabranoj ili najnovijoj sezoni u kojoj je igrala; null = nema je */
export async function getTeamReport(category: string, teamSlug: string, seasonKey: unknown) {
  const [all, teamGames] = await Promise.all([getFibaGames(), getFibaTeamGames()]);
  const inCategory = all.filter((g) => g.category === category);
  const name = inCategory.flatMap((g) => [g.home_name, g.away_name]).find((n) => slug(n) === teamSlug);
  if (!name) return null;
  const seasons = seasonsOf(inCategory.filter((g) => g.home_name === name || g.away_name === name));
  const season = seasons.find((s) => s === seasonKey) ?? seasons[0] ?? null;
  const games = inCategory.filter((g) => seasonOf(g.starts_at) === season);
  const own = games
    .filter((g) => g.home_name === name || g.away_name === name)
    .sort((a, b) => Date.parse(b.starts_at ?? "") - Date.parse(a.starts_at ?? ""));

  const [standings, lines] = await Promise.all([getCategoryStandings(category, season, games), getFibaTeamPlayers(category, name)]);
  const group = standings.groups.find((g) => g.rows.some((r) => r.teamId === name)) ?? null;

  // Statistika ekipe iz box scorea
  const box = own.flatMap((g) => teamGames.get(g.id) ?? []);
  const mine = box.filter((t) => t.team_name === name);
  return {
    name,
    category,
    seasons,
    season,
    latestSeason: seasonsOf(inCategory)[0] ?? null,
    logo: own.map((g) => (g.home_name === name ? g.home_logo : g.away_logo)).find(Boolean) ?? null,
    own,
    teamGames,
    group: group?.rows ?? null,
    groupLabel: group?.label ?? null,
    row: group?.rows.find((r) => r.teamId === name) ?? null,
    logos: standings.logos,
    statGames: mine.length,
    mine: teamSums(mine),
    theirs: teamSums(box.filter((t) => t.team_name !== name)),
    players: teamRoster(lines.filter((l) => seasonOf(l.game.starts_at) === season)),
  };
}

/** Cijela kategorija u sezoni (izabranoj ili najnovijoj); null = nema utakmica */
export async function getCategoryReport(category: string | null, seasonKey: string | null) {
  if (!category || !FIBA_CATEGORIES.some((c) => c.key === category)) return null;
  const [all, teamGames] = await Promise.all([getFibaGames(), getFibaTeamGames()]);
  const inCategory = all.filter((g) => g.category === category);
  const seasons = seasonsOf(inCategory);
  const season = seasons.find((s) => s === seasonKey) ?? seasons[0];
  if (!season) return null;
  const games = inCategory.filter((g) => !g.starts_at || seasonOf(g.starts_at) === season);
  const [standings, rows] = await Promise.all([getCategoryStandings(category, season, games), getFibaSeason(category, season)]);
  const { finished, scheduled } = splitGames(games);
  const ids = new Set(games.map((g) => g.id));
  const players = rows.map(seasonPlayer);
  return {
    category,
    season,
    finished,
    scheduled,
    overview: gamesOverview(finished),
    groups: standings.groups,
    logos: standings.logos,
    teamGames,
    leaders: seasonLeaders(players),
    teams: teamAverages([...teamGames.values()].flat().filter((t) => ids.has(t.game_id)), teamGames, logosOf(games)),
    players,
  };
}

/** Utakmica s box scoreom; null = FIBA (još) nema statistiku */
export async function getGameReport(id: number) {
  const { game, stored, match } = await getFibaGame(id);
  if (!game || game.home.players.length + game.away.players.length === 0) return null;
  return { game, startsAt: stored?.starts_at ?? null, category: stored?.category ?? null, match };
}

export type PlayerReport = NonNullable<Awaited<ReturnType<typeof getPlayerReport>>>;
export type TeamReport = NonNullable<Awaited<ReturnType<typeof getTeamReport>>>;
export type CategoryReport = NonNullable<Awaited<ReturnType<typeof getCategoryReport>>>;
export type GameReport = NonNullable<Awaited<ReturnType<typeof getGameReport>>>;
