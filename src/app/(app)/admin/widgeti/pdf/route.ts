import { requireRole } from "@/lib/auth";
import { widgetPdf } from "@/lib/widget-pdf";
import { widgetOptions } from "@/lib/widgets";

// PDF uputstvo za widgete u izabranim opcijama (dizajn, tema, boja): ?preuzmi = preuzimanje, inače pregled u browseru
export async function GET(request: Request) {
  await requireRole("admin");
  const sp = new URL(request.url).searchParams;
  const pdf = await widgetPdf(widgetOptions(Object.fromEntries(sp)));
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${sp.has("preuzmi") ? "attachment" : "inline"}; filename="ksks-widgeti.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
