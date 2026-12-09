"use server";

import { getCurrentUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { createClient } from "@/lib/supabase/server";

export type AvailabilityState = { error?: string; ok?: number };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Dostupnost za dane otvorenog turnira. Po danu: d_<dan> = "1" (dostupan) / "0" (nije). Dostupan cijeli dan
 * šalje bez vremena; s određenom satnicom od_<dan> i do_<dan> (prazno = od početka / do kraja dana). Dan bez izbora se ne mijenja.
 */
export async function saveAvailability(prev: AvailabilityState, formData: FormData): Promise<AvailabilityState> {
  const user = await getCurrentUser();
  if (!user.isReferee && !user.isTable) return { error: "Dostupnost unose samo sudije i pomoćne sudije." };
  const get = (k: string) => String(formData.get(k) ?? "").trim();

  const supabase = await createClient();
  const { data: tournament } = await supabase.from("tournaments").select("id, days, availability_open").eq("id", get("tournament")).maybeSingle();
  if (!tournament?.availability_open) return { error: "Unos dostupnosti za ovaj turnir je zatvoren." };

  const now = new Date().toISOString();
  const upserts = [];
  for (const day of tournament.days) {
    const choice = get(`d_${day}`);
    if (choice !== "1" && choice !== "0") continue;
    const available = choice === "1";
    const from = available ? get(`od_${day}`) : "";
    const to = available ? get(`do_${day}`) : "";
    if ((from && !HHMM.test(from)) || (to && !HHMM.test(to))) return { error: "Vrijeme upiši kao SS:MM." };
    if (from && to && to <= from) return { error: "Vrijeme \"do\" mora biti poslije vremena \"od\"." };
    upserts.push({ tournament_id: tournament.id, profile_id: user.id, day, available, from_time: from || null, to_time: to || null, updated_at: now });
  }
  if (upserts.length === 0) return { error: "Označi bar jedan dan." };

  const { error } = await supabase.from("tournament_availability").upsert(upserts, { onConflict: "tournament_id,profile_id,day" });
  if (error) return { error: "Dostupnost nije sačuvana. Pokušaj ponovo." };

  invalidate("tournament_availability");
  return { ok: (prev.ok ?? 0) + 1 };
}
