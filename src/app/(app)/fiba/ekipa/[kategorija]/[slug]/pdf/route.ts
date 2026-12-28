import { getTeamReport } from "@/lib/data/fiba-reports";
import { slug } from "@/lib/format";
import { teamStatsPdf } from "@/lib/stats-pdf";
import { pdfResponse } from "@/lib/stats-pdf-kit";

// PDF statistike ekipe u kategoriji (prosjeci, igrači, utakmice, tabela). ?sezona=2026/27 (bez nje najnovija);
// ?preuzmi = preuzimanje, inače pregled.
export async function GET(request: Request, { params }: { params: Promise<{ kategorija: string; slug: string }> }) {
  const { kategorija, slug: teamSlug } = await params;
  const report = await getTeamReport(kategorija, teamSlug, new URL(request.url).searchParams.get("sezona"));
  if (!report) return new Response("Ekipa ne postoji", { status: 404 });
  return pdfResponse(request, await teamStatsPdf(report), `statistika-${slug(report.name)}-${slug(report.category)}${report.season ? `-${slug(report.season)}` : ""}`);
}
