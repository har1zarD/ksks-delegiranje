import { cacheLife, cacheTag } from "next/cache";
import { getCurrentUser, requireRole } from "@/lib/auth";
import { LIFE, TAG } from "@/lib/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { rows } from "./db";

// Turniri i dostupnost sudija/pomoćnih sudija. Keširani čitači koriste servisni klijent;
// izvezene funkcije same provjeravaju ulogu i filtriraju vlastite redove (kao RLS).

export type Tournament = { id: string; name: string; days: string[]; availability_open: boolean };
/** Dostupnost osobe za jedan dan turnira; vrijeme "HH:MM" ili null (bez vremena = cijeli dan) */
export type DayAvailability = { tournament_id: string; profile_id: string; day: string; available: boolean; from: string | null; to: string | null };
export type TournamentOfficial = { id: string; full_name: string; is_referee: boolean; is_table: boolean };

async function tournamentRows() {
  "use cache: remote";
  cacheLife(LIFE.live);
  cacheTag(TAG.tournaments);
  const data = rows(await createAdminClient().from("tournaments").select("id, name, days, availability_open").order("created_at", { ascending: false }));
  return data.map((t) => ({ ...t, days: [...t.days].sort() }));
}

async function availabilityRows() {
  "use cache: remote";
  cacheLife(LIFE.live);
  cacheTag(TAG.tournaments);
  const data = rows(await createAdminClient().from("tournament_availability").select("tournament_id, profile_id, day, available, from_time, to_time"));
  return data.map(({ from_time, to_time, ...a }) => ({ ...a, from: from_time?.slice(0, 5) ?? null, to: to_time?.slice(0, 5) ?? null }));
}

/** Aktivne sudije i pomoćne sudije (ko unosi dostupnost) */
async function officialRows() {
  "use cache: remote";
  cacheLife(LIFE.people);
  cacheTag(TAG.profiles);
  return rows(
    await createAdminClient()
      .from("profiles")
      .select("id, full_name, is_referee, is_table")
      .eq("active", true)
      .or("is_referee.eq.true,is_table.eq.true")
      .order("full_name"),
  );
}

/** Navigacija: tab "Turnir dostupnost" se prikazuje samo dok je dostupnost bar jednog turnira otvorena */
export async function hasOpenTournament() {
  return (await tournamentRows()).some((t) => t.availability_open);
}

/** Otvoreni turniri i vlastita dostupnost; null ako osoba nije sudija ni pomoćni sudija */
export async function getMyTournaments(): Promise<{ tournament: Tournament; mine: DayAvailability[] }[] | null> {
  const user = await getCurrentUser();
  if (!user.isReferee && !user.isTable) return null;
  const [tournaments, availability] = await Promise.all([tournamentRows(), availabilityRows()]);
  return tournaments
    .filter((t) => t.availability_open)
    .map((tournament) => ({
      tournament,
      mine: availability.filter((a) => a.tournament_id === tournament.id && a.profile_id === user.id && tournament.days.includes(a.day)),
    }));
}

/** Admin: svi turniri, sudije i pomoćne sudije i sva dostupnost */
export async function getTournamentsOverview() {
  await requireRole("admin");
  const [tournaments, availability, officials] = await Promise.all([tournamentRows(), availabilityRows(), officialRows()]);
  return { tournaments, availability, officials };
}
