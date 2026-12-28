// Dijelovi PDF-a statistike (A4): zaglavlje, sekcije, pločice s brojkama, tabele koje se nastavljaju na sljedeću stranu
// i slike. Izvještaji su u stats-pdf.ts. Font je Geist iz src/app/_og (standardni PDF fontovi nemaju č, ć, đ).
import fontkit from "@pdf-lib/fontkit";
import { appendBezierCurve, clip, closePath, endPath, lineTo, moveTo, PDFDocument, popGraphicsState, pushGraphicsState, rgb, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import sharp from "sharp";
import { formatDate, todayISO } from "@/lib/format";
import { A4, asset, centeredIn, drawContained, fit, sizeToFit, upper, wrap, type Fonts } from "@/lib/schedule-pdf";

export const M = 30; // margina
export const W = A4.w - 2 * M;
export const GAP = 10;
const BOTTOM = 40;
const ORG = "Košarkaški savez Kantona Sarajevo";

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

/** Boje iz grba KSKS (teget, zlatna, bordo) i neutralne; zelena/crvena samo za pobjedu i poraz */
export const P = {
  navy: hex("#1f1a45"),
  navySoft: hex("#b9b6d0"),
  gold: hex("#c0a062"),
  onNavy: hex("#ffffff"),
  onNavyMuted: hex("#c3c0d8"),
  fg: hex("#0f0f11"),
  muted: hex("#5c5c66"),
  faint: hex("#6b7280"),
  line: hex("#e2e5e9"),
  panel: hex("#f4f5f8"),
  own: hex("#efeaf9"),
  win: hex("#16803c"),
  loss: hex("#c02020"),
  white: hex("#ffffff"),
};

// ───────── Slike ─────────

async function fetchBytes(url: string) {
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Grb: PNG obrezan na vidljivi dio (sharp čita i WebP/SVG); slika koja se ne može pročitati se izostavi */
async function embedLogo(doc: PDFDocument, url: string, px: number) {
  const bytes = await fetchBytes(url);
  if (!bytes) return null;
  try {
    const trimmed = await sharp(bytes, { failOn: "none" }).trim().png().toBuffer().catch(() => bytes);
    return await doc.embedPng(await sharp(trimmed, { failOn: "none" }).resize({ width: px, height: px, fit: "inside", withoutEnlargement: true }).png().toBuffer());
  } catch {
    return null;
  }
}

/** Fotografija s licence, izrezana na omjer okvira (lice je u gornjem dijelu) */
async function embedPhoto(doc: PDFDocument, url: string, w: number, h: number) {
  const bytes = await fetchBytes(url);
  if (!bytes) return null;
  try {
    const upright = await sharp(bytes, { failOn: "none" }).rotate().flatten({ background: "#ffffff" }).toBuffer({ resolveWithObject: true });
    const { width, height } = upright.info;
    const s = Math.min(width / w, height / h);
    const cw = Math.max(1, Math.floor(w * s));
    const ch = Math.max(1, Math.floor(h * s));
    const jpg = await sharp(upright.data)
      .extract({ left: Math.floor((width - cw) / 2), top: Math.floor((height - ch) * 0.2), width: cw, height: ch })
      .resize({ width: w, height: h })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    return await doc.embedJpg(jpg);
  } catch {
    return null;
  }
}

// ───────── Oblici ─────────

const K = 0.5523;

/** Pravougaonik zaobljenih uglova; (x, y) = donji lijevi ugao */
export function roundRect(page: PDFPage, x: number, y: number, w: number, h: number, r: number, opts: { color?: RGB; borderColor?: RGB; borderWidth?: number }) {
  if (w <= 0 || h <= 0) return;
  const q = Math.min(r, w / 2, h / 2);
  // SVG osa y ide prema dolje, od gornjeg lijevog ugla
  const path = `M ${q} 0 H ${w - q} Q ${w} 0 ${w} ${q} V ${h - q} Q ${w} ${h} ${w - q} ${h} H ${q} Q 0 ${h} 0 ${h - q} V ${q} Q 0 0 ${q} 0 Z`;
  page.drawSvgPath(path, { x, y: y + h, ...opts });
}

/** Slika odsječena na zaobljen okvir (r = pola širine: krug) */
export function drawClipped(page: PDFPage, image: PDFImage, x: number, y: number, w: number, h: number, r: number) {
  const k = r * (1 - K);
  page.pushOperators(
    pushGraphicsState(),
    moveTo(x + r, y),
    lineTo(x + w - r, y),
    appendBezierCurve(x + w - k, y, x + w, y + k, x + w, y + r),
    lineTo(x + w, y + h - r),
    appendBezierCurve(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h),
    lineTo(x + r, y + h),
    appendBezierCurve(x + k, y + h, x, y + h - k, x, y + h - r),
    lineTo(x, y + r),
    appendBezierCurve(x, y + k, x + k, y, x + r, y),
    closePath(),
    clip(),
    endPath(),
  );
  page.drawImage(image, { x, y, width: w, height: h });
  page.pushOperators(popGraphicsState());
}

// ───────── Izvještaj ─────────

type Style = { bold?: boolean; color?: RGB };

export type Col<T> = {
  label: string;
  /** Bez širine: kolona uzima preostali prostor */
  w?: number;
  align?: "left" | "center";
  value?: (row: T, i: number) => string | number;
  style?: (row: T, i: number) => Style | undefined;
  /** Slika ispred teksta (grb ili fotografija u krugu); red bez slike dobije krug, tekst ostaje poravnat */
  image?: (row: T) => PDFImage | null | undefined;
  round?: boolean;
  /** Vlastiti crtež umjesto teksta; mid = sredina reda */
  draw?: (page: PDFPage, row: T, x: number, mid: number, w: number) => void;
};

export type Tile = { label: string; value: string; sub?: string; sub2?: string };

type TableOptions<T> = {
  rowHeight?: number;
  size?: number;
  highlight?: (row: T) => boolean;
  strong?: (row: T) => boolean;
  /** Tekst umjesto brojki od date kolone nadalje (npr. "Nije ulazio u igru") */
  span?: (row: T) => { from: number; text: string } | null;
  /** Deblja linija ispod reda */
  rule?: (row: T, i: number) => boolean;
};

const HEAD_H = 18;
const PAD = 4;

export class Report {
  page!: PDFPage;
  y = 0;
  private constructor(
    readonly doc: PDFDocument,
    readonly f: Fonts,
    private readonly crest: PDFImage,
    private readonly title: string,
    private readonly subtitle: string,
  ) {}

  /** `title` i `subtitle` su i zaglavlje svake sljedeće strane */
  static async create(title: string, subtitle: string) {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    doc.setTitle(`${title} — ${subtitle}`);
    doc.setAuthor(ORG);
    doc.setLanguage("bs");
    // tnum: cifre jednake širine, da se kolone poravnaju
    const font = (file: string) => asset(`src/app/_og/${file}`).then((b) => doc.embedFont(b, { subset: true, features: { tnum: true } }));
    const [regular, bold, crest] = await Promise.all([font("Geist-500.woff"), font("Geist-700.woff"), asset("public/brand/ksks-logo-1024.png").then((b) => sharp(b).trim().resize({ height: 240 }).png().toBuffer()).then((b) => doc.embedPng(b))]);
    return new Report(doc, { regular, bold }, crest, title, subtitle);
  }

  /** Grbovi po adresi (svaki se preuzme jednom); px = veličina u pikselima */
  async logos(urls: (string | null | undefined)[], px = 96) {
    const unique = [...new Set(urls.filter((u): u is string => Boolean(u)))];
    const images = await Promise.all(unique.map((u) => embedLogo(this.doc, u, px)));
    const byUrl = new Map(unique.map((u, i) => [u, images[i]]));
    return (url: string | null | undefined) => (url ? byUrl.get(url) ?? null : null);
  }

  async photos(urls: (string | null | undefined)[], w = 96, h = 96) {
    const unique = [...new Set(urls.filter((u): u is string => Boolean(u)))];
    const images = await Promise.all(unique.map((u) => embedPhoto(this.doc, u, w, h)));
    const byUrl = new Map(unique.map((u, i) => [u, images[i]]));
    return (url: string | null | undefined) => (url ? byUrl.get(url) ?? null : null);
  }

  text(text: string, x: number, y: number, size: number, style: Style = {}, maxW = Infinity) {
    const font = style.bold ? this.f.bold : this.f.regular;
    this.page.drawText(maxW === Infinity ? text : fit(text, font, size, maxW), { x, y, size, font, color: style.color ?? P.fg });
  }

  textRight(text: string, right: number, y: number, size: number, style: Style = {}) {
    this.text(text, right - this.width(text, size, style.bold), y, size, style);
  }

  width(text: string, size: number, bold?: boolean) {
    return (bold ? this.f.bold : this.f.regular).widthOfTextAtSize(text, size);
  }

  /** Prva strana: tamno zaglavlje preko cijele širine, sadržaj crta `draw` (top = vrh, h = visina) */
  hero(h: number, kind: string, draw: (top: number, bottom: number) => void) {
    this.page = this.doc.addPage([A4.w, A4.h]);
    const bottom = A4.h - h;
    this.page.drawRectangle({ x: 0, y: bottom, width: A4.w, height: h, color: P.navy });
    this.page.drawRectangle({ x: 0, y: bottom - 3, width: A4.w, height: 3, color: P.gold });
    drawContained(this.page, this.crest, M, A4.h - 41, 18, 23);
    this.text(upper(ORG), M + 26, A4.h - 28, 7.5, { bold: true, color: P.onNavy });
    this.text(kind, M + 26, A4.h - 38, 7.5, { color: P.onNavyMuted });
    this.textRight(formatDate(todayISO()), A4.w - M, A4.h - 33, 8, { color: P.onNavyMuted });
    draw(A4.h - 52, bottom);
    this.y = bottom - 3 - 20;
  }

  newPage() {
    this.page = this.doc.addPage([A4.w, A4.h]);
    const top = A4.h - 26;
    drawContained(this.page, this.crest, M, top - 20, 16, 20);
    const right = this.width(this.subtitle, 8);
    this.text(this.title, M + 24, top - 14, 10, { bold: true }, W - 24 - right - 16);
    this.textRight(this.subtitle, A4.w - M, top - 14, 8, { color: P.muted });
    this.page.drawRectangle({ x: M, y: top - 28, width: W, height: 1.2, color: P.gold });
    this.y = top - 46;
  }

  /** Nova strana kad `h` ne stane do dna */
  room(h: number) {
    if (this.y - h < BOTTOM) this.newPage();
  }

  /** Naslov sekcije; ne ostaje sam na dnu strane (`next` = visina onoga što mora biti uz njega) */
  section(title: string, next: number, note?: string) {
    this.room(24 + next);
    this.page.drawRectangle({ x: M, y: this.y - 11.5, width: 3, height: 12, color: P.gold });
    this.text(title, M + 9, this.y - 10, 12, { bold: true }, W - 9 - (note ? this.width(note, 7.5) + 12 : 0));
    if (note) this.textRight(note, M + W, this.y - 9.5, 7.5, { color: P.faint });
    this.y -= 22;
  }

  /** Kartica (bijela, tanka ivica) s malim naslovom; vraća vrh sadržaja */
  card(x: number, top: number, w: number, h: number, title: string) {
    roundRect(this.page, x, top - h, w, h, 6, { color: P.white, borderColor: P.line, borderWidth: 0.8 });
    this.text(title, x + 12, top - 17, 8.5, { bold: true }, w - 24);
    return top - 28;
  }

  /** Red pločica s velikim brojkama */
  tiles(tiles: Tile[], perRow = tiles.length) {
    const h = tiles.some((t) => t.sub2) ? 63 : 54;
    const gap = 7;
    const w = (W - gap * (perRow - 1)) / perRow;
    for (let i = 0; i < tiles.length; i += perRow) {
      this.room(h);
      tiles.slice(i, i + perRow).forEach((t, j) => {
        const x = M + j * (w + gap);
        roundRect(this.page, x, this.y - h, w, h, 6, { color: P.panel });
        this.text(t.label, x + 10, this.y - 15, 7.5, { color: P.muted }, w - 16);
        const size = sizeToFit(t.value, this.f.bold, 18, 9, w - 18);
        this.text(t.value, x + 10, this.y - 34, size, { bold: true, color: P.navy });
        if (t.sub) this.text(t.sub, x + 10, this.y - 46, 7, { color: P.faint }, w - 14);
        if (t.sub2) this.text(t.sub2, x + 10, this.y - 55, 6.5, { color: P.faint }, w - 14);
      });
      this.y -= h + gap;
    }
    this.y -= 12;
  }

  /** Tabela; zaglavlje se ponavlja na svakoj strani, predugačak tekst se smanji pa skrati */
  table<T>(cols: Col<T>[], rows: T[], opts: TableOptions<T> = {}) {
    const rowH = opts.rowHeight ?? 16;
    const base = opts.size ?? 7.5;
    const fixed = cols.reduce((s, c) => s + (c.w ?? 0), 0);
    const flex = (W - fixed) / Math.max(1, cols.filter((c) => c.w == null).length);
    const widths = cols.map((c) => c.w ?? flex);
    const xs = widths.map((_, i) => M + widths.slice(0, i).reduce((s, w) => s + w, 0));
    const place = (text: string, c: Col<T>, i: number, y: number, size: number, style: Style, inset = 0) => {
      const font = style.bold ? this.f.bold : this.f.regular;
      const max = widths[i] - inset - (c.align === "left" ? PAD : 2);
      const s = sizeToFit(text, font, size, size - 1.5, max);
      const t = fit(text, font, s, max);
      const tw = font.widthOfTextAtSize(t, s);
      const x = c.align === "left" ? xs[i] + inset : c.align === "center" ? xs[i] + (widths[i] - tw) / 2 : xs[i] + widths[i] - PAD - tw;
      this.page.drawText(t, { x, y, size: s, font, color: style.color ?? P.fg });
    };
    const head = () => {
      roundRect(this.page, M, this.y - HEAD_H, W, HEAD_H, 4, { color: P.navy });
      cols.forEach((c, i) => c.label && place(c.label, c, i, this.y - HEAD_H / 2 - 2.3, 6.5, { bold: true, color: P.onNavy }, c.align === "left" ? 6 : 0));
      this.y -= HEAD_H;
    };

    this.room(HEAD_H + rowH * Math.min(rows.length, 2));
    head();
    rows.forEach((row, r) => {
      // Zadnji red ne prelazi sam na novu stranu
      const left = rows.length - r;
      if (this.y - rowH < BOTTOM || (left === 2 && r > 0 && this.y - 2 * rowH < BOTTOM)) {
        this.newPage();
        head();
      }
      const mid = this.y - rowH / 2;
      const strong = opts.strong?.(row) ?? false;
      if (opts.highlight?.(row)) this.page.drawRectangle({ x: M, y: this.y - rowH, width: W, height: rowH, color: P.own });
      const span = opts.span?.(row) ?? null;
      cols.forEach((c, i) => {
        if (span && i >= span.from) {
          if (i === span.from) this.text(span.text, xs[i] + 6, mid - base * 0.35, base, { color: P.faint });
          return;
        }
        if (c.draw) return c.draw(this.page, row, xs[i], mid, widths[i]);
        let inset = c.align === "left" ? 6 : 0;
        if (c.image) {
          const d = rowH - 4;
          const image = c.image(row);
          if (c.round) {
            if (image) drawClipped(this.page, image, xs[i] + 6, mid - d / 2, d, d, d / 2);
            else this.page.drawCircle({ x: xs[i] + 6 + d / 2, y: mid, size: d / 2, color: P.panel });
          } else if (image) drawContained(this.page, image, xs[i] + 6, mid - d / 2, d + 2, d);
          else this.page.drawCircle({ x: xs[i] + 7 + d / 2, y: mid, size: d * 0.36, color: P.line });
          inset += d + 7;
        }
        const text = String(c.value?.(row, r) ?? "");
        const style = c.style?.(row, r);
        if (text) place(text, c, i, mid - base * 0.35, base, { bold: strong || style?.bold, color: style?.color ?? (span ? P.faint : undefined) }, inset);
      });
      const heavy = opts.rule?.(row, r) ?? false;
      this.page.drawRectangle({ x: M, y: this.y - rowH, width: W, height: heavy ? 0.9 : 0.5, color: heavy ? P.faint : P.line });
      this.y -= rowH;
    });
    this.y -= 18;
  }

  /** Sitna napomena preko cijele širine */
  note(text: string) {
    const lines = wrap(text, this.f.regular, 7, W);
    this.room(lines.length * 9.5);
    lines.forEach((l, i) => this.text(l, M, this.y - 7 - i * 9.5, 7, { color: P.faint }));
    this.y -= lines.length * 9.5 + 14;
  }

  /** Objašnjenje skraćenica iz tabela (svaka jednom) */
  legend(...cols: { label: string; title: string }[][]) {
    const seen = new Map(cols.flat().map((c) => [c.label, c.title.replace(/ po utakmici$/, "").toLocaleLowerCase("bs")]));
    this.note(`Skraćenice: ${[...seen].map(([label, title]) => `${label} – ${title}`).join("; ")}. Izvor: FIBA LiveStats.`);
  }

  /** Podnožje na svim stranama i gotov PDF */
  async bytes() {
    const pages = this.doc.getPages();
    pages.forEach((page, i) => {
      this.page = page;
      this.text(`${ORG}  ·  ${this.title}`, M, 20, 7, { color: P.faint }, W - 80);
      this.textRight(`Strana ${i + 1} / ${pages.length}`, A4.w - M, 20, 7, { color: P.faint });
    });
    return this.doc.save();
  }
}

/** Zadnjih 5: P (pobjeda) / I (poraz) u obojenim kvadratićima */
export function drawForm(r: Report, form: boolean[], x: number, mid: number, d = 9) {
  form.forEach((won, i) => {
    const left = x + i * (d + 2);
    roundRect(r.page, left, mid - d / 2, d, d, 2, { color: won ? P.win : P.loss });
    centeredIn(r.page, won ? "P" : "I", r.f.bold, d * 0.65, left, left + d, mid - d * 0.23, P.white);
  });
}

export function pdfResponse(request: Request, pdf: Uint8Array, name: string) {
  const download = new URL(request.url).searchParams.has("preuzmi");
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
