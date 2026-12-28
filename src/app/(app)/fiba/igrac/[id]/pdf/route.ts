import { getPlayerReport } from "@/lib/data/fiba-reports";
import { slug } from "@/lib/format";
import { playerStatsPdf } from "@/lib/stats-pdf";
import { pdfResponse } from "@/lib/stats-pdf-kit";

// PDF statistike igrača (prosjeci, šut, rekordi, sve utakmice). ?preuzmi = preuzimanje, inače pregled.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const report = await getPlayerReport((await params).id);
  if (!report) return new Response("Igrač ne postoji", { status: 404 });
  return pdfResponse(request, await playerStatsPdf(report), `statistika-${slug(report.name)}`);
}
