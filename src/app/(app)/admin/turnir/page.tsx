import { Medal } from "lucide-react";
import { Suspense } from "react";
import { getTournamentsOverview, type DayAvailability, type Tournament, type TournamentOfficial } from "@/lib/data/tournaments";
import { formatDate, todayISO, WEEKDAYS } from "@/lib/format";
import { ConfirmButton } from "@/components/confirm-button";
import { ButtonSkeleton, FieldSkeleton, Skeleton, Text, times } from "@/components/skeleton";
import { Button, CARD, cx, PageHeader, SectionTitle, Status } from "@/components/ui";
import { deleteTournament, setAvailabilityOpen } from "./actions";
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

/** "sub 12. 12." iz "2026-12-12" */
function dayShort(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return { weekday: WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], date: `${d}. ${m}.` };
}

function TournamentCard({ tournament: t, availability, officials, today }: { tournament: Tournament; availability: DayAvailability[]; officials: TournamentOfficial[]; today: string }) {
  const byPerson = new Map<string, Map<string, DayAvailability>>();
  for (const a of availability) {
    const m = byPerson.get(a.profile_id) ?? new Map<string, DayAvailability>();
    m.set(a.day, a);
    byPerson.set(a.profile_id, m);
  }
  const responded = officials.filter((p) => byPerson.has(p.id)).length;
  const groups = [
    { title: "Sudije", people: officials.filter((p) => p.is_referee) },
    { title: "Pomoćne sudije", people: officials.filter((p) => p.is_table && !p.is_referee) },
  ].filter((g) => g.people.length > 0);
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
          people={officials.map((p) => ({ id: p.id, name: p.full_name, role: roleOf(p), responded: byPerson.has(p.id) }))}
        />
        <EditTournament tournament={t} today={today} />
        <form action={deleteTournament} className="ml-auto">
          <input type="hidden" name="id" value={t.id} />
          <ConfirmButton title={`Obrisati turnir ${t.name}?`} message="Briše se i sva unesena dostupnost za ovaj turnir." confirmLabel="Obriši">
            Obriši
          </ConfirmButton>
        </form>
      </div>

      <div className={cx(CARD, "overflow-x-auto")}>
        <table className="w-full border-collapse text-left text-[14px]">
          <thead>
            <tr className="border-b border-line bg-panel-2">
              <th scope="col" className="sticky left-0 z-10 min-w-44 bg-panel-2 px-4 py-2.5 text-[13px] font-medium text-fg-muted sm:px-6">
                Ime
              </th>
              {t.days.map((d) => {
                const { weekday, date } = dayShort(d);
                const count = availability.filter((a) => a.day === d && a.available).length;
                return (
                  <th key={d} scope="col" className="min-w-28 whitespace-nowrap px-3 py-2.5 text-center">
                    <span className="block text-[12px] font-medium uppercase text-fg-muted">{weekday}</span>
                    <span className="block text-[15px] font-semibold">{date}</span>
                    <span className="block text-[12px] font-medium text-mint">{count} dostupno</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.title}>
              <tr className="border-b border-line">
                <th scope="colgroup" colSpan={t.days.length + 1} className="sticky left-0 bg-panel px-4 pb-1.5 pt-4 text-[12px] font-bold uppercase tracking-[0.06em] text-fg-faint sm:px-6">
                  {g.title} ({g.people.length})
                </th>
              </tr>
              {g.people.map((p) => {
                const mine = byPerson.get(p.id);
                return (
                  <tr key={p.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className="sticky left-0 z-10 bg-panel px-4 py-2.5 font-medium sm:px-6">
                      <span className="block max-w-56 truncate">{p.full_name}</span>
                      {p.is_referee && p.is_table && <span className="block text-[12px] font-normal text-fg-muted">i pomoćni sudija</span>}
                    </th>
                    {t.days.map((d) => (
                      <td key={d} className="px-2 py-1.5 text-center">
                        <Cell a={mine?.get(d)} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}

/** Jedan dan jedne osobe: bez unosa, nije dostupan, cijeli dan ili od kad do kad */
function Cell({ a }: { a?: DayAvailability }) {
  if (!a) return <span className="text-fg-faint">—</span>;
  if (!a.available) return <span className="inline-block rounded-md bg-crest/[0.08] px-2 py-1 text-[13px] font-semibold text-crest">Nije</span>;
  const label = a.from && a.to ? `${a.from}–${a.to}` : a.from ? `od ${a.from}` : a.to ? `do ${a.to}` : "Cijeli dan";
  return <span className="tabular inline-block whitespace-nowrap rounded-md bg-mint/[0.12] px-2 py-1 text-[13px] font-semibold text-mint">{label}</span>;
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
