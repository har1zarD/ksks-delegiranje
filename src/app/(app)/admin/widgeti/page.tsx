import { Suspense } from "react";
import { CodeXml, ExternalLink } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { CopyBlock } from "@/app/(app)/postavke/token-form";
import { Skeleton, Text } from "@/components/skeleton";
import { buttonClass, PageHeader, Panel, SectionTitle, Segment, Segments } from "@/components/ui";
import {
  SITE_URL,
  WIDGET_LEAGUES,
  WIDGET_THEMES,
  WIDGET_VIEWS,
  widgetEmbed,
  widgetLeague,
  widgetPath,
  widgetTheme,
  widgetView,
  type WidgetTheme,
  type WidgetView,
} from "@/lib/widgets";

export const metadata = { title: "Widgeti — KSKS" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Visina iframe-a po prikazu (dva kola utakmica, odnosno tabela lige od 14 ekipa) */
const HEIGHT: Record<WidgetView, number> = { rezultati: 720, raspored: 560, tabela: 640 };

export default function WidgetsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        icon={<CodeXml />}
        title="Widgeti"
        subtitle="Rezultati, raspored i tabela liga za ugradnju na druge stranice (npr. portal BHbasket). Podaci s FIBA LiveStats, osvježavaju se sami."
      />
      <Suspense fallback={<Skeleton className="flex flex-col gap-4"><Text w="w-72" /><Text w="w-96" /></Skeleton>}>
        <Widgets searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Widgets({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("admin");
  const sp = await searchParams;
  const league = widgetLeague(typeof sp.liga === "string" ? sp.liga : undefined) ?? WIDGET_LEAGUES[0];
  const view = widgetView(sp.prikaz);
  const theme = widgetTheme(sp.tema);
  const height = HEIGHT[view];

  const href = (p: { liga?: string; prikaz?: WidgetView; tema?: WidgetTheme }) => {
    const q = new URLSearchParams({ liga: p.liga ?? league.slug, prikaz: p.prikaz ?? view, tema: p.tema ?? theme });
    return `/admin/widgeti?${q}`;
  };
  const path = widgetPath(league.slug, view, theme);

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <Segments>
          {WIDGET_LEAGUES.map((l) => (
            <Segment key={l.slug} href={href({ liga: l.slug })} active={l.slug === league.slug}>
              {l.name}
            </Segment>
          ))}
        </Segments>
        <div className="flex flex-wrap gap-3">
          <Segments>
            {WIDGET_VIEWS.map((v) => (
              <Segment key={v.key} href={href({ prikaz: v.key })} active={v.key === view}>
                {v.label}
              </Segment>
            ))}
          </Segments>
          <Segments>
            {WIDGET_THEMES.map((t) => (
              <Segment key={t.key} href={href({ tema: t.key })} active={t.key === theme}>
                {t.label}
              </Segment>
            ))}
          </Segments>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)]">
        <section>
          <SectionTitle>Pregled</SectionTitle>
          <iframe key={path} src={path} title={`${league.name}, pregled widgeta`} height={height} className="w-full rounded-lg border border-line" />
        </section>
        <section className="flex flex-col gap-6">
          <div>
            <SectionTitle>Kod za ugradnju</SectionTitle>
            <p className="text-[14px] leading-relaxed text-fg-muted">
              Zalijepi u HTML stranice (WordPress: blok „Custom HTML“). Unutar widgeta se može prebaciti na rezultate, raspored i tabelu; ovdje izabrani prikaz je onaj koji se prvi otvara.
            </p>
            <CopyBlock text={widgetEmbed(league, view, theme, height)} />
          </div>
          <div>
            <SectionTitle>Link</SectionTitle>
            <CopyBlock text={`${SITE_URL}${path}`} />
            <a href={path} target="_blank" rel="noopener" className={buttonClass("secondary", "mt-3 h-9 text-[13px]")}>
              <ExternalLink className="size-4" /> Otvori widget
            </a>
          </div>
        </section>
      </div>

      <section>
        <SectionTitle>Za slanje</SectionTitle>
        <Panel className="p-4 sm:p-6">
          <p className="text-[14px] leading-relaxed text-fg-muted">Poruka sa svim ligama (izabrana tema), spremna za kopiranje u mail ili WhatsApp.</p>
          <CopyBlock text={message(theme)} />
        </Panel>
      </section>
    </div>
  );
}

function message(theme: WidgetTheme) {
  const leagues = WIDGET_LEAGUES.map(
    (l) => `${l.name}\n${widgetEmbed(l, "rezultati", theme, HEIGHT.rezultati)}\nTabela: ${SITE_URL}${widgetPath(l.slug, "tabela", theme)}`,
  ).join("\n\n");
  return `Poštovani,

šaljemo widgete s rezultatima, rasporedom i tabelom liga. Kod (iframe) se zalijepi u HTML stranice (WordPress: blok „Custom HTML“). Rezultati se osvježavaju sami, uključujući utakmice uživo (izvor: FIBA LiveStats). Unutar widgeta se bira prikaz: Rezultati, Raspored ili Tabela.

${leagues}

Da se widget otvara na tabeli, u kodu zamijenite adresu (src) linkom iz reda Tabela.

Srdačan pozdrav,
Košarkaški savez Kantona Sarajevo`;
}
