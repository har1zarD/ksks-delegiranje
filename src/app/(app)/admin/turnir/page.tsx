import { Medal } from "lucide-react";
import { Suspense } from "react";
import { getTournamentsOverview, type DayAvailability, type Tournament, type TournamentOfficial } from "@/lib/data/tournaments";
import { formatDate, todayISO } from "@/lib/format";
import { ConfirmButton } from "@/components/confirm-button";
import { ButtonSkeleton, FieldSkeleton, Skeleton, Text, times } from "@/components/skeleton";
import { Button, CARD, cx, PageHeader, SectionTitle, Status } from "@/components/ui";
import { deleteTournament, setAvailabilityOpen } from "./actions";
import { AvailabilityTable } from "./availability-table";
import { EditTournament, TournamentForm } from "./tournament-form";
import { TournamentPing } from "./tournament-ping";

export const metadata = { title: "Turnir — KSKS" };

export default function TournamentPage() {
  return (
    <>
      <PageHeader
        icon={<Medal />}
        title="Turnir"
        subtitle="Unesi turnir i njegove dane, pa otvori unos dostupnosti: sudije i pomoćne sudije tada vide tab Turnir dostupnost i javljaju od kad do kad mogu. Ovdje vidiš ko je dostupan."
      />
      <Suspense fallback={<TournamentSkeleton />}>
        <Overview />
      </Suspense>
    </>
  );
}

async function Overview() {
  const { tournaments, availability, officials } = await getTournamentsOverview();
  const today = todayISO();

  const create = (
    <section>
      <SectionTitle icon={<Medal />}>Novi turnir</SectionTitle>
      <TournamentForm today={today} />
    </section>
  );

  return (
    <div className="flex flex-col gap-12">
      {tournaments.length === 0 && create}
      {tournaments.map((t) => (
        <TournamentCard key={t.id} tournament={t} availability={availability.filter((a) => a.tournament_id === t.id && t.days.includes(a.day))} officials={officials} today={today} />
      ))}
      {tournaments.length > 0 && create}
    </div>
  );
}

const roleOf = (p: TournamentOfficial) => [p.is_referee && "Sudija", p.is_table && "Pomoćni sudija"].filter(Boolean).join(" · ");

function TournamentCard({ tournament: t, availability, officials, today }: { tournament: Tournament; availability: DayAvailability[]; officials: TournamentOfficial[]; today: string }) {
  const entered = new Set(availability.map((a) => a.profile_id));
  const responded = officials.filter((p) => entered.has(p.id)).length;
  const range = t.days.length === 1 ? formatDate(t.days[0]) : `${formatDate(t.days[0])} – ${formatDate(t.days.at(-1)!)}`;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="font-display text-[22px] font-semibold leading-tight tracking-[-0.03em]">{t.name}</h2>
          <p className="mt-1 text-[14px] text-fg-muted">
            {range} · {t.days.length} {t.days.length === 1 ? "dan" : "dana"} · unijelo {responded} od {officials.length}
          </p>
          <div className="mt-2">
            {t.availability_open ? <Status tone="mint">Unos dostupnosti otvoren, sudije vide tab</Status> : <Status tone="muted">Unos dostupnosti zatvoren</Status>}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form action={setAvailabilityOpen}>
          <input type="hidden" name="id" value={t.id} />
          <input type="hidden" name="open" value={t.availability_open ? "0" : "1"} />
          <Button type="submit" variant={t.availability_open ? "secondary" : "primary"}>
            {t.availability_open ? "Zatvori unos dostupnosti" : "Otvori unos dostupnosti"}
          </Button>
        </form>
        <TournamentPing
          tournamentId={t.id}
          open={t.availability_open}
          people={officials.map((p) => ({ id: p.id, name: p.full_name, role: roleOf(p), responded: entered.has(p.id) }))}
        />
        <EditTournament tournament={t} today={today} />
        <form action={deleteTournament} className="ml-auto">
          <input type="hidden" name="id" value={t.id} />
          <ConfirmButton title={`Obrisati turnir ${t.name}?`} message="Briše se i sva unesena dostupnost za ovaj turnir." confirmLabel="Obriši">
            Obriši
          </ConfirmButton>
        </form>
      </div>

      <AvailabilityTable tournamentId={t.id} days={t.days} officials={officials} availability={availability} />
    </section>
  );
}

function TournamentSkeleton() {
  return (
    <Skeleton className="flex flex-col gap-4">
      <Text className="text-[22px]" w="w-64" />
      <Text className="text-[14px]" w="w-80" />
      <div className="flex gap-2">
        <ButtonSkeleton className="w-48" />
        <ButtonSkeleton className="w-36" />
      </div>
      <div className={cx(CARD, "flex flex-col gap-3 p-4 sm:p-6")}>
        {times(6, (i) => (
          <FieldSkeleton key={i} />
        ))}
      </div>
    </Skeleton>
  );
}
