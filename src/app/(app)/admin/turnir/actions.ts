"use server";

import { requireRole } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { sendEmail, senderAddress, siteUrl } from "@/lib/email";
import { formatDayHeading } from "@/lib/format";
import { tournamentEmail } from "@/lib/nomination-email";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type TournamentState = { error?: string; ok?: number };

/** Novi turnir ili izmjena postojećeg (id): naziv i dani turnira (polja "day", bilo kojim redom) */
export async function saveTournament(prev: TournamentState, formData: FormData): Promise<TournamentState> {
  await requireRole("admin");
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const days = [...new Set(formData.getAll("day").map((d) => String(d).trim()).filter(Boolean))].sort();
  if (!name) return { error: "Upiši naziv turnira." };
  if (days.length === 0) return { error: "Dodaj bar jedan dan turnira." };
  if (!days.every((d) => DATE.test(d))) return { error: "Neispravan datum." };
  if (id && !UUID.test(id)) return { error: "Turnir nije pronađen." };

  const supabase = await createClient();
  const { error } = id ? await supabase.from("tournaments").update({ name, days }).eq("id", id) : await supabase.from("tournaments").insert({ name, days });
  if (error) return { error: "Turnir nije sačuvan. Pokušaj ponovo." };
  invalidate("tournaments");
  return { ok: (prev.ok ?? 0) + 1 };
}

/** Otvara/zatvara unos dostupnosti: dok je otvoren, sudije i pomoćne sudije vide tab "Turnir dostupnost" */
export async function setAvailabilityOpen(formData: FormData) {
  await requireRole("admin");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  await supabase.from("tournaments").update({ availability_open: formData.get("open") === "1" }).eq("id", id);
  invalidate("tournaments");
}

export async function deleteTournament(formData: FormData) {
  await requireRole("admin");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  await supabase.from("tournaments").delete().eq("id", id);
  invalidate("tournaments", "tournament_availability");
}

export type TournamentPingState = { error?: string; people?: number; sent?: boolean };

/** Email izabranim sudijama i pomoćnim sudijama da u aplikaciji unesu dostupnost (jedan email, svi u bcc) */
export async function pingTournament(tournamentId: string, profileIds: string[]): Promise<TournamentPingState> {
  await requireRole("admin");
  if (!UUID.test(tournamentId)) return { error: "Turnir nije pronađen." };
  if (!Array.isArray(profileIds) || profileIds.length === 0 || profileIds.length > 500 || !profileIds.every((id) => UUID.test(id))) return { error: "Izaberi bar jednu osobu." };

  const db = createAdminClient();
  const { data: tournament } = await db.from("tournaments").select("name, days, availability_open").eq("id", tournamentId).maybeSingle();
  if (!tournament) return { error: "Turnir nije pronađen." };
  if (!tournament.availability_open) return { error: "Prvo otvori unos dostupnosti, inače sudije ne vide tab." };

  const { data: people, error } = await db
    .from("profiles")
    .select("email")
    .in("id", [...new Set(profileIds)])
    .eq("active", true)
    .or("is_referee.eq.true,is_table.eq.true");
  if (error) return { error: "Email nije poslan. Pokušaj ponovo." };
  const bcc = [...new Set((people ?? []).map((p) => p.email.trim().toLowerCase()).filter(Boolean))];
  if (bcc.length === 0) return { error: "Izabrane osobe nemaju email." };

  const email = tournamentEmail(
    { name: tournament.name, days: [...tournament.days].sort().map(formatDayHeading) },
    siteUrl("/turnir-dostupnost"),
    siteUrl("/icons/icon-192.png"),
  );
  try {
    const sent = await sendEmail({ to: senderAddress(), bcc, kind: "tournament", ...email });
    return sent ? { people: bcc.length, sent } : { error: "Email nije poslan. Pokušaj ponovo." };
  } catch {
    return { error: "Email nije poslan. Pokušaj ponovo." };
  }
}
