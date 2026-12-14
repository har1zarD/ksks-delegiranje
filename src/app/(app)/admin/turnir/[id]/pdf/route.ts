import { getTournamentsOverview } from "@/lib/data/tournaments";
import { slug } from "@/lib/format";
import { tournamentPdf, type TournamentRole } from "@/lib/tournament-pdf";

// PDF dostupnosti za turnir: po danu ko je dostupan (i od kad do kad), ko nije i ko nije unio.
// ?uloga=sudije|pomocne suzi na jednu ulogu; ?preuzmi = preuzimanje, inače pregled. getTournamentsOverview provjerava admin ulogu.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { tournaments, availability, officials } = await getTournamentsOverview();
  const tournament = tournaments.find((t) => t.id === id);
  if (!tournament) return new Response("Turnir ne postoji", { status: 404 });

  const sp = new URL(request.url).searchParams;
  const uloga = sp.get("uloga");
  const role: TournamentRole = uloga === "sudije" || uloga === "pomocne" ? uloga : "svi";
  const pdf = await tournamentPdf({
    tournament,
    officials,
    availability: availability.filter((a) => a.tournament_id === id && tournament.days.includes(a.day)),
    role,
  });
  const name = `dostupnost-${slug(tournament.name)}${role === "svi" ? "" : `-${role}`}.pdf`;
  const download = sp.has("preuzmi");

  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
