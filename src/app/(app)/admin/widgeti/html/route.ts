import { requireRole } from "@/lib/auth";
import { widgetHtml } from "@/lib/widget-html";
import { widgetLeague, widgetOptions, WIDGET_LEAGUES } from "@/lib/widgets";

// HTML vodič za widgete (jedan fajl: živi widgeti za sve opcije, kod za kopiranje), otvara se s izabranom ligom i opcijama.
// ?preuzmi = preuzimanje (fajl za slanje portalu), inače otvaranje u browseru
export async function GET(request: Request) {
  await requireRole("admin");
  const sp = new URL(request.url).searchParams;
  const league = widgetLeague(sp.get("liga") ?? undefined) ?? WIDGET_LEAGUES[0];
  return new Response(widgetHtml(widgetOptions(Object.fromEntries(sp)), league.slug), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `${sp.has("preuzmi") ? "attachment" : "inline"}; filename="ksks-widgeti.html"`,
      "Cache-Control": "no-store",
    },
  });
}
