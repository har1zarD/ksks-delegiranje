import { Suspense } from "react";
import Link from "next/link";
import { CodeXml, Download, ExternalLink, FileCode } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { CopyBlock } from "@/app/(app)/postavke/token-form";
import { Skeleton, Text } from "@/components/skeleton";
import { buttonClass, cx, PageHeader, Panel, SectionTitle, Segment, Segments } from "@/components/ui";
import {
  SITE_URL,
  WIDGET_ACCENTS,
  WIDGET_DESIGNS,
  WIDGET_LEAGUES,
  WIDGET_THEMES,
  WIDGET_VIEWS,
  widgetEmbed,
  widgetHeight,
  widgetLeague,
  widgetOptions,
  widgetPath,
  type WidgetOptions,
} from "@/lib/widgets";

export const metadata = { title: "Widgeti — KSKS" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function WidgetsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        icon={<CodeXml />}
        title="Widgeti"
        subtitle="Rezultati, raspored i tabela liga za ugradnju na druge stranice (npr. portal BHbasket). Utakmice s FIBA LiveStats i iz naše baze, vezane za ekipe takmičenja; osvježavaju se same."
      >
        <Suspense fallback={null}>
          <DownloadButtons searchParams={searchParams} />
        </Suspense>
      </PageHeader>
      <Suspense fallback={<Skeleton className="flex flex-col gap-4"><Text w="w-72" /><Text w="w-96" /></Skeleton>}>
        <Widgets searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Za slanje portalu: HTML vodič (živi widgeti za sve opcije, kod za kopiranje) i PDF uputstvo (slike svih dizajna),
 *  oba u izabranoj ligi, dizajnu, temi i boji */
async function DownloadButtons({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const o = widgetOptions(sp);
  const league = widgetLeague(typeof sp.liga === "string" ? sp.liga : undefined) ?? WIDGET_LEAGUES[0];
  const q = new URLSearchParams({ liga: league.slug, prikaz: o.view, dizajn: o.design, tema: o.theme, boja: o.accent });
  return (
    <>
      <a href={`/admin/widgeti/html?${q}`} target="_blank" rel="noopener" className={buttonClass("secondary", "h-10 text-[14px]")} title="Otvori HTML vodič u novom tabu">
        <ExternalLink className="size-4" /> Pregled
      </a>
      <a href={`/admin/widgeti/html?${q}&preuzmi`} className={buttonClass("secondary", "h-10 text-[14px]")} title="Jedan fajl: živi widgeti za sve opcije i kod za kopiranje">
        <FileCode className="size-4" /> Preuzmi HTML
      </a>
      <a href={`/admin/widgeti/pdf?${q}&preuzmi`} className={buttonClass("primary", "h-10 text-[14px]")} title="Uputstvo sa slikama svih dizajna i gotovim kodom">
        <Download className="size-4" /> Preuzmi PDF
      </a>
    </>
  );
}

async function Widgets({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("admin");
  const sp = await searchParams;
  const league = widgetLeague(typeof sp.liga === "string" ? sp.liga : undefined) ?? WIDGET_LEAGUES[0];
  const o = widgetOptions(sp);

  const href = (p: Partial<WidgetOptions> & { liga?: string }) => {
    const { liga, ...rest } = p;
    const n = { ...o, ...rest };
    return `/admin/widgeti?${new URLSearchParams({ liga: liga ?? league.slug, prikaz: n.view, dizajn: n.design, tema: n.theme, boja: n.accent })}`;
  };
  const path = widgetPath(league.slug, o);
  const design = WIDGET_DESIGNS.find((d) => d.key === o.design)!;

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
        <Segments>
          {WIDGET_DESIGNS.map((d) => (
            <Segment key={d.key} href={href({ design: d.key })} active={d.key === o.design}>
              {d.label}
            </Segment>
          ))}
        </Segments>
        <div className="flex flex-wrap gap-3">
          <Segments>
            {WIDGET_VIEWS.map((v) => (
              <Segment key={v.key} href={href({ view: v.key })} active={v.key === o.view}>
                {v.label}
              </Segment>
            ))}
          </Segments>
          <Segments>
            {WIDGET_THEMES.map((t) => (
              <Segment key={t.key} href={href({ theme: t.key })} active={t.key === o.theme}>
                {t.label}
              </Segment>
            ))}
          </Segments>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium text-fg-muted">Boja</span>
          {WIDGET_ACCENTS.map((a) => (
            <Link
              key={a.key}
              href={href({ accent: a.key })}
              aria-current={a.key === o.accent ? "page" : undefined}
              title={a.label}
              className={cx("flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors", a.key === o.accent ? "border-fg text-fg" : "border-line text-fg-muted hover:border-line-hover")}
            >
              <span aria-hidden="true" className="size-3.5 rounded-full border border-line" style={{ background: a.color ?? "var(--brand)" }} />
              {a.label}
            </Link>
          ))}
        </div>
        <p className="text-[13px] text-fg-muted">{design.hint}</p>
      </div>

      <div className={cx("grid gap-8", o.design !== "traka" && "lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]")}>
        <section>
          <SectionTitle>Pregled</SectionTitle>
          <iframe key={path} src={path} title={`${league.name}, pregled widgeta`} height={widgetHeight(o)} className="w-full rounded-lg border border-line" />
        </section>
        <section className="flex flex-col gap-6">
          <div>
            <SectionTitle>Kod za ugradnju</SectionTitle>
            <p className="text-[14px] leading-relaxed text-fg-muted">
              Zalijepi u HTML stranice (WordPress: blok „Custom HTML“). Unutar widgeta se prebacuje između rezultata, rasporeda i tabele; ovdje izabrani prikaz se otvara prvi.
            </p>
            <CopyBlock text={widgetEmbed(league, o)} />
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
        <SectionTitle count={WIDGET_DESIGNS.length}>Svi dizajni</SectionTitle>
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {WIDGET_DESIGNS.map((d) => {
            const preview = { ...o, design: d.key };
            return (
              <div key={d.key} className={cx("flex min-w-0 flex-col gap-2", d.key === "traka" && "md:col-span-2 xl:col-span-3")}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-[15px] font-semibold">{d.label}</h3>
                  <Link href={href({ design: d.key })} className={buttonClass(d.key === o.design ? "primary" : "secondary", "h-8 text-[12px]")}>
                    {d.key === o.design ? "Izabran" : "Izaberi"}
                  </Link>
                </div>
                <p className="text-[13px] text-fg-muted">{d.hint}</p>
                <iframe
                  src={widgetPath(league.slug, preview)}
                  title={`${league.name}, dizajn ${d.label}`}
                  height={d.key === "traka" ? widgetHeight(preview) : 480}
                  loading="lazy"
                  className="w-full rounded-lg border border-line"
                />
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionTitle>Za slanje</SectionTitle>
        <Panel className="p-4 sm:p-6">
          <p className="text-[14px] leading-relaxed text-fg-muted">
            Poruka sa svih pet liga u izabranom dizajnu ({design.label.toLowerCase()}), temi i boji, spremna za mail ili WhatsApp.
          </p>
          <CopyBlock text={message(o)} />
        </Panel>
      </section>
    </div>
  );
}

function message(o: WidgetOptions) {
  const leagues = WIDGET_LEAGUES.map(
    (l) => `${l.name}\n${widgetEmbed(l, { ...o, view: "rezultati" })}\nTabela: ${SITE_URL}${widgetPath(l.slug, { ...o, view: "tabela" })}`,
  ).join("\n\n");
  return `Poštovani,

šaljemo widgete s rezultatima, rasporedom i tabelom liga. Kod (iframe) se zalijepi u HTML stranice (WordPress: blok „Custom HTML“). Rezultati se osvježavaju sami, uključujući utakmice uživo, a klik na utakmicu otvara statistiku na FIBA LiveStats. Unutar widgeta se bira prikaz: Rezultati, Raspored (naredne utakmice s terminom i dvoranom) ili Tabela.

${leagues}

Da se widget otvara na tabeli, u kodu zamijenite adresu (src) linkom iz reda Tabela.

Srdačan pozdrav,
Košarkaški savez Kantona Sarajevo`;
}
