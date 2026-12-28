// PDF statistike (FIBA LiveStats): igrač, ekipa, kategorija i utakmica. Brojke su iz fiba-report.ts, iste kao na stranicama.
import type { CategoryReport, GameReport, PlayerReport, TeamReport } from "@/lib/data/fiba-reports";
import type { FibaGameRow, FibaTeamGame } from "@/lib/data/fiba";
import { fibaCategoryLabel, properName, type FibaPlayer, type FibaTeam } from "@/lib/fiba";
import {
  BOX_COLS,
  compareRows,
  GAME_LEADERS,
  LEADERS_NOTE,
  PLAYER_LOG_COLS,
  PLAYER_SPLIT_COLS,
  playerBuckets,
  playerTotals,
  ROSTER_COLS,
  TEAM_AVG_COLS,
  wonLine,
  type PlayerLine,
  type SeasonPlayer,
  type StatCol,
  type TeamSums,
} from "@/lib/fiba-report";
import { avg, avgMinutes, fmt1, pctText, pctValue, plusMinusText, type FibaStandingRow } from "@/lib/fiba-stats";
import { formatDate, formatDayMonth, formatTime, formatWeekday, isoToSarajevo, periodShort } from "@/lib/format";
import { A4, centeredIn, drawContained, fit, sizeToFit, wrap } from "@/lib/schedule-pdf";
import { drawClipped, drawForm, GAP, M, P, Report, roundRect, W, type Col } from "@/lib/stats-pdf-kit";
import type { PDFImage } from "pdf-lib";

type Logo = (url: string | null | undefined) => PDFImage | null;

/** "45,5%" (bez pokušaja: "–") */
const pct = (made: number, attempted: number) => (attempted > 0 ? `${pctText(made, attempted)}%` : "–");
const shortDate = (iso: string | null) => (iso ? `${formatWeekday(iso)}, ${formatDayMonth(iso)}` : "—");

/** Kolone statistike sa širinama po oznaci; poeni podebljani */
function statCols<T>(cols: StatCol<T>[], widths: Record<string, number>, fallback: number): Col<T>[] {
  return cols.map((c) => ({ label: c.label, w: widths[c.label] ?? fallback, value: c.value, style: c.label === "PTS" ? () => ({ bold: true }) : undefined }));
}

/** Bijela pločica s grbom u tamnom zaglavlju; klub bez grba dobije inicijale */
function crestTile(r: Report, image: PDFImage | null, name: string, x: number, y: number, size: number) {
  roundRect(r.page, x, y, size, size, 8, { color: P.white });
  if (image) return drawContained(r.page, image, x + size * 0.12, y + size * 0.12, size * 0.76, size * 0.76);
  const words = name.replace(/^(KK|OKK|UKK|HKK|ŽKK|KŽK)\s+/i, "").split(/[^\p{L}\d]+/u).filter(Boolean);
  const initials = words.slice(0, 2).map((w) => w[0].toLocaleUpperCase("bs")).join("");
  centeredIn(r.page, initials, r.f.bold, size * 0.38, x, x + size, y + size * 0.365, P.navy);
}

/** Veliki naslov u zaglavlju: smanji se, pa pređe u dva reda; vraća y zadnjeg reda */
function heroTitle(r: Report, text: string, x: number, y: number, maxW: number) {
  const size = sizeToFit(text, r.f.bold, 25, 17, maxW);
  const lines = wrap(text, r.f.bold, size, maxW).slice(0, 2);
  lines.forEach((l, i) => r.text(l, x, y - i * (size + 3), size, { bold: true, color: P.onNavy }, maxW));
  return y - (lines.length - 1) * (size + 3);
}

// ───────── Igrač ─────────

export async function playerStatsPdf(p: PlayerReport) {
  const categories = p.categories.map((c) => c.label).join(", ");
  const r = await Report.create(p.name, "Statistika igrača");
  const [logo, photo] = await Promise.all([r.logos([p.logo], 256), r.photos([p.photo], 312, 392)]);
  const face = photo(p.photo);

  r.hero(166, "Statistika igrača", (top, bottom) => {
    const y = bottom + 14;
    let x = M;
    if (face) {
      drawClipped(r.page, face, x, y, 78, 98, 8);
      x += 78 + 12;
    }
    crestTile(r, logo(p.logo), p.latest.team_name, x, y + (face ? 24 : 9), face ? 50 : 80);
    x += (face ? 50 : 80) + 18;
    const number = p.latest.number ? `#${p.latest.number}` : "";
    const numberW = number ? r.width(number, 34, true) : 0;
    if (number) r.textRight(number, A4.w - M, top - 46, 34, { bold: true, color: P.gold });
    const maxW = A4.w - M - x - (numberW ? numberW + 14 : 0);
    const last = heroTitle(r, p.name, x, top - 34, maxW);
    r.text(p.teams.join("  ·  "), x, last - 18, 10, { bold: true, color: P.onNavy }, A4.w - M - x);
    const sub = [p.position && `Pozicija ${p.position}`, categories].filter(Boolean).join("  ·  ");
    r.text(sub, x, last - 32, 8.5, { color: P.onNavyMuted }, A4.w - M - x);
  });

  if (p.played.length === 0) {
    r.note("Igrač je bio u sastavu, ali još nije ulazio u igru.");
  } else {
    const a = p.all;
    const n = a.games;
    r.section("Prosjek po utakmici", 54, `${n} odigranih, ${a.starts} u startu, omjer ekipe ${a.won}–${n - a.won}`);
    r.tiles([
      { label: "Poeni", value: fmt1(avg(a.pts, n)), sub: `ukupno ${a.pts}` },
      { label: "Skokovi", value: fmt1(avg(a.reb, n)), sub: `${a.oreb} nap. / ${a.dreb} odb.` },
      { label: "Asistencije", value: fmt1(avg(a.ast, n)), sub: `ukupno ${a.ast}` },
      { label: "Ukradene", value: fmt1(avg(a.stl, n)), sub: `ukupno ${a.stl}` },
      { label: "Indeks", value: fmt1(avg(a.eff, n)), sub: `ukupno ${a.eff}` },
      { label: "Minute", value: avgMinutes(a.seconds, n), sub: `ukupno ${Math.round(a.seconds / 60)}` },
    ]);

    const h = 142;
    r.room(h);
    const left = Math.round(W * 0.58);
    pointsChart(r, p, M, r.y, left, h);
    shooting(r, a, M + left + GAP, r.y, W - left - GAP, h);
    r.y -= h + 20;

    if (p.records.length > 0) {
      r.section("Rekordi", 63);
      r.tiles(p.records.map((x) => ({ label: x.label, value: String(x.value), sub: opponentText(x.line), sub2: x.line.game.starts_at ? formatDate(isoToSarajevo(x.line.game.starts_at).date) : undefined })));
    }

    // Kategorije i sezone kad ih ima više, pa učinak po vrsti utakmice
    const many = p.buckets.length > 1;
    const splits = [
      ...(many ? p.buckets : []).map((b) => ({ label: b.label, t: playerTotals(b.lines), strong: false })),
      ...(many ? [{ label: "Sve utakmice", t: a, strong: true }] : []),
      ...p.splits.map((s) => ({ label: s.label, t: playerTotals(s.lines), strong: false })),
    ];
    r.section("Po kategoriji i učinku", 18 + 16 * 3, "prosjek po utakmici");
    r.table<(typeof splits)[number]>(
      [{ label: "", align: "left", value: (s) => s.label }, ...statCols(PLAYER_SPLIT_COLS.map((c) => ({ ...c, value: (s: (typeof splits)[number]) => c.value(s.t) })), { U: 24, "P–I": 34 }, 32)],
      splits,
      { strong: (s) => s.strong, highlight: (s) => s.strong },
    );
  }

  // Svaka kategorija i sezona ima svoju tabelu utakmica
  const logs = playerBuckets(p.lines);
  for (const b of logs) {
    const title = logs.length > 1 ? b.label.replace(/^Omladinska liga KS, (?=\D)/, "") : "Sve utakmice";
    r.section(`${logs.length > 1 ? `Utakmice: ${title}` : title} (${b.lines.length})`, 18 + 16 * Math.min(2, b.lines.length));
    gameLog(r, b.lines);
  }
  r.legend(PLAYER_LOG_COLS, PLAYER_SPLIT_COLS.filter((c) => c.label !== "U" && c.label !== "P–I"));
  return r.bytes();
}

function gameLog(r: Report, lines: PlayerLine[]) {
  r.table<PlayerLine>(
    [
      { label: "DATUM", w: 50, align: "left", value: (l) => (l.game.starts_at ? gameDate(l.game.starts_at) : "—"), style: () => ({ color: P.muted }) },
      { label: "PROTIVNIK", align: "left", value: opponentText },
      {
        label: "REZ.",
        w: 44,
        align: "left",
        value: (l) => {
          const [own, opp] = l.side === 1 ? [l.game.home_score, l.game.away_score] : [l.game.away_score, l.game.home_score];
          return own != null && opp != null ? `${own > opp ? "P" : "I"} ${own}:${opp}` : "—";
        },
        style: (l) => (l.game.home_score == null || l.game.away_score == null ? undefined : { color: wonLine(l) ? P.win : P.loss, bold: true }),
      },
      ...statCols(PLAYER_LOG_COLS, { MIN: 27, PTS: 21, Š2: 25, "3P": 25, SB: 25, SKN: 20, SKO: 20, "+/−": 22, IND: 20 }, 17),
    ],
    lines,
    { size: 7, span: (l) => (l.seconds === 0 ? { from: 3, text: "Nije ulazio u igru" } : null) },
  );
}

/** "24. 10. 26." (igrač može imati utakmice iz više sezona) */
const gameDate = (iso: string) => `${formatDayMonth(iso)} ${isoToSarajevo(iso).date.slice(2, 4)}.`;
const opponentText = (l: PlayerLine) => `${l.side === 1 ? "vs" : "@"} ${l.side === 1 ? l.game.away_name : l.game.home_name}`;

/** Stubići poena na zadnjih 10 odigranih i linija prosjeka */
function pointsChart(r: Report, p: PlayerReport, x: number, top: number, w: number, h: number) {
  r.card(x, top, w, h, p.recent.length === 1 ? "Poeni na zadnjoj utakmici" : `Poeni na zadnjih ${p.recent.length} utakmica`);
  const base = top - h + 34;
  const area = h - 34 - 40;
  const max = Math.max(10, ...p.recent.map((l) => l.pts));
  const step = (w - 24) / Math.max(p.recent.length, 6);
  const barW = Math.min(20, step * 0.62);
  p.recent.forEach((l, i) => {
    const cx = x + 12 + step * (i + 0.5);
    const bh = Math.max(1.5, (Math.max(0, l.pts) / max) * area);
    r.page.drawRectangle({ x: cx - barW / 2, y: base, width: barW, height: bh, color: wonLine(l) ? P.navy : P.navySoft });
    centeredIn(r.page, String(l.pts), r.f.bold, 8, cx - step / 2, cx + step / 2, base + bh + 3.5, P.fg);
    if (l.game.starts_at) centeredIn(r.page, formatDayMonth(l.game.starts_at), r.f.regular, 6.5, cx - step / 2, cx + step / 2, base - 9, P.faint);
  });
  r.page.drawRectangle({ x: x + 12, y: base - 0.6, width: w - 24, height: 0.6, color: P.line });
  const ly = top - h + 9;
  r.page.drawRectangle({ x: x + 12, y: ly, width: 6, height: 6, color: P.navy });
  r.text("pobjeda", x + 21, ly + 0.6, 7, { color: P.muted });
  r.page.drawRectangle({ x: x + 56, y: ly, width: 6, height: 6, color: P.navySoft });
  r.text("poraz", x + 65, ly + 0.6, 7, { color: P.muted });
  r.textRight(`prosjek zadnjih ${Math.min(5, p.recent.length)}: ${fmt1(p.recentAverage)}`, x + w - 12, ly + 0.6, 7, { color: P.muted });
}

/** Šut: iz igre, dvojke, trice, slobodna; traka = procenat */
function shooting(r: Report, t: Pick<TeamSums, "fgm" | "fga" | "tpm" | "tpa" | "ftm" | "fta">, x: number, top: number, w: number, h: number) {
  const y = r.card(x, top, w, h, "Šut");
  const rows: [string, number, number][] = [
    ["Iz igre", t.fgm, t.fga],
    ["Dvojke", t.fgm - t.tpm, t.fga - t.tpa],
    ["Trice", t.tpm, t.tpa],
    ["Slobodna", t.ftm, t.fta],
  ];
  const step = (h - 34) / rows.length;
  rows.forEach(([label, made, attempted], i) => {
    const ry = y - i * step;
    r.text(label, x + 12, ry - 8, 8, { color: P.muted });
    const value = pct(made, attempted);
    r.textRight(value, x + w - 12, ry - 8, 9, { bold: true });
    r.textRight(`${made}/${attempted}`, x + w - 54, ry - 8, 7.5, { color: P.faint });
    roundRect(r.page, x + 12, ry - 17, w - 24, 4.5, 2.25, { color: P.line });
    if (made > 0) roundRect(r.page, x + 12, ry - 17, Math.max(4.5, (w - 24) * pctValue(made, attempted)), 4.5, 2.25, { color: P.navy });
  });
}

// ───────── Ekipa ─────────

export async function teamStatsPdf(t: TeamReport) {
  const label = [fibaCategoryLabel(t.category), t.season].filter(Boolean).join(", ");
  const r = await Report.create(t.name, `Statistika ekipe, ${label}`);
  const opponents = t.own.map((g) => (g.home_name === t.name ? g.away_logo : g.home_logo));
  const hasPhotos = t.players.some((p) => p.photo);
  const [big, logo, photo] = await Promise.all([
    r.logos([t.logo], 320),
    r.logos([...opponents, ...(t.group ?? []).map((x) => t.logos[x.name])]),
    r.photos(t.players.map((p) => p.photo)),
  ]);

  r.hero(156, "Statistika ekipe", (top, bottom) => {
    crestTile(r, big(t.logo), t.name, M, bottom + 14, 88);
    const x = M + 88 + 18;
    const place = t.row && t.group ? t.group.indexOf(t.row) + 1 : null;
    const placeText = place ? `${place}.` : "";
    const placeW = place ? Math.max(r.width(placeText, 34, true), 60) : 0;
    if (place) {
      r.textRight(placeText, A4.w - M, top - 40, 34, { bold: true, color: P.gold });
      r.textRight(`mjesto od ${t.group!.length}`, A4.w - M, top - 54, 7.5, { color: P.onNavyMuted });
    }
    const last = heroTitle(r, t.name, x, top - 30, A4.w - M - x - placeW - 14);
    r.text([label, t.groupLabel].filter(Boolean).join("  ·  "), x, last - 17, 9.5, { color: P.onNavyMuted }, A4.w - M - x - placeW - 14);
    if (t.row) {
      const record = `${t.row.won}–${t.row.lost}`;
      r.text(record, x, last - 36, 13, { bold: true, color: P.onNavy });
      const rx = x + r.width(record, 13, true) + 6;
      r.text("pobjeda–poraza", rx, last - 35.5, 8, { color: P.onNavyMuted });
      if (t.row.form.length > 0) drawForm(r, t.row.form, rx + r.width("pobjeda–poraza", 8) + 14, last - 32, 11);
    }
  });

  const n = t.statGames;
  if (n > 0) {
    const { mine, theirs } = t;
    r.section("Prosjek po utakmici", 54, `utakmica s FIBA statistikom: ${n}`);
    r.tiles(
      [
        { label: "Poeni", value: fmt1(avg(mine.pts, n)), sub: `ukupno ${mine.pts}` },
        { label: "Primljeni", value: fmt1(avg(theirs.pts, n)), sub: `razlika ${signed(avg(mine.pts - theirs.pts, n))}` },
        { label: "Skokovi", value: fmt1(avg(mine.reb, n)), sub: `protivnik ${fmt1(avg(theirs.reb, n))}` },
        { label: "Asistencije", value: fmt1(avg(mine.ast, n)), sub: `protivnik ${fmt1(avg(theirs.ast, n))}` },
        { label: "Šut iz igre", value: pct(mine.fgm, mine.fga), sub: `protivnik ${pct(theirs.fgm, theirs.fga)}` },
        { label: "Trice", value: pct(mine.tpm, mine.tpa), sub: `${fmt1(avg(mine.tpm, n))} po utakmici` },
        { label: "Slobodna", value: pct(mine.ftm, mine.fta), sub: `protivnik ${pct(theirs.ftm, theirs.fta)}` },
        { label: "Izgubljene", value: fmt1(avg(mine.tov, n)), sub: `ukradene ${fmt1(avg(mine.stl, n))}` },
      ],
      4,
    );
  }

  if (t.players.length > 0) {
    r.section(`Igrači (${t.players.length})`, 18 + 18 * 3, "prosjek po utakmici");
    r.table<TeamReport["players"][number]>(
      [
        { label: "#", w: 24, align: "center", value: (p) => p.number ?? "", style: () => ({ color: P.muted }) },
        { label: "IGRAČ", align: "left", value: (p) => p.name, style: () => ({ bold: true }), ...(hasPhotos ? { image: (p) => photo(p.photo), round: true } : {}) },
        ...statCols(ROSTER_COLS, { U: 36, MIN: 30, PTS: 30 }, 29),
      ],
      t.players,
      { rowHeight: hasPhotos ? 19 : 16 },
    );
  }

  if (t.own.length > 0) {
    r.section(`Utakmice (${t.own.length})`, 18 + 16 * 3);
    r.table<FibaGameRow>(
      [
        { label: "DATUM", w: 72, align: "left", value: (g) => (g.starts_at ? `${formatWeekday(g.starts_at)}, ${gameDate(g.starts_at)}` : "—"), style: () => ({ color: P.muted }) },
        { label: "", w: 20, align: "center", value: (g) => (g.home_name === t.name ? "vs" : "@"), style: () => ({ color: P.faint }) },
        { label: "PROTIVNIK", align: "left", value: (g) => (g.home_name === t.name ? g.away_name : g.home_name), image: (g) => logo(g.home_name === t.name ? g.away_logo : g.home_logo) },
        {
          label: "REZULTAT",
          w: 66,
          align: "center",
          value: (g) => {
            const s = ownScore(g, t.name);
            return s ? `${s.own > s.opp ? "P" : "I"}  ${s.own}:${s.opp}` : g.starts_at ? formatTime(g.starts_at) : "—";
          },
          style: (g) => {
            const s = ownScore(g, t.name);
            return s ? { bold: true, color: s.own > s.opp ? P.win : P.loss } : { color: P.faint };
          },
        },
        { label: "PO ČETVRTINAMA", w: 150, align: "left", value: (g) => periodText(t.teamGames.get(g.id), g.home_name === t.name ? 1 : 2), style: () => ({ color: P.muted }) },
      ],
      t.own,
    );
  }

  if (t.group) {
    r.section(t.groupLabel ? `Tabela, ${t.groupLabel}` : "Tabela", 18 + 17 * 3);
    standingsTable(r, t.group, t.logos, logo, t.name);
  }
  r.legend(t.players.length > 0 ? ROSTER_COLS : [], t.group ? STANDINGS_LEGEND : []);
  return r.bytes();
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${fmt1(n)}`;

function ownScore(g: FibaGameRow, team: string) {
  if (g.home_score == null || g.away_score == null) return null;
  return g.home_name === team ? { own: g.home_score, opp: g.away_score } : { own: g.away_score, opp: g.home_score };
}

/** "18:20, 15:15, 20:11, 22:19", prvo ekipa sa strane `side` */
function periodText(teams: FibaTeamGame[] | undefined, side: 1 | 2 = 1) {
  const [home, away] = teams ?? [];
  if (!home || !away) return "";
  const [a, b] = side === 1 ? [home, away] : [away, home];
  return a.periods.map((x, i) => `${x}:${b.periods[i] ?? 0}`).join(", ");
}

// ───────── Tabela ─────────

const STANDINGS_LEGEND = [
  { label: "P", title: "Pobjede" },
  { label: "I", title: "Porazi" },
  { label: "K+ / K−", title: "Postignuti i primljeni koševi" },
  { label: "+/−", title: "Razlika" },
  { label: "B", title: "Bodovi" },
];

function standingsTable(r: Report, rows: FibaStandingRow[], logos: Record<string, string | null>, logo: Logo, own?: string) {
  r.table<FibaStandingRow>(
    [
      { label: "", w: 22, align: "center", value: (_, i) => `${i + 1}.`, style: (_, i) => ({ bold: true, color: i < 4 ? P.fg : P.faint }) },
      { label: "EKIPA", align: "left", value: (x) => x.name, image: (x) => logo(logos[x.name]), style: () => ({ bold: true }) },
      { label: "U", w: 24, value: (x) => x.played },
      { label: "P", w: 24, value: (x) => x.won },
      { label: "I", w: 24, value: (x) => x.lost },
      { label: "%", w: 34, value: (x) => (x.played ? pctText(x.won, x.played) : "–"), style: () => ({ color: P.muted }) },
      { label: "K+", w: 32, value: (x) => x.pointsFor, style: () => ({ color: P.muted }) },
      { label: "K−", w: 32, value: (x) => x.pointsAgainst, style: () => ({ color: P.muted }) },
      { label: "+/−", w: 32, value: (x) => plusMinusText(x.diff), style: (x) => ({ color: x.diff > 0 ? P.win : x.diff < 0 ? P.loss : P.muted }) },
      { label: "B", w: 26, value: (x) => x.points, style: () => ({ bold: true }) },
      { label: "DOM.", w: 32, value: (x) => `${x.home.won}–${x.home.lost}`, style: () => ({ color: P.muted }) },
      { label: "GOST", w: 32, value: (x) => `${x.away.won}–${x.away.lost}`, style: () => ({ color: P.muted }) },
      { label: "FORMA", w: 66, align: "center", draw: (_, x, left, mid) => drawForm(r, x.form, left + 7, mid) },
    ],
    rows,
    { rowHeight: 17, size: 8, highlight: (x) => x.teamId === own },
  );
}

// ───────── Kategorija ─────────

export async function categoryStatsPdf(c: CategoryReport) {
  const name = fibaCategoryLabel(c.category);
  const r = await Report.create(name, `Statistika, sezona ${c.season}`);
  const [logo, photo] = await Promise.all([
    r.logos([...Object.values(c.logos), ...c.teams.map((t) => t.logo), ...c.players.map((p) => p.logo)]),
    r.photos(c.leaders.map((l) => l.top[0].photo), 128, 128),
  ]);

  r.hero(124, "Statistika takmičenja", (top) => {
    const last = heroTitle(r, name, M, top - 30, W);
    r.text(`Sezona ${c.season}`, M, last - 18, 10.5, { color: P.onNavyMuted });
  });

  const { biggest } = c.overview;
  const margin = biggest ? Math.abs(biggest.home_score! - biggest.away_score!) : 0;
  r.tiles([
    { label: "Odigrano utakmica", value: String(c.finished.length), sub: c.scheduled.length > 0 ? `${c.scheduled.length} u rasporedu` : undefined },
    { label: "Koševa po utakmici", value: c.overview.scored ? fmt1(c.overview.average) : "—" },
    { label: "Igrača sa statistikom", value: String(c.players.length), sub: `${c.teams.length} ekipa` },
    { label: "Najveća razlika", value: biggest ? `+${margin}` : "—", sub: biggest ? `${biggest.home_score}:${biggest.away_score}, ${biggest.home_score! > biggest.away_score! ? biggest.home_name : biggest.away_name}` : undefined },
  ]);

  for (const g of c.groups) {
    r.section(g.label ? `Tabela, ${g.label}` : "Tabela", 18 + 17 * 3);
    standingsTable(r, g.rows, c.logos, logo);
  }

  if (c.leaders.length > 0) {
    const w = (W - 2 * GAP) / 3;
    const h = 134;
    r.section("Lideri", h);
    for (let i = 0; i < c.leaders.length; i += 3) {
      r.room(h);
      c.leaders.slice(i, i + 3).forEach((l, j) => leaderCard(r, l, M + j * (w + GAP), r.y, w, h, photo, logo));
      r.y -= h + GAP;
    }
    r.note(LEADERS_NOTE);
  }

  if (c.teams.length > 0) {
    r.section(`Ekipe (${c.teams.length})`, 18 + 17 * 3, "prosjek po utakmici");
    r.table<CategoryReport["teams"][number]>(
      [
        { label: "EKIPA", align: "left", value: (t) => t.name, image: (t) => logo(t.logo), style: () => ({ bold: true }) },
        { label: "U", w: 18, value: (t) => t.games, style: () => ({ color: P.muted }) },
        { label: "P–I", w: 27, value: (t) => `${t.won}–${t.games - t.won}`, style: () => ({ color: P.muted }) },
        ...statCols(TEAM_AVG_COLS, { PTS: 26, PRIM: 26, "+/−": 27 }, 22.5),
      ],
      c.teams,
      { rowHeight: 17, size: 7 },
    );
  }

  if (c.players.length > 0) {
    const players = [...c.players].sort((a, b) => avg(b.pts, b.games) - avg(a.pts, a.games) || b.games - a.games || a.name.localeCompare(b.name, "bs"));
    r.section(`Igrači (${players.length})`, 18 + 15 * 3, "prosjek po utakmici, po poenima");
    r.table<SeasonPlayer>(
      [
        { label: "", w: 22, value: (_, i) => i + 1, style: () => ({ color: P.faint }) },
        { label: "IGRAČ", align: "left", value: (p) => p.name, style: () => ({ bold: true }) },
        { label: "EKIPA", w: 104, align: "left", value: (p) => p.team, image: (p) => logo(p.logo), style: () => ({ color: P.muted }) },
        ...statCols(ROSTER_COLS, { U: 33, MIN: 26, PTS: 26 }, 24),
      ],
      players,
      { rowHeight: 14.5, size: 7 },
    );
  }

  gamesTable(r, `Rezultati (${c.finished.length})`, c.finished, logo, c.teamGames);
  gamesTable(r, `Raspored (${c.scheduled.length})`, c.scheduled, logo);
  r.legend(c.players.length > 0 ? ROSTER_COLS : [], c.teams.length > 0 ? TEAM_AVG_COLS : [], c.groups.length > 0 ? STANDINGS_LEGEND : []);
  return r.bytes();
}

function leaderCard(r: Report, l: CategoryReport["leaders"][number], x: number, top: number, w: number, h: number, photo: Logo, logo: Logo) {
  r.card(x, top, w, h, l.label);
  const [first, ...rest] = l.top;
  const d = 30;
  const cy = top - 42;
  // Fotografija s licence; igrač bez nje ima grb ekipe
  const face = photo(first.photo);
  const crest = logo(first.logo);
  if (face) drawClipped(r.page, face, x + 12, cy - d / 2, d, d, d / 2);
  else if (crest) drawContained(r.page, crest, x + 13, cy - d / 2 + 1, d - 2, d - 2);
  else r.page.drawCircle({ x: x + 12 + d / 2, y: cy, size: d / 2, color: P.panel });
  const value = l.text(first);
  const vw = r.width(value, 17, true);
  r.textRight(value, x + w - 12, cy - 3, 17, { bold: true, color: P.navy });
  if (l.sub) r.textRight(l.sub(first), x + w - 12, cy - 13, 7, { color: P.faint });
  const tx = x + 12 + d + 8;
  const tw = x + w - 12 - vw - 6 - tx;
  const names = wrap(first.name, r.f.bold, 8, tw).slice(0, 2);
  names.forEach((t, i) => r.text(t, tx, cy + (names.length > 1 ? 7 : 2) - i * 9.5, 8, { bold: true }, tw));
  r.text(first.team, tx, cy - (names.length > 1 ? 12 : 8), 6.8, { color: P.muted }, tw);
  r.page.drawRectangle({ x: x + 12, y: top - 63, width: w - 24, height: 0.5, color: P.line });
  rest.forEach((p, i) => {
    const y = top - 77 - i * 15;
    const v = l.text(p);
    r.text(`${i + 2}.`, x + 12, y, 7, { color: P.faint });
    r.textRight(v, x + w - 12, y, 8, { bold: true });
    const max = w - 24 - 14 - r.width(v, 8, true) - 8;
    const player = fit(p.name, r.f.regular, 7.5, max);
    r.text(player, x + 26, y, 7.5);
    const used = r.width(player, 7.5) + 5;
    if (max - used > 24) r.text(p.team, x + 26 + used, y, 6.5, { color: P.faint }, max - used);
  });
}

function gamesTable(r: Report, title: string, games: FibaGameRow[], logo: Logo, teamGames?: Map<number, FibaTeamGame[]>) {
  if (games.length === 0) return;
  const winner = (g: FibaGameRow, side: 1 | 2) => g.home_score != null && g.away_score != null && (side === 1 ? g.home_score > g.away_score : g.away_score > g.home_score);
  r.section(title, 18 + 16 * 3);
  r.table<FibaGameRow>(
    [
      { label: "DATUM", w: 62, align: "left", value: (g) => shortDate(g.starts_at), style: () => ({ color: P.muted }) },
      { label: "DOMAĆIN", align: "left", value: (g) => g.home_name, image: (g) => logo(g.home_logo), style: (g) => ({ bold: winner(g, 1) }) },
      { label: teamGames ? "REZULTAT" : "VRIJEME", w: 54, align: "center", value: (g) => (teamGames ? `${g.home_score ?? "–"}:${g.away_score ?? "–"}` : g.starts_at ? formatTime(g.starts_at) : "—"), style: () => ({ bold: true }) },
      { label: "GOST", align: "left", value: (g) => g.away_name, image: (g) => logo(g.away_logo), style: (g) => ({ bold: winner(g, 2) }) },
      ...(teamGames ? [{ label: "PO ČETVRTINAMA", w: 122, align: "left" as const, value: (g: FibaGameRow) => periodText(teamGames.get(g.id)), style: () => ({ color: P.muted }) }] : []),
    ],
    games,
  );
}

// ───────── Utakmica ─────────

const STATE = { live: "uživo", finished: "završena", scheduled: "zakazana" } as const;

export async function gameStatsPdf({ game, startsAt, category, match }: GameReport) {
  const { home, away } = game;
  const r = await Report.create(`${home.name} – ${away.name}`, "Statistika utakmice");
  const logo = await r.logos([home.logo, away.logo], 256);

  r.hero(176, "Statistika utakmice", (top, bottom) => {
    const mid = A4.w / 2;
    const meta = [fibaCategoryLabel(category), startsAt && `${formatWeekday(startsAt)}, ${formatDate(isoToSarajevo(startsAt).date)} u ${formatTime(startsAt)}`, match?.competition && `utakmica ${match.number}`].filter(Boolean).join("  ·  ");
    centeredIn(r.page, fit(meta, r.f.regular, 8.5, W), r.f.regular, 8.5, M, A4.w - M, top - 6, P.onNavyMuted);
    const score = `${home.score} : ${away.score}`;
    centeredIn(r.page, score, r.f.bold, 36, 0, A4.w, top - 58, P.onNavy);
    const state = game.state === "live" ? `uživo, ${periodShort(game.period)} ${game.clock}` : home.periods.length > 4 ? `završena poslije ${home.periods.length - 4}. produžetka` : STATE[game.state];
    centeredIn(r.page, state, r.f.regular, 8.5, 0, A4.w, top - 74, game.state === "live" ? P.gold : P.onNavyMuted);
    for (const [t, from] of [[home, M], [away, mid + 85]] as const) {
      const to = from + (mid - 85 - M);
      crestTile(r, logo(t.logo), t.name, (from + to) / 2 - 27, top - 74, 54);
      const size = sizeToFit(t.name, r.f.bold, 12, 8.5, to - from);
      centeredIn(r.page, fit(t.name, r.f.bold, size, to - from), r.f.bold, size, from, to, bottom + 16, P.onNavy);
    }
  });

  periodsTable(r, home, away);
  const people = [...game.officials.map((o) => `${o.role}: ${o.name}`), game.attendance ? `Gledalaca: ${game.attendance}` : ""].filter(Boolean).join("   ·   ");
  if (people) {
    r.y += 8;
    r.note(people);
  }
  boxScore(r, home);
  boxScore(r, away);
  comparison(r, game);
  r.legend([{ label: "MIN", title: "Minute" }], BOX_COLS, [{ label: "+/−", title: "Plus/minus" }, { label: "K", title: "Kapiten" }]);
  return r.bytes();
}

function periodsTable(r: Report, home: FibaTeam, away: FibaTeam) {
  const count = Math.max(home.periods.length, away.periods.length);
  if (count === 0) return;
  r.table<FibaTeam>(
    [
      { label: "PO ČETVRTINAMA", align: "left", value: (t) => t.name, style: () => ({ bold: true }) },
      ...Array.from({ length: count }, (_, i): Col<FibaTeam> => ({ label: periodShort(i + 1), w: 40, align: "center", value: (t) => t.periods[i] ?? 0 })),
      { label: "UKUPNO", w: 56, align: "center", value: (t) => t.score, style: () => ({ bold: true }) },
    ],
    [home, away],
    { rowHeight: 17, size: 8.5 },
  );
}

type BoxRow = { player: FibaPlayer | null; kind: "player" | "total" | "pct" };

function boxScore(r: Report, team: FibaTeam) {
  if (team.players.length === 0) return;
  const rows: BoxRow[] = [...team.players.map((player) => ({ player, kind: "player" as const })), { player: null, kind: "total" }, { player: null, kind: "pct" }];
  const best = Math.max(...team.players.map((p) => p.pts));
  const rowH = 14;
  // Box score jedne ekipe ostaje cijeli na strani
  r.section(team.name, 18 + rowH * rows.length, team.coach ? `Trener: ${properName(team.coach)}` : undefined);
  r.table<BoxRow>(
    [
      { label: "#", w: 20, align: "center", value: (x) => x.player?.number ?? "", style: () => ({ color: P.muted }) },
      { label: "IGRAČ", align: "left", value: (x) => (x.player ? `${x.player.name}${x.player.captain ? " (K)" : ""}` : x.kind === "total" ? "Ekipa" : "Procenat") },
      { label: "MIN", w: 27, value: (x) => x.player?.minutes ?? "", style: () => ({ color: P.muted }) },
      ...BOX_COLS.map((c): Col<BoxRow> => ({
        label: c.label,
        w: { fg2: 27, tp: 27, fg: 30, ft: 27, pts: 21, eff: 21 }[c.key] ?? 18,
        value: (x) => (x.player ? c.value(x.player) : x.kind === "pct" ? (c.pct?.(team.totals) ?? "") : c.key === "fd" ? "" : c.value(team.totals)),
        style: (x) => (x.player && c.key === "pts" ? { bold: true, color: best > 0 && x.player.pts === best ? P.navy : undefined } : x.kind === "pct" ? { color: P.muted } : undefined),
      })),
      { label: "+/−", w: 22, value: (x) => (x.player ? plusMinusText(x.player.plusMinus) : ""), style: () => ({ color: P.muted }) },
    ],
    rows,
    {
      rowHeight: rowH,
      size: 7,
      strong: (x) => x.kind === "total",
      highlight: (x) => x.kind === "total",
      span: (x) => (x.player?.minutes === "0:00" ? { from: 2, text: "Nije ulazio u igru" } : null),
      rule: (x, i) => Boolean(x.player?.starter && !team.players[i + 1]?.starter) || i === team.players.length - 1,
    },
  );
}

/** Poređenje ekipa trakama i najbolji igrači obje ekipe */
function comparison(r: Report, game: GameReport["game"]) {
  const { home, away } = game;
  const rows = compareRows(game);
  const rowH = 19;
  const h = 34 + rows.length * rowH + 6;
  r.section("Poređenje ekipa", h);
  const top = r.y;
  const w = Math.round(W * 0.6);
  roundRect(r.page, M, top - h, w, h, 6, { color: P.white, borderColor: P.line, borderWidth: 0.8 });
  const half = (w - 24) / 2 - 6;
  r.text(home.name, M + 12, top - 17, 8.5, { bold: true }, half);
  const awayName = fit(away.name, r.f.bold, 8.5, half);
  r.textRight(awayName, M + w - 12, top - 17, 8.5, { bold: true });
  rows.forEach((x, i) => {
    const y = top - 34 - i * rowH;
    r.text(x.homeText, M + 12, y, 8, { bold: x.homeBetter, color: x.homeBetter ? P.fg : P.muted });
    centeredIn(r.page, x.label, r.f.regular, 7.5, M, M + w, y, P.muted);
    r.textRight(x.awayText, M + w - 12, y, 8, { bold: x.awayBetter, color: x.awayBetter ? P.fg : P.muted });
    const bar = w - 24 - 3;
    r.page.drawRectangle({ x: M + 12, y: y - 7, width: bar * x.share, height: 2.6, color: x.homeBetter ? P.navy : P.navySoft });
    r.page.drawRectangle({ x: M + 15 + bar * x.share, y: y - 7, width: bar * (1 - x.share), height: 2.6, color: x.awayBetter ? P.navy : P.navySoft });
  });

  const lx = M + w + GAP;
  const lw = W - w - GAP;
  const lh = (h - GAP * (GAME_LEADERS.length - 1)) / GAME_LEADERS.length;
  GAME_LEADERS.forEach((l, i) => {
    const ty = r.card(lx, top - i * (lh + GAP), lw, lh, l.label);
    [home, away].forEach((t, j) => {
      const best = [...t.players].sort((a, b) => l.value(b) - l.value(a))[0];
      if (!best) return;
      const y = ty - 9 - j * 25;
      r.textRight(String(l.value(best)), lx + lw - 12, y - 4, 14, { bold: true, color: P.navy });
      r.text(best.name, lx + 12, y, 8.5, { bold: true }, lw - 60);
      r.text(t.name, lx + 12, y - 9.5, 7, { color: P.muted }, lw - 60);
    });
  });
  r.y = top - h - 16;
}
