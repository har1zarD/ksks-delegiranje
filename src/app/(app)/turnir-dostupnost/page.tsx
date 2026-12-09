import { CalendarClock } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getMyTournaments } from "@/lib/data/tournaments";
import { formatDate } from "@/lib/format";
import { ButtonSkeleton, Skeleton, Text, times } from "@/components/skeleton";
import { Empty, PageHeader, SectionTitle } from "@/components/ui";
import { AvailabilityForm } from "./availability-form";

export const metadata = { title: "Turnir dostupnost — KSKS" };

export default function TournamentAvailabilityPage() {
  return (
    <>
      <PageHeader
        icon={<CalendarClock />}
        title="Turnir dostupnost"
        subtitle="Za svaki dan turnira označi da li si dostupan, cijeli dan ili u određenoj satnici od kad do kad. Izmjene možeš sačuvati dok je unos otvoren."
      />
      <Suspense fallback={<AvailabilitySkeleton />}>
        <Tournaments />
      </Suspense>
    </>
  );
}

async function Tournaments() {
  const list = await getMyTournaments();
  if (!list) redirect("/nominacije");
  if (list.length === 0) {
    return <Empty icon={<CalendarClock />} title="Unos dostupnosti nije otvoren">Kada savez otvori unos dostupnosti za turnir, ovdje ćeš označiti dane i sate kada si dostupan.</Empty>;
  }

  return (
    <div className="flex flex-col gap-10">
      {list.map(({ tournament, mine }) => (
        <section key={tournament.id}>
          <SectionTitle icon={<CalendarClock />}>
            <span className="truncate">{tournament.name}</span>
          </SectionTitle>
          <p className="-mt-1 mb-4 text-[14px] text-fg-muted">
            {tournament.days.length === 1 ? formatDate(tournament.days[0]) : `${formatDate(tournament.days[0])} – ${formatDate(tournament.days.at(-1)!)}`}
            {" · "}
            {tournament.days.length} {tournament.days.length === 1 ? "dan" : "dana"}
            {mine.length === 0 && " · još nisi unio dostupnost"}
          </p>
          <AvailabilityForm tournament={tournament} mine={mine} />
        </section>
      ))}
    </div>
  );
}

function AvailabilitySkeleton() {
  return (
    <Skeleton className="flex flex-col gap-4">
      <Text className="text-[18px]" w="w-48" />
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel shadow-panel">
        {times(3, (i) => (
          <li key={i} className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <Text className="text-[16px]" w="w-40" />
            <Text className="h-9 text-[14px]" w="w-56" />
          </li>
        ))}
      </ul>
      <ButtonSkeleton className="w-40" />
    </Skeleton>
  );
}
