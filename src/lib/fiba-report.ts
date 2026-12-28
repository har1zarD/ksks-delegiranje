// FIBA izvještaji: isti proračun za stranicu i za PDF (igrač, ekipa, kategorija, utakmica). Čista logika, bez baze.
import type { FibaGameRow, FibaSeasonRow, FibaTeamGame, getFibaPlayer, getFibaTeamPlayers } from "@/lib/data/fiba";
import { FIBA_CATEGORIES, feedState, fibaCategoryLabel, properName, type FibaExtra, type FibaGame, type FibaLine } from "@/lib/fiba";
import { avg, avgMinutes, fibaStandings, fmt1, matchFibaTeamNames, minutesText, pctText, pctValue, plusMinusText, seasonOf } from "@/lib/fiba-stats";

export type StatCol<T> = { label: string; title: string; value: (row: T) => string | number };

export const gameState = (g: FibaGameRow) => feedState(g.status, g.live, g.starts_at);
/** Ime igrača; FIBA ponekad umjesto imena ili prezimena ima samo tačku ili crticu */
const playerName = (first: string | null, family: string | null) =>
  properName([first, family].flatMap((n) => (n ?? "").split(/\s+/)).filter((n) => /[\p{L}\d]/u.test(n)).join(" ")) || "Nepoznat igrač";

const time = (g: { starts_at: string | null }) => (g.starts_at ? Date.parse(g.starts_at) : 0);

// ───────── Igrač ─────────

export type PlayerLine = Awaited<ReturnType<typeof getFibaPlayer>>["lines"][number];

const PLAYER_KEYS = ["pts", "fgm", "fga", "tpm", "tpa", "ftm", "fta", "oreb", "dreb", "reb", "ast", "stl", "blk", "tov", "pf", "fd", "eff", "plus_minus", "seconds"] as const;
export type PlayerTotals = Record<(typeof PLAYER_KEYS)[number], number> & { games: number; starts: number; won: number };

/** Ekipa igrača je pobijedila */
export function wonLine(l: PlayerLine) {
  const { home_score: h, away_score: a } = l.game;
  return h != null && a != null && (l.side === 1 ? h > a : a > h);
}

export function playerTotals(lines: PlayerLine[]): PlayerTotals {
  const t = Object.fromEntries(PLAYER_KEYS.map((k) => [k, 0])) as PlayerTotals;
  t.games = lines.length;
  t.starts = lines.filter((l) => l.starter).length;
  t.won = lines.filter(wonLine).length;
  for (const l of lines) for (const k of PLAYER_KEYS) t[k] += l[k];
  return t;
}

/** Utakmice po kategoriji i sezoni (npr. kadeti 2025/26, juniori 2026/27), redom kako su date */
export function playerBuckets(lines: PlayerLine[]) {
  const buckets: { key: string; label: string; lines: PlayerLine[] }[] = [];
  for (const l of lines) {
    const key = `${l.game.category}|${seasonOf(l.game.starts_at)}`;
    const bucket = buckets.find((b) => b.key === key);
    if (bucket) bucket.lines.push(l);
    else buckets.push({ key, label: `${fibaCategoryLabel(l.game.category)}, ${seasonOf(l.game.starts_at) ?? ""}`, lines: [l] });
  }
  return buckets;
}

/** Sve o igraču iz njegovih utakmica (`lines`: najnovija prva, bar jedna) */
export function playerReport(lines: PlayerLine[]) {
  const latest = lines[0];
  const played = lines.filter((l) => l.seconds > 0);
  // Zadnjih 10 odigranih (najstarija prva) za grafikon poena
  const recent = played.slice(0, 10).reverse();

  const splits = [
    { label: "Pobjede", lines: played.filter(wonLine) },
    { label: "Porazi", lines: played.filter((l) => !wonLine(l)) },
    { label: "Kod kuće", lines: played.filter((l) => l.side === 1) },
    { label: "U gostima", lines: played.filter((l) => l.side === 2) },
    { label: "U startu", lines: played.filter((l) => l.starter) },
    { label: "S klupe", lines: played.filter((l) => !l.starter) },
  ].filter((s) => s.lines.length > 0);

  const best = (key: "pts" | "reb" | "ast" | "eff" | "tpm" | "stl", label: string) => {
    const top = [...played].sort((a, b) => b[key] - a[key])[0];
    return top && top[key] > 0 ? { label, value: top[key], line: top } : null;
  };
  const records = [best("pts", "Poeni"), best("reb", "Skokovi"), best("ast", "Asistencije"), best("eff", "Indeks"), best("tpm", "Trice"), best("stl", "Ukradene lopte")].filter((r) => r !== null);

  return {
    latest,
    name: playerName(latest.first_name, latest.family_name),
    logo: latest.side === 1 ? latest.game.home_logo : latest.game.away_logo,
    position: lines.find((l) => l.position)?.position ?? null,
    teams: [...new Set(lines.map((l) => l.team_name))],
    categories: FIBA_CATEGORIES.filter((c) => lines.some((l) => l.game.category === c.key)),
    played,
    all: playerTotals(played),
    recent,
    recentAverage: avg(recent.slice(-5).reduce((s, l) => s + l.pts, 0), Math.min(5, recent.length)),
    splits,
    records,
    buckets: playerBuckets(played),
  };
}

export const PLAYER_LOG_COLS: StatCol<PlayerLine>[] = [
  { label: "MIN", title: "Minute", value: (l) => minutesText(l.seconds) },
  { label: "PTS", title: "Poeni", value: (l) => l.pts },
  { label: "Š2", title: "Dvojke", value: (l) => `${l.fgm - l.tpm}/${l.fga - l.tpa}` },
  { label: "3P", title: "Trice", value: (l) => `${l.tpm}/${l.tpa}` },
  { label: "SB", title: "Slobodna bacanja", value: (l) => `${l.ftm}/${l.fta}` },
  { label: "SKN", title: "Skokovi u napadu", value: (l) => l.oreb },
  { label: "SKO", title: "Skokovi u odbrani", value: (l) => l.dreb },
  { label: "SK", title: "Skokovi", value: (l) => l.reb },
  { label: "AS", title: "Asistencije", value: (l) => l.ast },
  { label: "UL", title: "Ukradene lopte", value: (l) => l.stl },
  { label: "IL", title: "Izgubljene lopte", value: (l) => l.tov },
  { label: "BL", title: "Blokade", value: (l) => l.blk },
  { label: "LG", title: "Lične greške", value: (l) => l.pf },
  { label: "IG", title: "Iznuđene greške", value: (l) => l.fd },
  { label: "+/−", title: "Plus/minus", value: (l) => plusMinusText(l.plus_minus) },
  { label: "IND", title: "Indeks korisnosti", value: (l) => l.eff },
];

export const PLAYER_SPLIT_COLS: StatCol<PlayerTotals>[] = [
  { label: "U", title: "Utakmice", value: (t) => String(t.games) },
  { label: "P–I", title: "Pobjede–porazi ekipe", value: (t) => `${t.won}–${t.games - t.won}` },
  { label: "MIN", title: "Minute", value: (t) => avgMinutes(t.seconds, t.games) },
  { label: "PTS", title: "Poeni", value: (t) => fmt1(avg(t.pts, t.games)) },
  { label: "SK", title: "Skokovi", value: (t) => fmt1(avg(t.reb, t.games)) },
  { label: "AS", title: "Asistencije", value: (t) => fmt1(avg(t.ast, t.games)) },
  { label: "UL", title: "Ukradene lopte", value: (t) => fmt1(avg(t.stl, t.games)) },
  { label: "IL", title: "Izgubljene lopte", value: (t) => fmt1(avg(t.tov, t.games)) },
  { label: "Š%", title: "Šut iz igre", value: (t) => pctText(t.fgm, t.fga) },
  { label: "3P%", title: "Šut za tri", value: (t) => pctText(t.tpm, t.tpa) },
  { label: "SB%", title: "Slobodna bacanja", value: (t) => pctText(t.ftm, t.fta) },
  { label: "IND", title: "Indeks korisnosti", value: (t) => fmt1(avg(t.eff, t.games)) },
];

// ───────── Ekipa ─────────

const ROSTER_KEYS = ["seconds", "pts", "reb", "ast", "stl", "blk", "tov", "eff", "fgm", "fga", "tpm", "tpa", "ftm", "fta"] as const;
export type RosterPlayer = Record<(typeof ROSTER_KEYS)[number], number> & { id: string; name: string; photo: string | null; number: string | null; games: number; starts: number; last: string };

/** Igrači ekipe (zbir po igraču, samo odigrane utakmice), po prosjeku poena */
export function teamRoster(lines: Awaited<ReturnType<typeof getFibaTeamPlayers>>): RosterPlayer[] {
  const roster = new Map<string, RosterPlayer>();
  for (const l of lines) {
    if (l.seconds === 0) continue;
    const r = roster.get(l.player_id) ?? {
      id: l.player_id, name: playerName(l.first_name, l.family_name), photo: l.photo, number: l.number, games: 0, starts: 0, last: "",
      seconds: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, eff: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0,
    };
    r.games++;
    r.starts += l.starter ? 1 : 0;
    for (const k of ROSTER_KEYS) r[k] += l[k];
    // Broj dresa sa zadnje utakmice
    if ((l.game.starts_at ?? "") > r.last) {
      r.last = l.game.starts_at ?? "";
      r.number = l.number;
    }
    roster.set(l.player_id, r);
  }
  return [...roster.values()].sort((a, b) => avg(b.pts, b.games) - avg(a.pts, a.games));
}

/** Prosjeci igrača: ekipa i cijela kategorija (SeasonPlayer) */
export const ROSTER_COLS: StatCol<Record<(typeof ROSTER_KEYS)[number] | "games" | "starts", number>>[] = [
  { label: "U", title: "Utakmice (u startu)", value: (p) => `${p.games} (${p.starts})` },
  { label: "MIN", title: "Minute", value: (p) => avgMinutes(p.seconds, p.games) },
  { label: "PTS", title: "Poeni", value: (p) => fmt1(avg(p.pts, p.games)) },
  { label: "SK", title: "Skokovi", value: (p) => fmt1(avg(p.reb, p.games)) },
  { label: "AS", title: "Asistencije", value: (p) => fmt1(avg(p.ast, p.games)) },
  { label: "UL", title: "Ukradene lopte", value: (p) => fmt1(avg(p.stl, p.games)) },
  { label: "BL", title: "Blokade", value: (p) => fmt1(avg(p.blk, p.games)) },
  { label: "IL", title: "Izgubljene lopte", value: (p) => fmt1(avg(p.tov, p.games)) },
  { label: "Š%", title: "Šut iz igre", value: (p) => pctText(p.fgm, p.fga) },
  { label: "3P%", title: "Šut za tri", value: (p) => pctText(p.tpm, p.tpa) },
  { label: "SB%", title: "Slobodna bacanja", value: (p) => pctText(p.ftm, p.fta) },
  { label: "IND", title: "Indeks korisnosti", value: (p) => fmt1(avg(p.eff, p.games)) },
];

export type TeamSums = Record<"pts" | "fgm" | "fga" | "tpm" | "tpa" | "ftm" | "fta" | "reb" | "ast" | "tov" | "stl" | "blk", number>;

/** Zbir statistike ekipe po utakmicama */
export function teamSums(list: FibaTeamGame[]): TeamSums {
  const t: TeamSums = { pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, reb: 0, ast: 0, tov: 0, stl: 0, blk: 0 };
  for (const g of list) for (const k of Object.keys(t) as (keyof TeamSums)[]) t[k] += g[k];
  return t;
}

// ───────── Kategorija ─────────

/** Logo po nazivu ekipe iz utakmica kategorije */
export function logosOf(games: FibaGameRow[]) {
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
export function groupStandings(games: FibaGameRow[], ourGroups: { label: string; teams: { name: string; logo: string | null }[] }[]) {
  const hintTeams = matchFibaTeamNames(ourGroups.map((g) => g.teams.map((t) => t.name)), games.flatMap((g) => [g.home_name, g.away_name]));
  const groups = fibaStandings(games.map((g) => ({ ...g, finished: gameState(g) === "finished" })), hintTeams);
  // Logo ekipe koja još nema FIBA utakmicu (nije u logosOf) dolazi direktno iz kluba u našoj bazi
  const ourLogos = Object.fromEntries(ourGroups.flatMap((g) => g.teams.map((t) => [t.name, t.logo])));
  const logos: Record<string, string | null> = { ...ourLogos, ...logosOf(games) };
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

/** Pregled odigranih: koševi po utakmici i najveća razlika */
export function gamesOverview<T extends FibaGameRow>(finished: T[]) {
  const scored = finished.filter((g) => g.home_score != null && g.away_score != null);
  const points = scored.reduce((s, g) => s + g.home_score! + g.away_score!, 0);
  const biggest = scored.reduce<T | null>((best, g) => (!best || Math.abs(g.home_score! - g.away_score!) > Math.abs(best.home_score! - best.away_score!) ? g : best), null);
  return { scored: scored.length, average: avg(points, scored.length), biggest };
}

const DAY = 24 * 60 * 60 * 1000;
/** Zakazana, a prošao je dan od termina bez rezultata: nije odigrana ili nije vođena na FIBA LiveStats */
export const isStale = (g: FibaGameRow) => gameState(g) === "scheduled" && g.starts_at != null && Date.now() - Date.parse(g.starts_at) > DAY;

/** Odigrane (najnovija prva) i predstojeće (najbliža prva) */
export function splitGames<T extends FibaGameRow>(games: T[]) {
  return {
    finished: games.filter((g) => gameState(g) === "finished").sort((a, b) => time(b) - time(a)),
    scheduled: games.filter((g) => gameState(g) === "scheduled" && !isStale(g)).sort((a, b) => time(a) - time(b)),
  };
}

export type SeasonPlayer = {
  id: string;
  name: string;
  number: string | null;
  team: string;
  logo: string | null;
  /** Fotografija s licence (lige saveza) */
  photo: string | null;
  games: number;
  starts: number;
  seconds: number;
  pts: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  oreb: number;
  dreb: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  pf: number;
  fd: number;
  plusMinus: number;
  eff: number;
  best: number;
};

export function seasonPlayer(r: FibaSeasonRow & { logo: string | null; photo: string | null }): SeasonPlayer {
  return {
    id: r.player_id!,
    name: playerName(r.first_name, r.family_name),
    number: r.number,
    team: r.team_name ?? "",
    logo: r.logo,
    photo: r.photo,
    games: r.games ?? 0,
    starts: r.starts ?? 0,
    seconds: r.seconds ?? 0,
    pts: r.pts ?? 0,
    fgm: r.fgm ?? 0,
    fga: r.fga ?? 0,
    tpm: r.tpm ?? 0,
    tpa: r.tpa ?? 0,
    ftm: r.ftm ?? 0,
    fta: r.fta ?? 0,
    oreb: r.oreb ?? 0,
    dreb: r.dreb ?? 0,
    reb: r.reb ?? 0,
    ast: r.ast ?? 0,
    stl: r.stl ?? 0,
    blk: r.blk ?? 0,
    tov: r.tov ?? 0,
    pf: r.pf ?? 0,
    fd: r.fd ?? 0,
    plusMinus: r.plus_minus ?? 0,
    eff: r.eff ?? 0,
    best: r.best_pts ?? 0,
  };
}

type Leader = {
  key: string;
  label: string;
  value: (p: SeasonPlayer) => number;
  text: (p: SeasonPlayer) => string;
  sub?: (p: SeasonPlayer) => string;
  /** Uslov za procente (dovoljno pokušaja) */
  qualifies?: (p: SeasonPlayer) => boolean;
};

const perGame = (key: keyof SeasonPlayer, label: string): Leader => ({
  key,
  label,
  value: (p) => avg(p[key] as number, p.games),
  text: (p) => fmt1(avg(p[key] as number, p.games)),
});

const LEADERS: Leader[] = [
  perGame("pts", "Poeni"),
  perGame("reb", "Skokovi"),
  perGame("ast", "Asistencije"),
  perGame("eff", "Indeks korisnosti"),
  perGame("stl", "Ukradene lopte"),
  perGame("blk", "Blokade"),
  { ...perGame("tpm", "Pogođene trice"), sub: (p) => `${p.tpm}/${p.tpa}` },
  {
    key: "tp_pct",
    label: "Šut za tri (%)",
    value: (p) => pctValue(p.tpm, p.tpa),
    text: (p) => pctText(p.tpm, p.tpa),
    sub: (p) => `${p.tpm}/${p.tpa}`,
    qualifies: (p) => p.tpa >= Math.max(5, p.games * 1.5),
  },
  {
    key: "ft_pct",
    label: "Slobodna bacanja (%)",
    value: (p) => pctValue(p.ftm, p.fta),
    text: (p) => pctText(p.ftm, p.fta),
    sub: (p) => `${p.ftm}/${p.fta}`,
    qualifies: (p) => p.fta >= Math.max(5, p.games * 1.5),
  },
];

export const LEADERS_NOTE = "Igrači s bar pola odigranih utakmica; procenti uz najmanje 5 pokušaja i 1,5 po utakmici.";

/** Prvih 5 po stavci; igrač ulazi ako je odigrao bar pola utakmica najaktivnijeg igrača kategorije */
export function seasonLeaders(players: SeasonPlayer[]) {
  const most = Math.max(0, ...players.map((p) => p.games));
  const pool = players.filter((p) => p.games >= Math.max(1, Math.ceil(most / 2)));
  return LEADERS.map((l) => ({
    ...l,
    perGame: !l.qualifies && l.key !== "tpm",
    top: pool
      .filter((p) => l.qualifies?.(p) ?? true)
      .sort((a, b) => l.value(b) - l.value(a) || b.games - a.games)
      .slice(0, 5),
  })).filter((l) => l.top.length > 0);
}

export type TeamAvg = { name: string; logo: string | null; games: number; won: number; pts: number; opp: number } & Record<
  "fgm" | "fga" | "tpm" | "tpa" | "ftm" | "fta" | "reb" | "oreb" | "ast" | "stl" | "blk" | "tov" | "eff" | "paint" | "fastBreak" | "bench",
  number
>;

/** Prosjeci ekipa kategorije iz statistike ekipa po utakmici */
export function teamAverages(lines: FibaTeamGame[], byGame: Map<number, FibaTeamGame[]>, logos: Record<string, string | null>) {
  const teams = new Map<string, TeamAvg>();
  for (const t of lines) {
    const opp = byGame.get(t.game_id)?.find((o) => o.side !== t.side);
    const a = teams.get(t.team_name) ?? {
      name: t.team_name, logo: logos[t.team_name] ?? null, games: 0, won: 0, pts: 0, opp: 0,
      fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, reb: 0, oreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, eff: 0, paint: 0, fastBreak: 0, bench: 0,
    };
    a.games++;
    a.won += opp && t.score > opp.score ? 1 : 0;
    a.pts += t.score;
    a.opp += opp?.score ?? 0;
    for (const k of ["fgm", "fga", "tpm", "tpa", "ftm", "fta", "reb", "oreb", "ast", "stl", "blk", "tov", "eff"] as const) a[k] += t[k];
    a.paint += t.paint ?? 0;
    a.fastBreak += t.fast_break ?? 0;
    a.bench += t.bench ?? 0;
    teams.set(t.team_name, a);
  }
  return [...teams.values()].sort((a, b) => avg(b.pts, b.games) - avg(a.pts, a.games));
}

export const TEAM_AVG_COLS: StatCol<TeamAvg>[] = [
  { label: "PTS", title: "Poeni po utakmici", value: (t) => fmt1(avg(t.pts, t.games)) },
  { label: "PRIM", title: "Primljeni poeni po utakmici", value: (t) => fmt1(avg(t.opp, t.games)) },
  { label: "+/−", title: "Razlika po utakmici", value: (t) => { const d = avg(t.pts - t.opp, t.games); return `${d > 0 ? "+" : ""}${fmt1(d)}`; } },
  { label: "Š%", title: "Šut iz igre", value: (t) => pctText(t.fgm, t.fga) },
  { label: "3P%", title: "Šut za tri", value: (t) => pctText(t.tpm, t.tpa) },
  { label: "SB%", title: "Slobodna bacanja", value: (t) => pctText(t.ftm, t.fta) },
  { label: "SK", title: "Skokovi po utakmici", value: (t) => fmt1(avg(t.reb, t.games)) },
  { label: "SKN", title: "Skokovi u napadu po utakmici", value: (t) => fmt1(avg(t.oreb, t.games)) },
  { label: "AS", title: "Asistencije po utakmici", value: (t) => fmt1(avg(t.ast, t.games)) },
  { label: "UL", title: "Ukradene lopte po utakmici", value: (t) => fmt1(avg(t.stl, t.games)) },
  { label: "BL", title: "Blokade po utakmici", value: (t) => fmt1(avg(t.blk, t.games)) },
  { label: "IL", title: "Izgubljene lopte po utakmici", value: (t) => fmt1(avg(t.tov, t.games)) },
  { label: "REK", title: "Poeni iz reketa po utakmici", value: (t) => fmt1(avg(t.paint, t.games)) },
  { label: "KON", title: "Poeni iz kontre po utakmici", value: (t) => fmt1(avg(t.fastBreak, t.games)) },
  { label: "KLU", title: "Poeni s klupe po utakmici", value: (t) => fmt1(avg(t.bench, t.games)) },
  { label: "IND", title: "Indeks korisnosti po utakmici", value: (t) => fmt1(avg(t.eff, t.games)) },
];

// ───────── Utakmica ─────────

/** Procenat šuta "45%" (bez pokušaja: prazno) */
export const pctRound = (m: number, a: number) => (a === 0 ? "" : `${Math.round((m / a) * 100)}%`);

export type BoxCol = StatCol<FibaLine & { fd?: number }> & { key: string; pct?: (l: FibaLine) => string };

export const BOX_COLS: BoxCol[] = [
  { key: "pts", label: "PTS", title: "Poeni", value: (l) => l.pts },
  { key: "fg2", label: "Š2", title: "Dvojke", value: (l) => `${l.fgm - l.tpm}/${l.fga - l.tpa}`, pct: (l) => pctRound(l.fgm - l.tpm, l.fga - l.tpa) },
  { key: "tp", label: "3P", title: "Trice", value: (l) => `${l.tpm}/${l.tpa}`, pct: (l) => pctRound(l.tpm, l.tpa) },
  { key: "fg", label: "Š2+3", title: "Šut iz igre", value: (l) => `${l.fgm}/${l.fga}`, pct: (l) => pctRound(l.fgm, l.fga) },
  { key: "ft", label: "SB", title: "Slobodna bacanja", value: (l) => `${l.ftm}/${l.fta}`, pct: (l) => pctRound(l.ftm, l.fta) },
  { key: "oreb", label: "SKN", title: "Skokovi u napadu", value: (l) => l.oreb },
  { key: "dreb", label: "SKO", title: "Skokovi u odbrani", value: (l) => l.dreb },
  { key: "reb", label: "SK", title: "Skokovi ukupno", value: (l) => l.reb },
  { key: "ast", label: "AS", title: "Asistencije", value: (l) => l.ast },
  { key: "stl", label: "UL", title: "Ukradene lopte", value: (l) => l.stl },
  { key: "tov", label: "IL", title: "Izgubljene lopte", value: (l) => l.tov },
  { key: "blk", label: "BL", title: "Blokade", value: (l) => l.blk },
  { key: "pf", label: "LG", title: "Lične greške", value: (l) => l.pf },
  { key: "fd", label: "IG", title: "Iznuđene greške", value: (l) => l.fd ?? "" },
  { key: "eff", label: "IND", title: "Indeks korisnosti", value: (l) => l.eff },
];

const EXTRAS: { key: FibaExtra; label: string }[] = [
  { key: "paint", label: "Poeni iz reketa" },
  { key: "fastBreak", label: "Poeni iz kontre" },
  { key: "secondChance", label: "Poeni iz druge šanse" },
  { key: "fromTurnovers", label: "Poeni nakon izgubljenih lopti" },
  { key: "bench", label: "Poeni s klupe" },
  { key: "biggestLead", label: "Najveće vodstvo" },
  { key: "biggestRun", label: "Najveća serija" },
];

/** Poređenje ekipa po stavkama: tekst, udio domaćina (traka) i ko je bolji */
export function compareRows({ home, away }: Pick<FibaGame, "home" | "away">) {
  const h = home.totals;
  const a = away.totals;
  const shot = (label: string, hm: number, ha: number, am: number, aa: number) => ({
    label,
    home: pctValue(hm, ha),
    away: pctValue(am, aa),
    text: [`${pctRound(hm, ha) || "–"} (${hm}/${ha})`, `${pctRound(am, aa) || "–"} (${am}/${aa})`],
  });
  const rows: { label: string; home: number; away: number; text?: string[]; lowerBetter?: boolean }[] = [
    shot("Šut iz igre", h.fgm, h.fga, a.fgm, a.fga),
    shot("Dvojke", h.fgm - h.tpm, h.fga - h.tpa, a.fgm - a.tpm, a.fga - a.tpa),
    shot("Trice", h.tpm, h.tpa, a.tpm, a.tpa),
    shot("Slobodna bacanja", h.ftm, h.fta, a.ftm, a.fta),
    { label: "Skokovi", home: h.reb, away: a.reb },
    { label: "Skokovi u napadu", home: h.oreb, away: a.oreb },
    { label: "Asistencije", home: h.ast, away: a.ast },
    { label: "Ukradene lopte", home: h.stl, away: a.stl },
    { label: "Blokade", home: h.blk, away: a.blk },
    { label: "Izgubljene lopte", home: h.tov, away: a.tov, lowerBetter: true },
    { label: "Lične greške", home: h.pf, away: a.pf, lowerBetter: true },
    ...EXTRAS.flatMap((e) => (home.extras[e.key] == null || away.extras[e.key] == null ? [] : [{ label: e.label, home: home.extras[e.key]!, away: away.extras[e.key]! }])),
    { label: "Indeks korisnosti", home: h.eff, away: a.eff },
  ];
  return rows.map((r) => {
    // Indeks može biti negativan: traka računa samo pozitivni dio
    const hv = Math.max(0, r.home);
    const total = hv + Math.max(0, r.away);
    return {
      label: r.label,
      homeText: r.text?.[0] ?? String(r.home),
      awayText: r.text?.[1] ?? String(r.away),
      share: total > 0 ? hv / total : 0.5,
      homeBetter: r.lowerBetter ? r.home < r.away : r.home > r.away,
      awayBetter: r.lowerBetter ? r.away < r.home : r.away > r.home,
    };
  });
}

export const GAME_LEADERS: { label: string; value: (p: FibaLine) => number }[] = [
  { label: "Poeni", value: (p) => p.pts },
  { label: "Skokovi", value: (p) => p.reb },
  { label: "Asistencije", value: (p) => p.ast },
  { label: "Indeks", value: (p) => p.eff },
];
