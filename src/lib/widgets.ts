// Widgeti za ugradnju na druge stranice (npr. portal BHbasket): rezultati, raspored i tabela jedne seniorske lige,
// kao iframe na /widget/<liga>. Izvor je FIBA LiveStats (sve utakmice lige, ne samo one koje delegira KSKS);
// ekipe se vežu za naše takmičenje tekuće sezone (`competitionId`): FIBA takmičenje 50201 miješa A1 s grupama A2 sjever
// i zapad, a ista ekipa zna imati dva FIBA naziva ("Turbina" / "KK Turbina", "Drina Betin" / "Drina Princip").

export const WIDGET_LEAGUES = [
  { slug: "a1", category: "a1", name: "A1 liga KSBiH", tag: "A1 liga", competitionId: "a6358eb7-260f-48d4-95d2-7988b9bca13c" },
  { slug: "a2-jug", category: "a2", name: "A2 liga KSBiH jug", tag: "A2 liga jug", competitionId: "d74bc0b4-99f1-4313-8c15-463f76d06764" },
  { slug: "a1-zene", category: "a1_z", name: "A1 liga KSBiH — žene", tag: "A1 liga žene", competitionId: "443667aa-44cf-4c3c-9934-5b3d426c8de4" },
  { slug: "premijer-liga", category: "plbih", name: "Premijer liga BiH", tag: "Liga BiH", competitionId: "a8370412-e1dc-455e-8ee9-126ebdce01d6" },
  { slug: "premijer-liga-zene", category: "plbih_z", name: "Premijer liga BiH — žene", tag: "Liga BiH žene", competitionId: "f84eda48-7ea2-43c1-a347-824583d160ae" },
] as const;

export type WidgetLeague = (typeof WIDGET_LEAGUES)[number];

export const WIDGET_VIEWS = [
  { key: "rezultati", label: "Rezultati" },
  { key: "raspored", label: "Raspored" },
  { key: "tabela", label: "Tabela" },
] as const;

export type WidgetView = (typeof WIDGET_VIEWS)[number]["key"];

export const WIDGET_DESIGNS = [
  {
    key: "lista",
    label: "Lista",
    hint: "Klasičan spisak po danima. Za članak ili bočnu traku.",
    use: "Širina 300–520 px. Bočna traka ili ispod članka.",
  },
  {
    key: "kartice",
    label: "Kartice",
    hint: "Velike kartice s grbovima i rezultatom u sredini. Za naslovnu ili širi stupac.",
    use: "Širina 520–760 px (na užem jedna kolona kartica). Naslovna ili širi stupac.",
  },
  {
    key: "semafor",
    label: "Semafor",
    hint: "Tamni sportski semafor s velikim brojevima. Uvijek taman, bez obzira na temu.",
    use: "Širina 320–560 px. Isti sadržaj kao Lista, u tamnom sportskom izgledu.",
  },
  {
    key: "traka",
    label: "Traka",
    hint: "Vodoravna traka koja se skrola. Za vrh stranice, niska (oko 170 px).",
    use: "Cijela širina stranice (do 1200 px), visina samo 176 px. Utakmice se skrolaju vodoravno.",
  },
  {
    key: "minimal",
    label: "Minimalni",
    hint: "Samo tekst, bez grbova. Najmanje mjesta, za usku bočnu traku.",
    use: "Širina 260–420 px. Samo tekst, najmanje prostora.",
  },
  {
    key: "semafor-traka",
    label: "Semafor traka",
    hint: "Tamne kartice sa zlatnim naglaskom u jednom redu, sa strelicama: grb, oznaka ekipe (SLO, RAD…), rezultat, datum i „Detalji“. U stilu „Basket semafora“ na portalu.",
    use: "Cijela širina stranice (do 1400 px), visina 270 px. Kartice se listaju strelicama ili prstom.",
  },
  {
    key: "semafor-mreza",
    label: "Semafor mreža",
    hint: "Iste tamne kartice sa zlatnim naglaskom, složene u mrežu (koliko stane u širinu). Za stupac ili bočnu traku.",
    use: "Širina 180–1200 px: u uskoj bočnoj traci jedna kolona, na širem mjestu više kolona.",
  },
] as const;

export type WidgetDesign = (typeof WIDGET_DESIGNS)[number]["key"];

/** `auto` prati temu posjetioca (prefers-color-scheme) */
export const WIDGET_THEMES = [
  { key: "svijetla", label: "Svijetla", scheme: "light" },
  { key: "tamna", label: "Tamna", scheme: "dark" },
  { key: "auto", label: "Po uređaju", scheme: "light dark" },
] as const;

export type WidgetTheme = (typeof WIDGET_THEMES)[number]["key"];

/** Boja naglaska (aktivni prikaz, pobjednik, vrh tabele); `grafit` = boja aplikacije (u tamnoj temi svijetla) */
export const WIDGET_ACCENTS = [
  { key: "grafit", label: "Grafit", color: null },
  { key: "crvena", label: "Crvena", color: "#dc2626" },
  { key: "narandzasta", label: "Narandžasta", color: "#ea580c" },
  { key: "plava", label: "Plava", color: "#2563eb" },
  { key: "zelena", label: "Zelena", color: "#15803d" },
] as const;

export type WidgetAccent = (typeof WIDGET_ACCENTS)[number]["key"];

export type WidgetOptions = { view: WidgetView; design: WidgetDesign; theme: WidgetTheme; accent: WidgetAccent };

export const DEFAULT_OPTIONS: WidgetOptions = { view: "rezultati", design: "lista", theme: "svijetla", accent: "grafit" };

const pick = <T extends { key: string }>(list: readonly T[], key: unknown, fallback: T["key"]): T["key"] =>
  list.find((x) => x.key === key)?.key ?? fallback;

export const widgetLeague = (slug: string | undefined) => WIDGET_LEAGUES.find((l) => l.slug === slug);

/** Opcije iz query parametara (nepoznata vrijednost = podrazumijevana) */
export function widgetOptions(sp: Record<string, string | string[] | undefined>): WidgetOptions {
  return {
    view: pick(WIDGET_VIEWS, sp.prikaz, DEFAULT_OPTIONS.view),
    design: pick(WIDGET_DESIGNS, sp.dizajn, DEFAULT_OPTIONS.design),
    theme: pick(WIDGET_THEMES, sp.tema, DEFAULT_OPTIONS.theme),
    accent: pick(WIDGET_ACCENTS, sp.boja, DEFAULT_OPTIONS.accent),
  };
}

/** Javna adresa aplikacije (u kodu za ugradnju mora biti apsolutna) */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.ksksarajevo.ba";

/** Adresa widgeta; podrazumijevane opcije se ne pišu */
export function widgetPath(slug: string, options: Partial<WidgetOptions> = {}) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const q = new URLSearchParams();
  if (o.view !== DEFAULT_OPTIONS.view) q.set("prikaz", o.view);
  if (o.design !== DEFAULT_OPTIONS.design) q.set("dizajn", o.design);
  if (o.theme !== DEFAULT_OPTIONS.theme) q.set("tema", o.theme);
  if (o.accent !== DEFAULT_OPTIONS.accent) q.set("boja", o.accent);
  const s = q.toString();
  return `/widget/${slug}${s ? `?${s}` : ""}`;
}

/** Visina iframe-a: dva kola utakmica, odnosno tabela lige od 14 ekipa */
export function widgetHeight({ design, view }: Pick<WidgetOptions, "design" | "view">) {
  if (design === "traka") return 176;
  if (design === "semafor-traka") return 270;
  const heights: Record<Exclude<WidgetDesign, "traka" | "semafor-traka">, Record<WidgetView, number>> = {
    lista: { rezultati: 760, raspored: 760, tabela: 700 },
    kartice: { rezultati: 900, raspored: 900, tabela: 760 },
    semafor: { rezultati: 760, raspored: 760, tabela: 720 },
    minimal: { rezultati: 520, raspored: 520, tabela: 520 },
    "semafor-mreza": { rezultati: 720, raspored: 720, tabela: 720 },
  };
  return heights[design][view];
}

/** Najveća širina widgeta u kodu za ugradnju (traka i kartice su šire) */
export const MAX_WIDTH: Record<WidgetDesign, number> = {
  lista: 520,
  kartice: 760,
  semafor: 560,
  traka: 1200,
  minimal: 420,
  "semafor-traka": 1400,
  "semafor-mreza": 1200,
};

/** Dizajni u kojima je widget širok (kartice u redu ili mreži): pregled i slike preko cijele širine */
export const WIDE_DESIGNS: readonly WidgetDesign[] = ["kartice", "traka", "semafor-traka", "semafor-mreza"];

/** Dizajni koji su uvijek tamni (tema se ne primjenjuje) */
export const DARK_DESIGNS: readonly WidgetDesign[] = ["semafor", "semafor-traka", "semafor-mreza"];

/** HTML za ugradnju (iframe), za portal koji ga zalijepi u članak ili bočnu traku */
export function widgetEmbed(league: WidgetLeague, options: Partial<WidgetOptions> = {}) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const label = WIDGET_VIEWS.find((v) => v.key === o.view)!.label.toLowerCase();
  return `<iframe src="${SITE_URL}${widgetPath(league.slug, o)}" title="${league.name} — ${label}" width="100%" height="${widgetHeight(o)}" style="border:0;max-width:${MAX_WIDTH[o.design]}px" loading="lazy"></iframe>`;
}
