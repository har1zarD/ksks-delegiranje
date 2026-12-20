// Kolo i broj utakmice u ligama saveza (A2 jug, A1 žene): par iz rasporeda saveza, kao u nominaciji i biltenu saveza.
// Okidač u bazi bez upisanog broja daje "zadnji + 1", pa su utakmice napravljene redom dobijale brojeve koji ne odgovaraju
// savezu (A2 jug 5. kolo: 19–21 umjesto 21–25). Zato SVAKO mjesto koje pravi ili mijenja utakmicu (forma, raspored saveza, MCP)
// uzima broj odavde, i kad je broj upisan: forma „Nova utakmica” sama predloži „zadnji + 1” (A2 jug 6. kolo: Ilidža – Realway 31
// umjesto 27). Utakmica napravljena bez kola nije ulazila u bilten (bilten uzima samo utakmice s kolom), a FIBA rezultat
// istog para nije je zamijenio jer par već postoji u aplikaciji (A1 žene Faze – Brčko 20.12.2026., A2 jug Point – Hrasnica
// 13.12.2026.): kolo bez upisanog se zato uzima iz rasporeda, po paru najbližem terminu.
// Omladinske lige KSKS-a imaju svoju numeraciju u bazi i ovdje se ne diraju.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { BULLETIN_FIXTURES } from "@/lib/bulletin";
import { leagueRound } from "@/lib/league-fiba";

type NewMatch = { competition_id: string; round: number | null; home_team_id: string; away_team_id: string; starts_at: string | null };

/**
 * Kolo i broj para iz rasporeda saveza (domaćinstvo svejedno). Kolo: upisano, inače kolo para najbliže terminu.
 * Broj ima prednost pred upisanim; null kad takmičenje nije liga saveza, par nije u kolu ili broj ima druga utakmica
 * (`selfId` = utakmica koja se mijenja).
 */
export async function leagueMatchSlot(db: SupabaseClient<Database>, m: NewMatch, selfId?: string): Promise<{ round: number | null; number: number | null }> {
  const fixtures = BULLETIN_FIXTURES[m.competition_id];
  if (!fixtures) return { round: m.round, number: null };
  const { data: teams } = await db.from("teams").select("id, name").in("id", [m.home_team_id, m.away_team_id]);
  const home = teams?.find((t) => t.id === m.home_team_id)?.name;
  const away = teams?.find((t) => t.id === m.away_team_id)?.name;
  if (!home || !away) return { round: m.round, number: null };
  const round = m.round ?? (m.starts_at ? leagueRound(m.competition_id, home, away, m.starts_at) : null);
  const pair = [home, away].sort().join("|");
  const fixture = fixtures.find((f) => f.round === round && [f.home, f.away].sort().join("|") === pair);
  if (!fixture) return { round, number: null };
  let taken = db.from("matches").select("id", { count: "exact", head: true }).eq("competition_id", m.competition_id).eq("number", fixture.number);
  if (selfId) taken = taken.neq("id", selfId);
  const { count } = await taken;
  return { round, number: count === 0 ? fixture.number : null };
}
