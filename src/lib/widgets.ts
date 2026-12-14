// Widgeti za ugradnju na druge stranice (npr. portal BHbasket): rezultati, raspored i tabela jedne seniorske lige,
// kao iframe na /widget/<liga>. Izvor je FIBA LiveStats (sve utakmice lige, ne samo one koje delegira KSKS).

export const WIDGET_LEAGUES = [
  { slug: "a1", category: "a1", name: "A1 liga KSBiH" },
  { slug: "a2-jug", category: "a2", name: "A2 liga KSBiH jug" },
  { slug: "a1-zene", category: "a1_z", name: "A1 liga KSBiH — žene" },
  { slug: "premijer-liga", category: "plbih", name: "Premijer liga BiH" },
  { slug: "premijer-liga-zene", category: "plbih_z", name: "Premijer liga BiH — žene" },
] as const;

export type WidgetLeague = (typeof WIDGET_LEAGUES)[number];

export const WIDGET_VIEWS = [
  { key: "rezultati", label: "Rezultati" },
  { key: "raspored", label: "Raspored" },
  { key: "tabela", label: "Tabela" },
] as const;

export type WidgetView = (typeof WIDGET_VIEWS)[number]["key"];

/** `auto` prati temu posjetioca (prefers-color-scheme) */
export const WIDGET_THEMES = [
  { key: "svijetla", label: "Svijetla", scheme: "light" },
  { key: "tamna", label: "Tamna", scheme: "dark" },
  { key: "auto", label: "Po uređaju", scheme: "light dark" },
] as const;

export type WidgetTheme = (typeof WIDGET_THEMES)[number]["key"];

export const widgetLeague = (slug: string | undefined) => WIDGET_LEAGUES.find((l) => l.slug === slug);
export const widgetView = (key: unknown): WidgetView => WIDGET_VIEWS.find((v) => v.key === key)?.key ?? "rezultati";
export const widgetTheme = (key: unknown): WidgetTheme => WIDGET_THEMES.find((t) => t.key === key)?.key ?? "svijetla";

/** Javna adresa aplikacije (u kodu za ugradnju mora biti apsolutna) */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.ksksarajevo.ba";

/** Adresa widgeta; podrazumijevani prikaz (rezultati) i tema (svijetla) se ne pišu */
export function widgetPath(slug: string, view: WidgetView = "rezultati", theme: WidgetTheme = "svijetla") {
  const q = new URLSearchParams();
  if (view !== "rezultati") q.set("prikaz", view);
  if (theme !== "svijetla") q.set("tema", theme);
  const s = q.toString();
  return `/widget/${slug}${s ? `?${s}` : ""}`;
}

/** HTML za ugradnju (iframe), za portal koji ga zalijepi u članak ili bočnu traku */
export function widgetEmbed(league: WidgetLeague, view: WidgetView, theme: WidgetTheme, height: number) {
  const label = WIDGET_VIEWS.find((v) => v.key === view)!.label.toLowerCase();
  return `<iframe src="${SITE_URL}${widgetPath(league.slug, view, theme)}" title="${league.name} — ${label}" width="100%" height="${height}" style="border:0;max-width:520px" loading="lazy"></iframe>`;
}
