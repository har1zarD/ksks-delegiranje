import { getGameReport } from "@/lib/data/fiba-reports";
import { slug } from "@/lib/format";
import { gameStatsPdf } from "@/lib/stats-pdf";
import { pdfResponse } from "@/lib/stats-pdf-kit";

// PDF statistike FIBA utakmice (box score, poređenje ekipa). ?preuzmi = preuzimanje, inače pregled.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const report = Number.isInteger(id) && id > 0 ? await getGameReport(id) : null;
  if (!report) return new Response("Nema statistike za ovu utakmicu", { status: 404 });
  return pdfResponse(request, await gameStatsPdf(report), `statistika-${slug(report.game.home.name)}-${slug(report.game.away.name)}`);
}
