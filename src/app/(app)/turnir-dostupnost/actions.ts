"use server";

import { getCurrentUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const NOT_SAVED = "Nije sačuvano. Pokušaj ponovo.";

/** Izbor za jedan dan: dostupan cijeli dan šalje prazna vremena; prazno "from"/"to" = od početka / do kraja dana */
export type DayInput = { available: boolean; from: string; to: string };

/**
 * Dostupnost za jedan dan otvorenog turnira. Čuva se čim osoba označi dan: nema zajedničkog "Sačuvaj",
 * pa unos ne može ostati nesačuvan (ranije je svaki turnir imao svoje dugme i čuvao samo svoje dane).
 */
export async function saveDay(tournamentId: string, day: string, input: DayInput): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user.isReferee && !user.isTable) return { error: "Dostupnost unose samo sudije i pomoćne sudije." };
  if (typeof tournamentId !== "string" || !UUID.test(tournamentId) || typeof day !== "string" || typeof input?.available !== "boolean") return { error: NOT_SAVED };

  const from = input.available ? String(input.from ?? "").trim() : "";
  const to = input.available ? String(input.to ?? "").trim() : "";
  if ((from && !HHMM.test(from)) || (to && !HHMM.test(to))) return { error: "Vrijeme upiši kao SS:MM." };
  if (from && to && to <= from) return { error: "Vrijeme \"do\" mora biti poslije vremena \"od\"." };

  const supabase = await createClient();
  const { data: tournament } = await supabase.from("tournaments").select("id, days, availability_open").eq("id", tournamentId).maybeSingle();
  if (!tournament?.availability_open) return { error: "Unos dostupnosti za ovaj turnir je zatvoren." };
  if (!tournament.days.includes(day)) return { error: NOT_SAVED };

  const { error } = await supabase
    .from("tournament_availability")
    .upsert(
      { tournament_id: tournament.id, profile_id: user.id, day, available: input.available, from_time: from || null, to_time: to || null, updated_at: new Date().toISOString() },
      { onConflict: "tournament_id,profile_id,day" },
    );
  if (error) return { error: NOT_SAVED };

  invalidate("tournament_availability");
  return {};
}
