// PDF uputstvo za widgete (za portal koji ih ugrađuje, npr. BHbasket): šta dobija, kako se ugrađuje, šta znači koja
// opcija (sa slikom svakog dizajna u sva tri prikaza, public/widget-previews), gotov kod za sve lige u izabranim opcijama, izvor podataka i pravila tabele.
// Font je Geist iz src/app/_og (standardni PDF fontovi nemaju č, ć, đ).
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { A4, asset, C, drawContained, M, W } from "@/lib/schedule-pdf";
import {
  SITE_URL,
  WIDGET_ACCENTS,
  WIDGET_DESIGNS,
  WIDGET_LEAGUES,
  WIDGET_THEMES,
  WIDGET_VIEWS,
  widgetEmbed,
  widgetHeight,
  widgetPath,
  type WidgetDesign,
  type WidgetOptions,
} from "@/lib/widgets";

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const GRAPHITE = hex("#18181b");
const accentOf = (key: WidgetOptions["accent"]) => {
  const c = WIDGET_ACCENTS.find((a) => a.key === key)!.color;
  return c ? hex(c) : GRAPHITE;
};


/** Tekst u redove do širine; riječ duža od reda (adresa, kod) se lomi po znakovima */
function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    const push = (word: string) => {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) return void (line = next);
      if (line) out.push(line);
      line = "";
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > width) {
        let n = rest.length;
        while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
        out.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      line = rest;
    };
    for (const word of para.split(/ +/).filter(Boolean)) push(word);
    out.push(line);
  }
  return out;
}

class Writer {
  page!: PDFPage;
  y = 0;
  constructor(
    private doc: PDFDocument,
    readonly f: { regular: PDFFont; bold: PDFFont },
  ) {
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([A4.w, A4.h]);
    this.y = A4.h - M;
    const n = this.doc.getPageCount();
    const footer = `Widgeti KSKS  ·  ${SITE_URL.replace(/^https?:\/\//, "")}  ·  strana ${n}`;
    this.page.drawText(footer, { x: M, y: M - 18, size: 7.5, font: this.f.regular, color: C.faint });
  }

  /** Nova strana ako ispod nema `h` mjesta */
  need(h: number) {
    if (this.y - h < M) this.newPage();
  }

  gap(h: number) {
    this.y -= h;
  }

  h1(text: string) {
    this.need(60);
    this.y -= 22;
    this.page.drawText(text, { x: M, y: this.y, size: 18, font: this.f.bold, color: C.fg });
    this.y -= 10;
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: A4.w - M, y: this.y }, thickness: 0.75, color: C.line });
    this.y -= 14;
  }

  h2(text: string, color: RGB = C.fg) {
    this.need(40);
    this.y -= 14;
    this.page.drawText(text, { x: M, y: this.y, size: 12, font: this.f.bold, color });
    this.y -= 8;
  }

  text(text: string, { size = 9.5, color = C.muted, bold = false, indent = 0 }: { size?: number; color?: RGB; bold?: boolean; indent?: number } = {}) {
    const font = bold ? this.f.bold : this.f.regular;
    for (const line of wrap(text, font, size, W - indent)) {
      this.need(size * 1.5);
      this.y -= size * 1.45;
      this.page.drawText(line, { x: M + indent, y: this.y, size, font, color });
    }
  }

  bullets(items: string[]) {
    for (const item of items) {
      this.need(16);
      this.page.drawCircle({ x: M + 4, y: this.y - 10, size: 1.6, color: C.fg });
      this.text(item, { indent: 14 });
      this.y -= 3;
    }
  }

  /** Numerisan korak: broj u krugu, naslov i opis */
  step(n: number, title: string, body: string) {
    this.need(44);
    this.y -= 6;
    this.page.drawCircle({ x: M + 9, y: this.y - 9, size: 9, color: C.fg });
    const label = String(n);
    this.page.drawText(label, { x: M + 9 - this.f.bold.widthOfTextAtSize(label, 9) / 2, y: this.y - 12.2, size: 9, font: this.f.bold, color: rgb(1, 1, 1) });
    this.page.drawText(title, { x: M + 26, y: this.y - 12.5, size: 10.5, font: this.f.bold, color: C.fg });
    this.y -= 16;
    this.text(body, { indent: 26 });
    this.y -= 4;
  }

  /** Kod u sivom okviru (lomi se po znakovima) */
  code(code: string, label?: string) {
    const size = 7.6;
    const lines = wrap(code, this.f.regular, size, W - 20);
    const h = lines.length * size * 1.5 + 14 + (label ? 14 : 0);
    this.need(h + 6);
    this.page.drawRectangle({ x: M, y: this.y - h, width: W, height: h, color: C.panel2, borderColor: C.line, borderWidth: 0.5 });
    let y = this.y - 6;
    if (label) {
      y -= 9;
      this.page.drawText(label, { x: M + 10, y, size: 7.5, font: this.f.bold, color: C.faint });
      y -= 3;
    }
    for (const line of lines) {
      y -= size * 1.5;
      this.page.drawText(line, { x: M + 10, y, size, font: this.f.regular, color: C.fg });
    }
    this.y -= h + 8;
  }

  /** Red tabele opcija: ključ (vrijednost za adresu), naziv i opis */
  option(value: string, name: string, desc: string, swatch?: RGB) {
    const size = 9;
    const lines = wrap(desc, this.f.regular, size, W - 270);
    const h = Math.max(1, lines.length) * size * 1.45 + 10;
    this.need(h);
    const top = this.y;
    if (swatch) this.page.drawCircle({ x: M + 6, y: top - 11, size: 5, color: swatch, borderColor: C.line, borderWidth: 0.5 });
    this.page.drawText(name, { x: M + (swatch ? 16 : 0), y: top - 14, size: 10, font: this.f.bold, color: C.fg });
    this.page.drawText(value, { x: M + 150, y: top - 14, size: 8.5, font: this.f.regular, color: C.faint });
    let y = top - 1;
    for (const line of lines) {
      y -= size * 1.45;
      this.page.drawText(line, { x: M + 270, y: y - 2, size, font: this.f.regular, color: C.muted });
    }
    this.y = top - h;
    this.page.drawLine({ start: { x: M, y: this.y + 2 }, end: { x: A4.w - M, y: this.y + 2 }, thickness: 0.4, color: C.line });
  }
}

/** Slika izgleda (public/widget-previews, scripts/widget-previews.mjs) u okviru, s natpisom ispod */
function shot(page: PDFPage, f: { regular: PDFFont; bold: PDFFont }, image: PDFImage, caption: string, x: number, top: number, width: number) {
  const height = (image.height / image.width) * width;
  page.drawImage(image, { x, y: top - height, width, height });
  page.drawRectangle({ x, y: top - height, width, height, borderColor: C.line, borderWidth: 0.6 });
  page.drawText(caption, { x, y: top - height - 11, size: 8, font: f.bold, color: C.faint });
  return height + 16;
}

export async function widgetPdf(o: WidgetOptions) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle("Widgeti KSKS — rezultati, raspored i tabele liga");
  doc.setAuthor("Košarkaški savez Kantona Sarajevo");

  const [regular, bold, crest] = await Promise.all([
    asset("src/app/_og/Geist-500.woff").then((b) => doc.embedFont(b, { subset: true })),
    asset("src/app/_og/Geist-700.woff").then((b) => doc.embedFont(b, { subset: true })),
    asset("public/brand/ksks-logo-1024.png").then((b) => doc.embedPng(b)),
  ]);
  const jpg = (name: string) => asset(`public/widget-previews/${name}.jpg`).then((b) => doc.embedJpg(b));
  const previews = Object.fromEntries(
    await Promise.all(WIDGET_DESIGNS.map(async (d) => [d.key, await Promise.all(WIDGET_VIEWS.map((v) => jpg(`${d.key}-${v.key}`)))] as const)),
  ) as Record<WidgetDesign, PDFImage[]>;
  const darkPreviews = await Promise.all([jpg("lista-rezultati-tamna"), jpg("kartice-tabela-tamna")]);
  const w = new Writer(doc, { regular, bold });
  const accent = accentOf(o.accent);
  const label = <T extends { key: string; label: string }>(list: readonly T[], key: string) => list.find((x) => x.key === key)!.label;

  // ── Naslov i ukratko ──
  drawContained(w.page, crest, M, A4.h - M - 54, 46, 54);
  w.page.drawText("KOŠARKAŠKI SAVEZ KANTONA SARAJEVO", { x: M + 58, y: A4.h - M - 14, size: 8, font: bold, color: C.faint });
  w.page.drawText("Widgeti: rezultati, raspored, tabele", { x: M + 58, y: A4.h - M - 36, size: 21, font: bold, color: C.fg });
  w.page.drawText("Uputstvo za ugradnju na portal ili web stranicu", { x: M + 58, y: A4.h - M - 52, size: 10, font: regular, color: C.muted });
  w.y = A4.h - M - 76;
  w.page.drawRectangle({ x: M, y: w.y, width: W, height: 2.5, color: accent });
  w.gap(8);

  w.h2("Šta dobijate");
  w.bullets([
    `Rezultate i tabelu ${WIDGET_LEAGUES.length} liga: ${WIDGET_LEAGUES.map((l) => l.name).join(", ")}.`,
    "Sve utakmice lige (ne samo one u Sarajevu), sa grbovima klubova. Klik na utakmicu otvara punu statistiku (box score) na FIBA LiveStats.",
    "Rezultati uživo: dok se utakmica igra, widget pokazuje trenutni rezultat i oznaku UŽIVO; otvoren widget se sam osvježava (svaku minutu dok se igra, inače svakih 5 minuta).",
    "Tabela po pravilima FIBA (pobjeda 2 boda, poraz 1, kod istog broja bodova međusobne utakmice) se računa sama poslije svake utakmice.",
    "Raspored narednih utakmica: dan, sat početka, kolo i dvorana čim su poznati. Dok savez ili zapisnik ne objave sat, prikazuje se termin kola iz službenog rasporeda s oznakom „sat naknadno“.",
    "Unutar widgeta posjetilac bira Rezultati, Raspored ili Tabela. Bez registracije, bez reklama i bez kolačića.",
  ]);

  w.h2("Ugradnja u 3 koraka");
  w.step(1, "Izaberite ligu i izgled", "U ovom dokumentu su objašnjene sve opcije (dizajn, tema, boja). Na kraju je gotov kod za svaku ligu.");
  w.step(
    2,
    "Zalijepite kod u stranicu",
    "WordPress: u članku ili na stranici dodajte blok „Custom HTML“ (Prilagođeni HTML) i zalijepite kod. Za bočnu traku: Izgled → Widgeti → „Custom HTML“. Drugi sistemi: bilo koje mjesto koje prima HTML (iframe).",
  );
  w.step(3, "Objavite", "Widget se odmah prikazuje i dalje ažurira sam. Nije potrebno ništa održavati; kod ostaje isti cijelu sezonu.");
  w.gap(4);
  w.text("Primjer koda (A1 liga, rezultati, podrazumijevani izgled):", { color: C.fg, bold: true, size: 9 });
  w.gap(4);
  w.code(widgetEmbed(WIDGET_LEAGUES[0]));
  w.text(
    "width=\"100%\" znači da widget zauzme širinu mjesta u koje ga stavite, do max-width. height je visina u pikselima; ako je sadržaj duži, widget se skrola iznutra. Visinu i najveću širinu možete slobodno promijeniti.",
    { size: 8.5 },
  );

  // ── Opcije ──
  w.newPage();
  w.h1("Opcije");
  w.text("Svaka opcija je dio adrese widgeta (vidi „Kako se sastavlja adresa“). Sve se mogu kombinovati.", { size: 9 });
  w.gap(6);

  w.h2("Liga");
  for (const l of WIDGET_LEAGUES) w.option(`/widget/${l.slug}`, l.name, l.slug.includes("zene") ? "Žene." : "Muškarci.");

  w.h2("Prikaz (prikaz=)");
  w.option("rezultati", "Rezultati", "Zadnja dva kola odigranih utakmica po danima, plus utakmice uživo na vrhu. Podrazumijevano.");
  w.option("raspored", "Raspored", "Naredne utakmice (dva kola): dan, sat početka, kolo i dvorana. Sat se pojavi čim je objavljen.");
  w.option("tabela", "Tabela", "Plasman: utakmice, pobjede, porazi, koš razlika i bodovi. Prve četiri ekipe su istaknute bojom. Na uskom widgetu (ispod 400 px) se prikazuju samo pobjede, porazi i bodovi.");
  w.text("Posjetilac u widgetu uvijek može prebaciti na drugi prikaz; ovo je samo prikaz koji se prvi otvara.", { size: 8.5 });

  w.h2("Dizajn (dizajn=)");
  w.text("Slike ispod su stvarni widgeti (A2 liga KSBiH jug, svijetla tema, boja grafit), u sva tri prikaza.", { size: 8.5 });
  for (const d of WIDGET_DESIGNS) {
    const strip = d.key === "traka" || d.key === "semafor-traka";
    const images = previews[d.key];
    const gapX = 10;
    const width = strip ? W : (W - 2 * gapX) / 3;
    const heights = images.map((img) => (img.height / img.width) * width + 16);
    const blockH = 46 + (strip ? heights.reduce((x, y) => x + y + 4, 0) : Math.max(...heights));
    w.need(blockH);
    w.y -= 14;
    w.page.drawText(d.label, { x: M, y: w.y, size: 13, font: bold, color: C.fg });
    const key = d.key === "lista" ? `dizajn=${d.key} (podrazumijevano)` : `dizajn=${d.key}`;
    w.page.drawText(key, { x: M + bold.widthOfTextAtSize(d.label, 13) + 10, y: w.y + 1, size: 8, font: regular, color: C.faint });
    w.text(`${d.hint} ${d.use}`, { size: 8.5 });
    w.y -= 6;
    if (strip) {
      images.forEach((img, i) => (w.y -= shot(w.page, w.f, img, WIDGET_VIEWS[i].label.toUpperCase(), M, w.y, width) + 4));
    } else {
      images.forEach((img, i) => shot(w.page, w.f, img, WIDGET_VIEWS[i].label.toUpperCase(), M + i * (width + gapX), w.y, width));
      w.y -= Math.max(...heights);
    }
    w.y -= 8;
  }

  w.h2("Tema (tema=)");
  w.option("svijetla", "Svijetla", "Bijela pozadina, tamni tekst. Podrazumijevano.", rgb(1, 1, 1));
  w.option("tamna", "Tamna", "Tamna pozadina za portale u tamnom izgledu.", hex("#14171c"));
  w.option("auto", "Po uređaju", "Prati podešavanje posjetioca (svijetli ili tamni način na telefonu/računaru).", rgb(0.6, 0.6, 0.64));
  w.text("Dizajn Semafor je uvijek taman, bez obzira na temu. Primjeri tamne teme:", { size: 8.5 });
  {
    const width = (W - 10) / 2;
    const [a, b] = darkPreviews;
    const h = Math.max((a.height / a.width) * width, (b.height / b.width) * width) + 22;
    w.need(h);
    w.y -= 6;
    shot(w.page, w.f, a, "LISTA, REZULTATI, TAMNA", M, w.y, width);
    shot(w.page, w.f, b, "KARTICE, TABELA, TAMNA", M + width + 10, w.y, width);
    w.y -= h;
  }

  w.h2("Boja naglaska (boja=)");
  for (const a of WIDGET_ACCENTS) {
    w.option(a.key, a.label, a.key === "grafit" ? "Neutralna tamna (u tamnoj temi svijetla). Podrazumijevano." : `Aktivni prikaz, pobjednik i vrh tabele u boji ${a.color}.`, a.color ? hex(a.color) : GRAPHITE);
  }

  w.h2("Kako se sastavlja adresa");
  w.text(`Adresa je ${SITE_URL}/widget/<liga>, a opcije se dodaju iza znaka ? i spajaju znakom &. Podrazumijevane vrijednosti (rezultati, lista, svijetla, grafit) se ne pišu.`);
  w.gap(4);
  w.code(`${SITE_URL}${widgetPath("premijer-liga", { view: "tabela", design: "kartice", theme: "tamna", accent: "narandzasta" })}`, "PRIMJER: PREMIJER LIGA, TABELA, KARTICE, TAMNA TEMA, NARANDŽASTA");

  // ── Gotovi kodovi ──
  w.newPage();
  w.h1("Gotovi kodovi");
  const chosen = `${label(WIDGET_DESIGNS, o.design)}, tema ${label(WIDGET_THEMES, o.theme).toLowerCase()}, boja ${label(WIDGET_ACCENTS, o.accent).toLowerCase()}`;
  w.text(`Izgled: ${chosen}. Za svaku ligu su tri koda: widget koji se otvara na rezultatima, na rasporedu i na tabeli. Dovoljan je jedan po ligi (u widgetu se prebacuje).`);
  w.gap(4);
  for (const l of WIDGET_LEAGUES) {
    w.need(150);
    w.h2(l.name);
    for (const v of WIDGET_VIEWS) {
      const opts = { ...o, view: v.key };
      w.code(widgetEmbed(l, opts), `${v.label.toUpperCase()}  ·  visina ${widgetHeight(opts)} px`);
    }
  }

  // ── Podaci ──
  w.h1("Podaci i tačnost");
  w.bullets([
    "Izvor rezultata je FIBA LiveStats (zapisnik koji se vodi na utakmici), za sve utakmice lige. Ekipe su vezane za službeni spisak ekipa takmičenja, pa se nazivi i grbovi uvijek prikazuju isto.",
    "Raspored: tačan termin i dvorana iz sistema delegiranja KSKS i sa FIBA LiveStats (utakmice se tamo zakazuju nekoliko dana unaprijed); za A2 ligu jug i A1 ligu žene i termini kola iz službenog rasporeda saveza.",
    "Rezultat koji je savez upisao ili registrovao (npr. službeni rezultat 20:0) ima prednost nad zapisnikom. Utakmice koje nisu vođene na FIBA LiveStats upisujemo ručno, uz provjeren izvor.",
    "Tabela: pobjeda 2 boda, poraz 1. Kod istog broja bodova odlučuju međusobne utakmice tih ekipa (FIBA pravila, Dodatak D), pa tek onda koš razlika.",
    "Osvježavanje: podaci na serveru se obnavljaju svakih 30 sekundi; otvoren widget se sam osvježi svaku minutu dok se igra, inače svakih 5 minuta.",
    "Widget ne postavlja kolačiće.",
  ]);
  w.gap(8);
  w.text("Pitanja i prijava greške: Košarkaški savez Kantona Sarajevo.", { color: C.fg, bold: true, size: 9.5 });

  return doc.save();
}
