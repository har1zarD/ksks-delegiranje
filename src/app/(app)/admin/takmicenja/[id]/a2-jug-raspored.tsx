import Link from "next/link";
import { CalendarDays, ChevronDown } from "lucide-react";
import { A2_JUG_FIXTURES, A2_JUG_ID, type Fixture } from "@/lib/a2-jug-raspored";
import { getCompetitionMatches, getHalls } from "@/lib/data/admin";
import { getLeagueFibaResults } from "@/lib/data/social";
import { formatScore } from "@/lib/quarter-points";
import { formatDate, formatTime, formatWeekday, isoToSarajevo, matchNo } from "@/lib/format";
import { SectionTitle } from "@/components/ui";
import { FixtureForm } from "./a2-jug-nacrti";

type ScheduleTeam = { id: string; name: string; club: { logo_url: string | null } | null };

export function A2JugRaspored({ teams }: { teams: ScheduleTeam[] }) {
  return <CompetitionRaspored teams={teams} competitionId={A2_JUG_ID} competitionName="A2 liga jug" fixtures={A2_JUG_FIXTURES} />;
}

export async function CompetitionRaspored({ teams, competitionId, competitionName, fixtures: sourceFixtures }: {
  teams: ScheduleTeam[];
  competitionId: string;
  competitionName: string;
  fixtures: Fixture[];
}) {
  const [matches, halls, fiba] = await Promise.all([getCompetitionMatches(competitionId), getHalls(), getLeagueFibaResults()]);
  const teamId = new Map(teams.map((t) => [t.name, t.id]));
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const hallName = new Map(halls.map((h) => [h.id, h.name]));
  const taken = new Set(matches.map((m) => m.number));
  const fixtures = sourceFixtures.map((f) => {
    const homeId = teamId.get(f.home);
    const awayId = teamId.get(f.away);
    return {
      ...f,
      homeId,
      awayId,
      hallId: halls.find((h) => h.name === f.hall)?.id ?? "",
      // Utakmica u aplikaciji: isti par u istom kolu, i kad je domaćinstvo obrnuto od rasporeda (uzvrat istog para je drugo kolo);
      // utakmica bez kola se prepoznaje samo po tačnom paru domaćin–gost
      match: matches.find((m) =>
        m.round == null
          ? m.home_team_id === homeId && m.away_team_id === awayId
          : m.round === f.round && ((m.home_team_id === homeId && m.away_team_id === awayId) || (m.home_team_id === awayId && m.away_team_id === homeId)),
      ),
      // Odigrana po FIBA statistici, a nije napravljena u aplikaciji: broji se u tabelu, rezultate i bilten
      played: fiba.find((r) => r.competitionId === competitionId && r.number === f.number),
    };
  });
  const rounds = [...new Set(fixtures.map((f) => f.round))].map((round) => fixtures.filter((f) => f.round === round));
  const made = fixtures.filter((f) => f.match).length;
  // Otvoreno je prvo kolo u kojem ima utakmica koje nisu ni napravljene ni odigrane
  const firstOpen = rounds.find((r) => r.some((f) => !f.match && !f.played))?.[0].round;

  return (
    <section>
      <SectionTitle icon={<CalendarDays />} count={made}>
        Raspored — {competitionName}
      </SectionTitle>
      <p className="mb-4 max-w-prose text-[14px] text-fg-muted">
        Parovi iz rasporeda saveza ({fixtures.length} utakmica, {rounds.length} kola). Utakmicu koju delegiramo napravi ovdje (datum, vrijeme
        i dvorana). Utakmica koja nije napravljena, a odigrana je, dolazi sama s FIBA statistike u tabelu, rezultate i bilten.
      </p>
        <div className="flex min-w-0 flex-col gap-3">
          {rounds.map((list) => {
            const round = list[0].round;
            const done = list.filter((f) => f.match).length;
            const fromFiba = list.filter((f) => !f.match && f.played).length;
            return (
              <details key={round} open={round === firstOpen} className="group overflow-hidden rounded-lg border border-line bg-panel px-4 shadow-panel sm:px-5">
                <summary className="-mx-4 flex cursor-pointer list-none items-center gap-4 px-4 py-3.5 transition-colors hover:bg-panel-2 sm:-mx-5 sm:px-5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[19px] font-semibold tracking-tight">{round}. kolo</span>
                    <span className="block text-[13px] text-fg-muted">
                      {list[0].roundDate ? formatDate(list[0].roundDate) : "datum nije određen"} · napravljeno {done}/{list.length}{fromFiba > 0 && ` · s FIBA statistike ${fromFiba}`}
                    </span>
                  </span>
                  <ChevronDown className="size-5 shrink-0 text-fg-faint transition-transform group-open:rotate-180" />
                </summary>
                <ul className="divide-y divide-line border-t border-line">
                  {list.map((f) => (
                    <li key={f.number} className="py-4">
                      <p className="font-display text-[17px] font-semibold">
                        {f.home} – {f.away}
                      </p>
                      {f.match ? (
                        <p className="mt-1 text-[14px] text-fg-muted">
                          {/* Domaćin i gost kako je odigrano (domaćinstvo može biti obrnuto od rasporeda) */}
                          {f.match.status === "finished" && f.match.home_score != null && f.match.away_score != null && (
                            <>
                              Odigrano: {teamName.get(f.match.home_team_id)} <span className="scoreboard px-1 font-semibold text-fg">{formatScore(f.match.home_score)} : {formatScore(f.match.away_score)}</span> {teamName.get(f.match.away_team_id)} ·{" "}
                            </>
                          )}
                          {matchNo(f.match.number)} · <span className="capitalize">{formatWeekday(f.match.starts_at)}</span>,{" "}
                          {formatDate(isoToSarajevo(f.match.starts_at).date)} u {formatTime(f.match.starts_at)} ·{" "}
                          {(f.match.hall_id && hallName.get(f.match.hall_id)) || "dvorana nije određena"} ·{" "}
                          <Link href={`/admin/utakmice/${f.match.id}`} className="font-semibold text-brand underline-offset-4 hover:underline">
                            Otvori
                          </Link>
                        </p>
                      ) : f.played ? (
                        <p className="mt-1 text-[14px] text-fg-muted">
                          Odigrano: {f.played.home} <span className="scoreboard px-1 font-semibold text-fg">{formatScore(f.played.homeScore)} : {formatScore(f.played.awayScore)}</span> {f.played.away} ·{" "}
                          {formatDate(isoToSarajevo(f.played.startsAt).date)} · rezultat s FIBA statistike, nije napravljena u aplikaciji ·{" "}
                          <Link href={`/fiba/${f.played.gameId}`} className="font-semibold text-brand underline-offset-4 hover:underline">
                            Statistika
                          </Link>
                        </p>
                      ) : !f.homeId || !f.awayId ? (
                        <p className="mt-1 text-[14px] text-crest">Ekipa nije u takmičenju pod ovim nazivom.</p>
                      ) : (
                        <FixtureForm
                          competitionId={competitionId}
                          draft={{ date: f.date, time: f.time, hallId: f.hallId }}
                          round={f.round}
                          homeId={f.homeId}
                          awayId={f.awayId}
                          suggestedNumber={taken.has(f.number) ? undefined : f.number}
                          halls={halls}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
    </section>
  );
}
