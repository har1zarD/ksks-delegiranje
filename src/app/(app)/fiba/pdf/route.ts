import { getCategoryReport } from "@/lib/data/fiba-reports";
import { slug } from "@/lib/format";
import { categoryStatsPdf } from "@/lib/stats-pdf";
import { pdfResponse } from "@/lib/stats-pdf-kit";

// PDF statistike kategorije (tabela, lideri, ekipe, svi igrači, rezultati). ?kategorija=kadeti&sezona=2026/27 (bez sezone
// najnovija); ?preuzmi = preuzimanje, inače pregled. Vidi svaki prijavljeni korisnik (kao /fiba).
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const report = await getCategoryReport(sp.get("kategorija"), sp.get("sezona"));
  if (!report) return new Response("Nema statistike za ovu kategoriju", { status: 404 });
  return pdfResponse(request, await categoryStatsPdf(report), `statistika-${slug(report.category)}-${slug(report.season)}`);
}
