// PDF dostupnosti za turnir (A4): svaki dan na svojoj strani, posebno sudije pa pomoćne sudije, svaki dio podijeljen na dostupne (s vremenom),
// one koji su javili da nisu dostupni i one bez unosa. Font i zaglavlje kao satnice (schedule-pdf).
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import type { DayAvailability, Tournament, TournamentOfficial } from "@/lib/data/tournaments";
import { formatDate, isoToSarajevo, WEEKDAYS_LONG } from "@/lib/format";
import { A4, asset, C, drawPageHeader, fit, M, upper, W, type Fonts } from "@/lib/schedule-pdf";

export type TournamentRole = "svi" | "sudije" | "pomocne";

const ROW = 17;
const GAP = 12; // razmak između dvije kolone
const COL = (W - GAP) / 2;
const MINT = rgb(0.047, 0.506, 0.322);
const CREST = rgb(0.729, 0.106, 0.165);

const STATUS = [
  { key: "dostupan", label: "DOSTUPNI", color: MINT },
  { key: "ne", label: "NISU DOSTUPNI", color: CREST },
  { key: "nema", label: "BEZ UNOSA", color: C.faint },
] as const;
type StatusKey = (typeof STATUS)[number]["key"];

const statusOf = (a?: DayAvailability): StatusKey => (!a ? "nema" : a.available ? "dostupan" : "ne");

/** Isti tekst kao ćelija tabele na stranici */
const timeLabel = (a: DayAvailability) => (a.from && a.to ? `${a.from}–${a.to}` : a.from ? `od ${a.from}` : a.to ? `do ${a.to}` : "Cijeli dan");

const isTableOnly = (p: TournamentOfficial) => p.is_table && !p.is_referee;

/** "NEDJELJA, 27. 12. 2026." */
function dayTitle(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return `${upper(WEEKDAYS_LONG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()])}, ${formatDate(day)}`;
}

function daysRange(days: string[]) {
  return days.length === 1 ? formatDate(days[0]) : `${formatDate(days[0])} – ${formatDate(days.at(-1)!)}`;
}

export const ROLE_TITLE: Record<TournamentRole, string> = {
  svi: "Dostupnost sudija i pomoćnih sudija",
  sudije: "Dostupnost sudija",
  pomocne: "Dostupnost pomoćnih sudija",
};

export async function tournamentPdf({
  tournament: t,
  officials,
  availability,
  role,
}: {
  tournament: Tournament;
  officials: TournamentOfficial[];
  availability: DayAvailability[];
  role: TournamentRole;
}) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${t.name} — ${ROLE_TITLE[role]}`);
  doc.setAuthor("Košarkaški savez Kantona Sarajevo");

  const [regular, bold, crest] = await Promise.all([
    asset("src/app/_og/Geist-500.woff").then((b) => doc.embedFont(b, { subset: true })),
    asset("src/app/_og/Geist-700.woff").then((b) => doc.embedFont(b, { subset: true })),
    asset("public/brand/ksks-logo-1024.png").then((b) => doc.embedPng(b)),
  ]);
  const f = { regular, bold };

  // Sudije i pomoćne sudije su odvojeni dijelovi svakog dana (sudija koji je i pomoćni ide među sudije, kao u tabeli)
  const sections = [
    { title: "SUDIJE", people: officials.filter((p) => p.is_referee), show: role !== "pomocne" },
    { title: "POMOĆNE SUDIJE", people: officials.filter(isTableOnly), show: role !== "sudije" },
  ].filter((s) => s.show);
  const get = new Map(availability.map((a) => [`${a.profile_id}|${a.day}`, a]));
  const header = { league: ROLE_TITLE[role], season: null, title: t.name, dates: daysRange(t.days), dateLabel: "DANI TURNIRA" };
  const bottom = M + 24;

  for (const day of t.days) {
    let page = doc.addPage([A4.w, A4.h]);
    let y = drawPageHeader(page, f, crest, header);
    y = drawDayBar(page, f, dayTitle(day), y);
    const newPage = () => {
      page = doc.addPage([A4.w, A4.h]);
      y = drawPageHeader(page, f, crest, header);
      y = drawDayBar(page, f, `${dayTitle(day)} (nastavak)`, y);
    };

    sections.forEach((sec, si) => {
      const groups = STATUS.map((st) => ({
        ...st,
        people: sec.people
          .map((p) => ({ p, a: get.get(`${p.id}|${day}`) }))
          .filter(({ a }) => statusOf(a) === st.key)
          // Dostupni: cijeli dan pa po satu početka
          .sort((x, z) => (st.key === "dostupan" ? (x.a?.from ?? "").localeCompare(z.a?.from ?? "") : 0) || x.p.full_name.localeCompare(z.p.full_name, "bs")),
      }));
      const counts = groups.map((g) => `${g.label.charAt(0)}${g.label.slice(1).toLocaleLowerCase("bs")} ${g.people.length}`).join("  ·  ");
      const heading = (more = "") => {
        y = drawSectionHeading(page, f, `${sec.title}${more}`, more ? "" : counts, y);
      };

      if (si > 0) y -= 10;
      // Naslov dijela ne ostaje sam na dnu strane
      if (y - 30 - 20 - ROW < bottom) newPage();
      heading();
      if (sec.people.length === 0) {
        page.drawText("Nema aktivnih osoba s ovom ulogom.", { x: M, y: y - 12, size: 9.5, font: f.regular, color: C.muted });
        y -= 30;
        return;
      }

      for (const g of groups) {
        if (g.people.length === 0) continue;
        const label = (more = "") => {
          page.drawText(`${g.label} (${g.people.length})${more}`, { x: M, y: y - 12, size: 8.5, font: f.bold, color: g.color });
          y -= 20;
        };
        if (y - 20 - ROW < bottom) {
          newPage();
          heading(" – nastavak");
        }
        label();
        for (let i = 0; i < g.people.length; i += 2) {
          if (y - ROW < bottom) {
            newPage();
            heading(" – nastavak");
            label(" – nastavak");
          }
          if ((i / 2) % 2 === 0) page.drawRectangle({ x: M, y: y - ROW, width: W, height: ROW, color: C.panel2 });
          g.people.slice(i, i + 2).forEach(({ p, a }, j) => drawPerson(page, f, p, a, M + j * (COL + GAP), y));
          y -= ROW;
        }
        y -= 14;
      }
    });
  }

  // Podnožje: savez i vrijeme izrade lijevo, broj strane desno
  const now = isoToSarajevo(new Date().toISOString());
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(`Košarkaški savez Kantona Sarajevo  ·  stanje ${formatDate(now.date)} u ${now.time}`, { x: M, y: M - 14, size: 7.5, font: f.regular, color: C.faint });
    const label = `Strana ${i + 1} / ${pages.length}`;
    p.drawText(label, { x: A4.w - M - f.regular.widthOfTextAtSize(label, 7.5), y: M - 14, size: 7.5, font: f.regular, color: C.faint });
  });

  return doc.save();
}

/** Traka dana preko cijele širine; vraća vrh sadržaja ispod */
function drawDayBar(page: PDFPage, f: Fonts, title: string, y: number) {
  const h = 30;
  page.drawRectangle({ x: M, y: y - h, width: W, height: h, color: C.panel2, borderColor: C.frame, borderWidth: 0.8 });
  page.drawText(fit(title, f.bold, 12, W - 24), { x: M + 12, y: y - h / 2 - 4, size: 12, font: f.bold, color: C.fg });
  return y - h - 16;
}

/** Naslov dijela (SUDIJE / POMOĆNE SUDIJE) s brojem po stanju desno i linijom ispod */
function drawSectionHeading(page: PDFPage, f: Fonts, title: string, counts: string, y: number) {
  const countsW = counts ? f.regular.widthOfTextAtSize(counts, 8.5) : 0;
  page.drawText(fit(title, f.bold, 12, W - countsW - 16), { x: M, y: y - 13, size: 12, font: f.bold, color: C.fg });
  if (counts) page.drawText(counts, { x: M + W - countsW, y: y - 12, size: 8.5, font: f.regular, color: C.muted });
  page.drawLine({ start: { x: M, y: y - 20 }, end: { x: M + W, y: y - 20 }, thickness: 1, color: C.fg });
  return y - 30;
}

/** Jedna osoba u koloni: ime (sudija koji je i pomoćni ima oznaku) i vrijeme dostupnosti desno */
function drawPerson(page: PDFPage, f: Fonts, p: TournamentOfficial, a: DayAvailability | undefined, x: number, y: number) {
  const ty = y - ROW / 2 - 3.2;
  const detail = a?.available ? timeLabel(a) : "";
  const detailW = detail ? f.bold.widthOfTextAtSize(detail, 9) : 0;
  if (detail) page.drawText(detail, { x: x + COL - 8 - detailW, y: ty, size: 9, font: f.bold, color: MINT });

  const tag = p.is_referee && p.is_table ? "i pomoćni sudija" : "";
  const tagW = tag ? f.regular.widthOfTextAtSize(tag, 7.5) + 6 : 0;
  const name = fit(p.full_name, f.regular, 9.5, COL - 16 - detailW - tagW - 8);
  page.drawText(name, { x: x + 8, y: ty, size: 9.5, font: f.regular, color: C.fg });
  if (tag) page.drawText(tag, { x: x + 8 + f.regular.widthOfTextAtSize(name, 9.5) + 6, y: ty + 0.5, size: 7.5, font: f.regular, color: C.faint });
}
