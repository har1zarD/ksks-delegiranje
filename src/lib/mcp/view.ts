import { crewOf, crewSummary } from "@/lib/crew";
import { formatTime, isoToSarajevo, MATCH_STATUS_LABEL, positionName, type MatchStatus, type Position } from "@/lib/format";

type MatchRow = {
  id: string;
  number: number;
  starts_at: string;
  ends_at?: string | null;
  round: number | null;
  status: MatchStatus;
  referee_count: number;
  has_referees: boolean;
  has_commissioner: boolean;
  has_scorer: boolean;
  has_assistant_scorer: boolean;
  has_timer: boolean;
  has_assistant_timer: boolean;
  has_shot_clock: boolean;
  has_timer_shot_clock: boolean;
  stats_count: number;
  digital_scoresheet: boolean;
  home_score: number | null;
  away_score: number | null;
  competition: { id: string; name: string } | null;
  home: { name: string } | null;
  away: { name: string } | null;
  hall: { name: string } | null;
};

/** Utakmica u obliku pogodnom za model: lokalno sarajevsko vrijeme, čitljiv status */
export function matchView(m: MatchRow) {
  const { date, time } = isoToSarajevo(m.starts_at);
  return {
    id: m.id,
    broj: m.number,
    datum: date,
    vrijeme: time,
    // Termin sa satnicom (smjena na turniru): kraj termina; null kod obične utakmice
    kraj: m.ends_at ? formatTime(m.ends_at) : null,
    takmicenje: m.competition?.name ?? null,
    takmicenje_id: m.competition?.id ?? null,
    kolo: m.round,
    domacin: m.home?.name ?? null,
    gost: m.away?.name ?? null,
    dvorana: m.hall?.name ?? null,
    broj_sudija: m.has_referees ? m.referee_count : 0,
    sastav: crewSummary(crewOf(m)),
    status: MATCH_STATUS_LABEL[m.status],
    rezultat: m.home_score != null ? `${m.home_score}:${m.away_score}` : null,
  };
}

export function positionView(p: Position, digital: boolean) {
  return { pozicija: p, pozicija_naziv: positionName(p, digital) };
}
